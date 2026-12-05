import { createHash, randomBytes } from "node:crypto";
import { ehViolacaoUnica, type Db } from "../../compartilhado/db.js";
import { ErroHttp, naoAutenticado } from "../../compartilhado/erros.js";
import type { Perfil } from "../../compartilhado/tipos.js";
import { buscarUsuario, type UsuarioDto } from "../usuarios/repositorio.js";
import { gerarHashSenha, senhaConfere } from "./senhas.js";

const MAX_FALHAS = 5;
const BLOQUEIO_MINUTOS = 15;

export interface ParDeTokens {
  tokenAcesso: string;
  tokenRenovacao: string;
  expiraEmSegundos: number;
  usuario: UsuarioDto;
}

export type AssinarToken = (payload: { sub: string; perfil: Perfil; areas: string[] }) => string;

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

// Hash de referencia para gastar o mesmo tempo quando o e-mail nao existe (evita enumeracao).
let hashFalso: Promise<string> | undefined;

export class ServicoAutenticacao {
  constructor(
    private db: Db,
    private assinar: AssinarToken,
    private acessoMinutos: number,
    private renovacaoDias: number,
  ) {}

  /**
   * Autocadastro: cria um AGENTE ainda sem area e ja devolve a sessao.
   * A area e escolhida no questionario do primeiro acesso (POST /auth/eu/primeiro-acesso).
   */
  async cadastrar(nome: string, email: string, senha: string): Promise<ParDeTokens> {
    const hash = await gerarHashSenha(senha);
    try {
      const { rows } = await this.db.query<{ id: string }>(
        `INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, $2, $3, 'agente') RETURNING id`,
        [nome.trim(), email.trim().toLowerCase(), hash],
      );
      return this.emitir(rows[0]!.id);
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw new ErroHttp(
          409,
          "email_em_uso",
          'Já existe uma conta com este e-mail. Use "Entrar".',
        );
      throw e;
    }
  }

  async login(email: string, senha: string): Promise<ParDeTokens> {
    const { rows } = await this.db.query<{
      id: string;
      senha_hash: string;
      ativo: boolean;
    }>("SELECT id, senha_hash, ativo FROM usuarios WHERE email = $1", [email.trim().toLowerCase()]);
    const u = rows[0];
    const invalidas = new ErroHttp(401, "credenciais_invalidas", "E-mail ou senha incorretos");

    if (!u) {
      hashFalso ??= gerarHashSenha("senha-que-nao-existe");
      await senhaConfere(await hashFalso, senha);
      throw invalidas;
    }
    // Reserva a tentativa ANTES de conferir a senha. A conferencia (argon2) e lenta: se a falha so
    // fosse contada depois dela, N senhas erradas enviadas ao mesmo tempo seriam todas avaliadas.
    // Assim, no maximo MAX_FALHAS passam; as outras ja encontram o bloqueio. Bloqueio vencido
    // recomeca a contagem. Quem acerta a senha zera tudo logo abaixo.
    const reserva = await this.db.query(
      `UPDATE usuarios
          SET tentativas_falhas = CASE WHEN bloqueado_ate IS NULL THEN tentativas_falhas + 1 ELSE 1 END,
              bloqueado_ate = CASE WHEN (CASE WHEN bloqueado_ate IS NULL THEN tentativas_falhas + 1 ELSE 1 END) >= $2
                                   THEN now() + make_interval(mins => $3) ELSE NULL END
        WHERE id = $1 AND (bloqueado_ate IS NULL OR bloqueado_ate <= now())`,
      [u.id, MAX_FALHAS, BLOQUEIO_MINUTOS],
    );
    if (reserva.rowCount === 0)
      throw new ErroHttp(
        429,
        "bloqueado",
        "Muitas tentativas erradas. Tente de novo em alguns minutos.",
      );

    if (!(await senhaConfere(u.senha_hash, senha))) throw invalidas;
    if (!u.ativo) throw invalidas; // usuario inativo nao entra (RF01)

    await this.db.query(
      "UPDATE usuarios SET tentativas_falhas = 0, bloqueado_ate = NULL WHERE id = $1",
      [u.id],
    );
    return this.emitir(u.id);
  }

  /** Troca o token de renovacao por um novo par (rotacao: o antigo deixa de valer). */
  async renovar(tokenRenovacao: string): Promise<ParDeTokens> {
    const { rows } = await this.db.query<{ id: string; usuario_id: string }>(
      `UPDATE sessoes s SET revogada_em = now()
         FROM usuarios u
        WHERE s.token_hash = $1 AND s.revogada_em IS NULL AND s.expira_em > now()
          AND u.id = s.usuario_id AND u.ativo
       RETURNING s.id, s.usuario_id`,
      [hashToken(tokenRenovacao)],
    );
    const s = rows[0];
    if (!s) throw naoAutenticado();
    return this.emitir(s.usuario_id);
  }

  /**
   * Revoga a sessao e devolve o dono dela (ou null, se o token nunca existiu). Uma sessao ja
   * revogada (logout repetido, token antigo depois de uma renovacao) ainda identifica o dono:
   * quem tem o token provou ser aquela pessoa, e o aparelho dela precisa sair da lista de push.
   */
  async logout(tokenRenovacao: string): Promise<string | null> {
    const { rows } = await this.db.query<{ usuario_id: string }>(
      "UPDATE sessoes SET revogada_em = COALESCE(revogada_em, now()) WHERE token_hash = $1 RETURNING usuario_id",
      [hashToken(tokenRenovacao)],
    );
    return rows[0]?.usuario_id ?? null;
  }

  /** Desativacao/troca de senha: revoga todas as sessoes e remove os aparelhos de push. */
  async revogarTudo(usuarioId: string): Promise<void> {
    await this.db.query(
      "UPDATE sessoes SET revogada_em = now() WHERE usuario_id = $1 AND revogada_em IS NULL",
      [usuarioId],
    );
    await this.db.query("DELETE FROM dispositivos_push WHERE usuario_id = $1", [usuarioId]);
  }

  private async emitir(usuarioId: string): Promise<ParDeTokens> {
    const usuario = await buscarUsuario(this.db, usuarioId);
    if (!usuario) throw naoAutenticado();
    const tokenRenovacao = randomBytes(32).toString("base64url");
    await this.db.query(
      `INSERT INTO sessoes (usuario_id, token_hash, expira_em)
       VALUES ($1, $2, now() + make_interval(days => $3))`,
      [usuarioId, hashToken(tokenRenovacao), this.renovacaoDias],
    );
    const tokenAcesso = this.assinar({
      sub: usuarioId,
      perfil: usuario.perfil,
      areas: usuario.areas.map((a) => a.id),
    });
    return { tokenAcesso, tokenRenovacao, expiraEmSegundos: this.acessoMinutos * 60, usuario };
  }
}
