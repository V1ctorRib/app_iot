import { createHash, randomBytes } from "node:crypto";
import { fecharTurnosSemSessao } from "../turnos/repositorio.js";
import type { Permissao } from "@botoeira/contrato";
import type { Origem } from "../../compartilhado/contexto.js";
import { ehViolacaoUnica, emTransacao, type Db, type Executor } from "../../compartilhado/db.js";
import { ErroHttp, naoAutenticado } from "../../compartilhado/erros.js";
import { permissoesDe } from "../permissoes/catalogo.js";
import { buscarUsuario, type UsuarioDto } from "../usuarios/repositorio.js";
import { gerarHashSenha, senhaConfere } from "./senhas.js";

const MAX_FALHAS = 5;
const BLOQUEIO_MINUTOS = 15;

export interface ParDeTokens {
  tokenAcesso: string;
  tokenRenovacao: string;
  expiraEmSegundos: number;
  usuario: UsuarioDto;
  permissoes: Permissao[];
}

/** O JWT so leva quem e (sub) e a sessao do aparelho (sid). O resto vem do banco a cada pedido. */
export type AssinarToken = (payload: { sub: string; sid: string }) => string;

export type MotivoRevogacao =
  | "rotacao"
  | "logout"
  | "encerrada_pelo_usuario"
  | "encerrada_pelo_admin"
  | "desativacao"
  | "senha_alterada";

export interface AberturaSessao {
  plataforma?: "android" | "ios" | "web" | "painel";
  rotulo?: string;
  versaoApp?: string;
  origem?: Origem;
  /** Validade da renovacao, quando nao e a padrao (o painel fica meses). */
  dias?: number;
}

export type ResultadoTentativa =
  "senha_errada" | "email_desconhecido" | "bloqueado" | "inativo" | "limite_ip";

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

// Hash de referencia para gastar o mesmo tempo quando o e-mail nao existe (evita enumeracao).
let hashFalso: Promise<string> | undefined;
export async function gastarTempoDeSenha(senha: string): Promise<void> {
  hashFalso ??= gerarHashSenha("senha-que-nao-existe");
  await senhaConfere(await hashFalso, senha);
}

export async function registrarTentativa(
  db: Executor,
  t: { email?: string | null; usuarioId?: string | null; ip?: string | null },
  resultado: ResultadoTentativa,
): Promise<void> {
  await db.query(
    "INSERT INTO tentativas_login (email, usuario_id, ip, resultado) VALUES ($1, $2, $3, $4)",
    [t.email ?? null, t.usuarioId ?? null, t.ip ?? null, resultado],
  );
}

export class ServicoAutenticacao {
  /** Chamado quando sessoes sao encerradas (derruba o WebSocket delas). */
  aoEncerrar: (familias: string[], motivo: MotivoRevogacao) => void = () => undefined;

  constructor(
    private db: Db,
    private assinar: AssinarToken,
    private acessoMinutos: number,
    private renovacaoDias: number,
    readonly painelDias = 180,
  ) {}

  /**
   * Autocadastro: cria um AGENTE ainda sem area e ja devolve a sessao.
   * A area e escolhida no questionario do primeiro acesso (POST /auth/eu/primeiro-acesso).
   */
  async cadastrar(
    nome: string,
    email: string,
    senha: string,
    aprovacao: "pendente" | "aprovado",
    abertura: AberturaSessao = {},
  ): Promise<ParDeTokens> {
    const hash = await gerarHashSenha(senha);
    try {
      const { rows } = await this.db.query<{ id: string }>(
        `INSERT INTO usuarios (nome, email, senha_hash, perfil, aprovacao)
         VALUES ($1, $2, $3, 'agente', $4) RETURNING id`,
        [nome.trim(), email.trim().toLowerCase(), hash, aprovacao],
      );
      return this.emitir(rows[0]!.id, null, abertura);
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

  async login(email: string, senha: string, abertura: AberturaSessao = {}): Promise<ParDeTokens> {
    const emailNormal = email.trim().toLowerCase();
    const ip = abertura.origem?.ip ?? null;
    const { rows } = await this.db.query<{
      id: string;
      senha_hash: string | null;
      ativo: boolean;
      perfil: string;
    }>("SELECT id, senha_hash, ativo, perfil FROM usuarios WHERE email = $1", [emailNormal]);
    const u = rows[0];
    const invalidas = new ErroHttp(401, "credenciais_invalidas", "E-mail ou senha incorretos");

    // E-mail desconhecido, convidado sem senha e o painel (entra por codigo): o mesmo tempo e a
    // mesma resposta de uma senha errada, para nao revelar quais e-mails existem.
    if (!u || !u.senha_hash || u.perfil === "painel") {
      await gastarTempoDeSenha(senha);
      await registrarTentativa(
        this.db,
        { email: emailNormal, usuarioId: u?.id, ip },
        u ? "senha_errada" : "email_desconhecido",
      );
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
    if (reserva.rowCount === 0) {
      await registrarTentativa(this.db, { email: emailNormal, usuarioId: u.id, ip }, "bloqueado");
      throw new ErroHttp(
        429,
        "bloqueado",
        "Muitas tentativas erradas. Tente de novo em alguns minutos.",
      );
    }

    if (!(await senhaConfere(u.senha_hash, senha))) {
      await registrarTentativa(
        this.db,
        { email: emailNormal, usuarioId: u.id, ip },
        "senha_errada",
      );
      throw invalidas;
    }
    if (!u.ativo) {
      // usuario inativo nao entra (RF01)
      await registrarTentativa(this.db, { email: emailNormal, usuarioId: u.id, ip }, "inativo");
      throw invalidas;
    }

    await this.db.query(
      "UPDATE usuarios SET tentativas_falhas = 0, bloqueado_ate = NULL WHERE id = $1",
      [u.id],
    );
    return this.emitir(u.id, null, abertura);
  }

  /**
   * Troca o token de renovacao por um novo par (rotacao: o antigo deixa de valer). Revogar a
   * antiga e criar a nova e uma transacao so: se o banco falhar no meio, a sessao antiga continua
   * valendo e o aparelho tenta de novo, sem deslogar ninguem no meio do turno.
   */
  async renovar(tokenRenovacao: string, origem?: Origem): Promise<ParDeTokens> {
    return emTransacao(this.db, (c) => this.renovarEm(c, tokenRenovacao, origem));
  }

  private async renovarEm(
    c: Executor,
    tokenRenovacao: string,
    origem?: Origem,
  ): Promise<ParDeTokens> {
    const { rows } = await c.query<{
      usuario_id: string;
      familia_id: string;
      plataforma: AberturaSessao["plataforma"] | null;
      rotulo: string | null;
      versao_app: string | null;
      iniciada_em: Date;
      dias: number;
    }>(
      `UPDATE sessoes s SET revogada_em = now(), motivo_revogacao = 'rotacao'
         FROM usuarios u
        WHERE s.token_hash = $1 AND s.revogada_em IS NULL AND s.expira_em > now()
          AND u.id = s.usuario_id AND u.ativo
       RETURNING s.usuario_id, s.familia_id, s.plataforma, s.rotulo, s.versao_app, s.iniciada_em,
                 GREATEST(1, ceil(extract(epoch FROM s.expira_em - s.criado_em) / 86400))::int AS dias`,
      [hashToken(tokenRenovacao)],
    );
    const s = rows[0];
    if (!s) throw naoAutenticado();
    return this.emitir(
      s.usuario_id,
      { familiaId: s.familia_id, iniciadaEm: s.iniciada_em },
      {
        plataforma: s.plataforma ?? undefined,
        rotulo: s.rotulo ?? undefined,
        versaoApp: s.versao_app ?? undefined,
        origem,
        dias: s.plataforma === "painel" ? s.dias : undefined,
      },
      c,
    );
  }

  /**
   * Revoga a sessao e devolve o dono dela (ou null, se o token nunca existiu). Uma sessao ja
   * revogada (logout repetido, token antigo depois de uma renovacao) ainda identifica o dono:
   * quem tem o token provou ser aquela pessoa, e o aparelho dela precisa sair da lista de push.
   */
  async logout(tokenRenovacao: string): Promise<string | null> {
    const { rows } = await this.db.query<{ usuario_id: string; familia_id: string }>(
      `UPDATE sessoes SET revogada_em = COALESCE(revogada_em, now()),
              motivo_revogacao = COALESCE(motivo_revogacao, 'logout')
        WHERE token_hash = $1 RETURNING usuario_id, familia_id`,
      [hashToken(tokenRenovacao)],
    );
    const r = rows[0];
    if (!r) return null;
    // a familia inteira: um token antigo da rotacao tambem encerra o aparelho
    await this.encerrarFamilias(this.db, [r.familia_id], "logout", null);
    return r.usuario_id;
  }

  /** Encerra sessoes (familias inteiras). Devolve as familias que estavam abertas. */
  async encerrarFamilias(
    db: Executor,
    familias: string[],
    motivo: MotivoRevogacao,
    por: string | null,
  ): Promise<string[]> {
    if (familias.length === 0) return [];
    const { rows } = await db.query<{ familia_id: string }>(
      `UPDATE sessoes SET revogada_em = now(), motivo_revogacao = $2, revogada_por = $3
        WHERE familia_id = ANY($1::uuid[]) AND revogada_em IS NULL
       RETURNING familia_id`,
      [familias, motivo, por],
    );
    const donos = await db.query<{ usuario_id: string }>(
      "SELECT DISTINCT usuario_id FROM sessoes WHERE familia_id = ANY($1::uuid[])",
      [familias],
    );
    await fecharTurnosSemSessao(
      db,
      donos.rows.map((r) => r.usuario_id),
      motivo === "logout"
        ? "logout"
        : motivo === "desativacao"
          ? "desativacao"
          : "sessoes_encerradas",
    );
    const encerradas = [...new Set(rows.map((r) => r.familia_id))];
    this.aoEncerrar([...new Set([...encerradas, ...familias])], motivo);
    return encerradas;
  }

  /** Desativacao/troca de senha: revoga todas as sessoes e remove os aparelhos de push. */
  async revogarTudo(
    usuarioId: string,
    motivo: MotivoRevogacao = "desativacao",
    por: string | null = null,
  ): Promise<void> {
    const { rows } = await this.db.query<{ familia_id: string }>(
      "SELECT DISTINCT familia_id FROM sessoes WHERE usuario_id = $1 AND revogada_em IS NULL",
      [usuarioId],
    );
    await this.encerrarFamilias(
      this.db,
      rows.map((r) => r.familia_id),
      motivo,
      por,
    );
    await this.db.query("DELETE FROM dispositivos_push WHERE usuario_id = $1", [usuarioId]);
  }

  /** Abre a sessao (ou continua a familia, na rotacao) e assina o token de acesso. */
  async emitir(
    usuarioId: string,
    familia: { familiaId: string; iniciadaEm: Date } | null,
    a: AberturaSessao,
    db: Executor = this.db,
  ): Promise<ParDeTokens> {
    const usuario = await buscarUsuario(db, usuarioId);
    if (!usuario) throw naoAutenticado();
    const tokenRenovacao = randomBytes(32).toString("base64url");
    const { rows } = await db.query<{ familia_id: string }>(
      `INSERT INTO sessoes (usuario_id, token_hash, expira_em, familia_id, iniciada_em, plataforma,
                            rotulo, versao_app, ip, agente_usuario)
       VALUES ($1, $2, now() + make_interval(days => $3), COALESCE($4, gen_random_uuid()),
               COALESCE($5, now()), $6, $7, $8, $9, $10)
       RETURNING familia_id`,
      [
        usuarioId,
        hashToken(tokenRenovacao),
        a.dias ?? this.renovacaoDias,
        familia?.familiaId ?? null,
        familia?.iniciadaEm ?? null,
        a.plataforma ?? null,
        a.rotulo ?? null,
        a.versaoApp ?? null,
        a.origem?.ip ?? null,
        a.origem?.agenteUsuario ?? null,
      ],
    );
    await db.query("UPDATE usuarios SET ultimo_acesso_em = now() WHERE id = $1", [usuarioId]);
    const tokenAcesso = this.assinar({ sub: usuarioId, sid: rows[0]!.familia_id });
    const aprovacao = await db.query<{ aprovacao: "pendente" | "aprovado" | "recusado" }>(
      "SELECT aprovacao FROM usuarios WHERE id = $1",
      [usuarioId],
    );
    return {
      tokenAcesso,
      tokenRenovacao,
      expiraEmSegundos: this.acessoMinutos * 60,
      usuario,
      permissoes: [...permissoesDe(usuario.perfil, aprovacao.rows[0]!.aprovacao)],
    };
  }
}
