import { endpoints, type EuDto, type TutorialVistoDto } from "@botoeira/contrato";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import type { UsuarioAtual } from "../../compartilhado/tipos.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { emTransacao, type Db } from "../../compartilhado/db.js";
import { JanelaPorChave } from "../../compartilhado/janelaPorChave.js";
import { conflito, invalido, proibido } from "../../compartilhado/erros.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import type { ServicoPush } from "../notificacoes/push.js";
import { buscarUsuario, definirAreas } from "../usuarios/repositorio.js";
import { validarForcaSenha } from "./senhas.js";
import { emTransacao as transacao } from "../../compartilhado/db.js";
import { naoAutenticado } from "../../compartilhado/erros.js";
import type { ServicoAvisos } from "../avisos/servico.js";
import type { ServicoConfiguracoes } from "../configuracoes/servico.js";
import { gerarHashSenha, senhaConfere } from "./senhas.js";
import { registrarTentativa, type ServicoAutenticacao } from "./servico.js";
import { consumirToken } from "./tokens.js";

/** /auth/eu: o usuario, o que ele pode fazer e a situacao do cadastro. */
interface LinhaTutorial {
  tutorial: TutorialVistoDto["id"];
  versao: number;
  pulado: boolean;
  visto_em: Date;
}
const tutorialDto = (r: LinhaTutorial): TutorialVistoDto => ({
  id: r.tutorial,
  versao: r.versao,
  pulado: r.pulado,
  vistoEm: r.visto_em.toISOString(),
});

async function tutoriaisVistos(db: Db, usuarioId: string): Promise<TutorialVistoDto[]> {
  const { rows } = await db.query<LinhaTutorial>(
    "SELECT tutorial, versao, pulado, visto_em FROM tutoriais_vistos WHERE usuario_id = $1 ORDER BY tutorial",
    [usuarioId],
  );
  return rows.map(tutorialDto);
}

export async function montarEu(db: Db, u: UsuarioAtual): Promise<EuDto> {
  const usuario = (await buscarUsuario(db, u.id))!;
  const { rows } = await db.query<{ area: EuDto["areaSolicitada"]; em_servico: boolean }>(
    `SELECT CASE WHEN a.id IS NULL THEN NULL
                 ELSE json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) END AS area,
            EXISTS (SELECT 1 FROM turnos t WHERE t.usuario_id = x.id AND t.fim IS NULL) AS em_servico
       FROM usuarios x LEFT JOIN areas a ON a.id = x.area_solicitada_id WHERE x.id = $1`,
    [u.id],
  );
  const tutoriais = await tutoriaisVistos(db, u.id);
  return {
    ...usuario,
    tutoriais,
    permissoes: [...u.permissoes],
    escopo: u.escopo,
    aprovacao: u.aprovacao,
    areaSolicitada: rows[0]?.area ?? null,
    emServico: rows[0]?.em_servico ?? false,
    sessaoId: u.sessaoId,
  };
}

export interface OpcoesCadastro {
  cadastroAberto: boolean;
  dominiosPermitidos: string[]; // vazio = qualquer e-mail
}

export function rotasAutenticacao(
  app: FastifyInstance,
  db: Db,
  auth: ServicoAutenticacao,
  hub: HubTempoReal,
  push: ServicoPush,
  config: ServicoConfiguracoes,
  avisos: ServicoAvisos,
  opcoes: OpcoesCadastro,
) {
  // Limite contra forca bruta por IP (alem do bloqueio por usuario): 20 logins ERRADOS por minuto;
  // no cadastro, 10 contas por IP por hora (evita criacao em massa).
  // Compara a ROTA e o metodo, e nao a URL: "/auth/login?x=1" tambem conta.
  // O IP so vem do X-Forwarded-For quando a requisicao chega pelo proxy do TRUST_PROXY.
  const falhasPorIp = new JanelaPorChave(20, 60_000);
  const cadastrosPorIp = new JanelaPorChave(10, 3_600_000);
  app.addHook("onClose", async () => {
    falhasPorIp.encerrar();
    cadastrosPorIp.encerrar();
  });
  const ehRota = (req: FastifyRequest, url: string) =>
    req.method === "POST" && req.routeOptions.url === url;

  // O login RESERVA a tentativa na chegada (checar e registrar e sincrono: nada passa no meio) e
  // devolve na resposta se ela nao foi uma senha errada. Contar so na resposta deixava N tentativas
  // simultaneas passarem todas pelo limite. Efeito colateral aceito: mais de 20 logins CERTOS do
  // mesmo IP no mesmo instante (dentro dos ~100 ms da conferencia da senha) recebem 429 e tentam de novo.
  const reservadas = new WeakSet<FastifyRequest>();
  app.addHook("onRequest", async (req, rep) => {
    if (ehRota(req, "/auth/login")) {
      if (falhasPorIp.estourou(req.ip)) {
        await registrarTentativa(db, { ip: req.ip }, "limite_ip");
        return rep
          .code(429)
          .send({ codigo: "muitas_tentativas", mensagem: "Muitas tentativas. Aguarde um minuto." });
      }
      falhasPorIp.registrar(req.ip);
      reservadas.add(req);
    }
    if (ehRota(req, "/auth/cadastro") && cadastrosPorIp.registrar(req.ip) > 10)
      return rep.code(429).send({
        codigo: "muitas_tentativas",
        mensagem: "Muitos cadastros deste aparelho. Tente mais tarde.",
      });
  });
  app.addHook("onResponse", async (req, rep) => {
    if (reservadas.has(req) && rep.statusCode !== 401) falhasPorIp.desfazer(req.ip);
  });

  registrarEndpoint(app, endpoints.login, async (req) =>
    auth.login(req.body.email, req.body.senha, { ...req.body.dispositivo, origem: origemDe(req) }),
  );

  registrarEndpoint(app, endpoints.renovar, async (req) =>
    auth.renovar(req.body.tokenRenovacao, origemDe(req)),
  );

  // Logout: revoga a sessao e tira o aparelho da lista de push (RF01)
  registrarEndpoint(app, endpoints.sair, async (req) => {
    const { tokenRenovacao, tokenPush } = req.body;
    const usuarioId = await auth.logout(tokenRenovacao);
    // So tira o aparelho de quem era dono da sessao revogada: sem isso, qualquer um que soubesse
    // o token de push de outra pessoa conseguiria tira-la da lista de push.
    if (tokenPush && usuarioId)
      await db.query("DELETE FROM dispositivos_push WHERE token = $1 AND usuario_id = $2", [
        tokenPush,
        usuarioId,
      ]);
  });

  registrarEndpoint(app, endpoints.eu, async (req) => montarEu(db, req.usuario));

  // Tutorial guiado (ADR-0010): concluído ou pulado, vale para a pessoa em qualquer aparelho
  registrarEndpoint(app, endpoints.marcarTutorial, async (req) => {
    const { rows } = await db.query<LinhaTutorial>(
      `INSERT INTO tutoriais_vistos (usuario_id, tutorial, versao, pulado) VALUES ($1, $2, $3, $4)
       ON CONFLICT (usuario_id, tutorial)
       DO UPDATE SET versao = EXCLUDED.versao, pulado = EXCLUDED.pulado, visto_em = now()
       RETURNING tutorial, versao, pulado, visto_em`,
      [req.usuario.id, req.params.id, req.body.versao, req.body.pulado],
    );
    return tutorialDto(rows[0]!);
  });

  // ---- Autocadastro (conta criada pela propria pessoa) ----
  registrarEndpoint(app, endpoints.cadastrar, async (req) => {
    if (!opcoes.cadastroAberto)
      throw proibido("Cadastro desativado. Peça uma conta ao administrador.");
    const d = req.body;
    const dominio = d.email.split("@")[1] ?? "";
    if (opcoes.dominiosPermitidos.length && !opcoes.dominiosPermitidos.includes(dominio))
      throw invalido(
        `Use seu e-mail institucional (${opcoes.dominiosPermitidos.map((x) => "@" + x).join(", ")})`,
      );
    const fraca = validarForcaSenha(d.senha);
    if (fraca) throw invalido(fraca);
    // com a politica de aprovacao, a pessoa espera um lider ou o administrador aprovar
    const { politica } = await config.obter("cadastro");
    return auth.cadastrar(
      d.nome,
      d.email,
      d.senha,
      politica === "automatica" ? "aprovado" : "pendente",
      {
        origem: origemDe(req),
      },
    );
  });

  // ---- Questionario do primeiro acesso: nome + area em que trabalha ----
  // Vale uma vez. Com aprovacao, a area fica "solicitada" ate um lider ou o administrador aprovar;
  // com a politica automatica, ja vale. Depois, so o administrador muda a area.
  registrarEndpoint(app, endpoints.primeiroAcesso, async (req) => {
    const u = req.usuario;
    const d = req.body;
    const { rows } = await db.query<{ area_solicitada_id: string | null }>(
      "SELECT area_solicitada_id FROM usuarios WHERE id = $1",
      [u.id],
    );
    if (u.perfil !== "agente" || u.areaIds.length > 0 || rows[0]?.area_solicitada_id)
      throw conflito(
        "ja_configurado",
        "Sua área já foi definida. Para mudar, fale com o administrador.",
      );
    const area = await db.query<{ codigo: string; nome: string }>(
      `SELECT codigo, nome FROM areas WHERE id = $1 AND ativa AND codigo <> 'triagem'`,
      [d.areaId],
    );
    if (!area.rows[0]) throw invalido("Área inválida");
    const pendente = u.aprovacao === "pendente";

    await emTransacao(db, async (c) => {
      await c.query("UPDATE usuarios SET nome = $2 WHERE id = $1", [u.id, d.nome]);
      if (pendente)
        await c.query("UPDATE usuarios SET area_solicitada_id = $2 WHERE id = $1", [
          u.id,
          d.areaId,
        ]);
      else await definirAreas(c, u.id, [d.areaId]);
    });
    hub.desconectarUsuario(u.id, "permissoes_alteradas"); // reconecta ja inscrito na area nova

    // Com aprovacao, abre o aviso para quem aprova (os lideres da area); sem, a gestao so fica sabendo
    if (pendente)
      await avisos.abrir({
        tipo: "cadastro_pendente",
        chave: `cadastro_pendente:${u.id}`,
        severidade: "info",
        areaIds: [d.areaId],
        usuarioId: u.id,
        titulo: "Cadastro aguardando aprovação",
        texto: `${d.nome} quer entrar na área ${area.rows[0].nome}`,
        dados: { nome: d.nome, email: u.email, area: area.rows[0].nome },
      });
    else
      void push
        .paraGestao({
          titulo: "Novo usuário cadastrado",
          corpo: `${d.nome} entrou na área ${area.rows[0].nome}`,
          registro: { motivo: "aprovacao" },
        })
        .catch(() => undefined);
    return (await buscarUsuario(db, u.id))!;
  });

  // ---- Convite, redefinicao e troca de senha ----
  registrarEndpoint(app, endpoints.aceitarConvite, async (req) => {
    const fraca = validarForcaSenha(req.body.senha);
    if (fraca) throw invalido(fraca);
    const hash = await gerarHashSenha(req.body.senha);
    const usuarioId = await transacao(db, async (c) => {
      const id = await consumirToken(c, req.body.token, "convite");
      if (!id) throw conflito("link_invalido", "Este convite venceu ou já foi usado. Peça outro.");
      const { rowCount } = await c.query(
        "UPDATE usuarios SET senha_hash = $2, tentativas_falhas = 0, bloqueado_ate = NULL WHERE id = $1 AND ativo",
        [id, hash],
      );
      if (!rowCount)
        throw conflito("link_invalido", "Este convite venceu ou já foi usado. Peça outro.");
      return id;
    });
    return auth.emitir(usuarioId, null, { ...req.body.dispositivo, origem: origemDe(req) });
  });

  registrarEndpoint(app, endpoints.redefinirSenha, async (req) => {
    const fraca = validarForcaSenha(req.body.senha);
    if (fraca) throw invalido(fraca);
    const hash = await gerarHashSenha(req.body.senha);
    const usuarioId = await transacao(db, async (c) => {
      const id = await consumirToken(c, req.body.token, "redefinicao");
      if (!id) throw conflito("link_invalido", "Este link venceu ou já foi usado. Peça outro.");
      await c.query(
        "UPDATE usuarios SET senha_hash = $2, tentativas_falhas = 0, bloqueado_ate = NULL WHERE id = $1",
        [id, hash],
      );
      return id;
    });
    // senha nova: todos os aparelhos entram de novo
    await auth.revogarTudo(usuarioId, "senha_alterada");
    hub.desconectarUsuario(usuarioId, "sessao_encerrada");
  });

  registrarEndpoint(app, endpoints.trocarSenha, async (req) => {
    const u = req.usuario;
    const { rows } = await db.query<{ senha_hash: string | null }>(
      "SELECT senha_hash FROM usuarios WHERE id = $1",
      [u.id],
    );
    if (!rows[0]?.senha_hash || !(await senhaConfere(rows[0].senha_hash, req.body.senhaAtual)))
      throw invalido("A senha atual não confere");
    const fraca = validarForcaSenha(req.body.senhaNova);
    if (fraca) throw invalido(fraca);
    await db.query("UPDATE usuarios SET senha_hash = $2 WHERE id = $1", [
      u.id,
      await gerarHashSenha(req.body.senhaNova),
    ]);
    // os outros aparelhos entram de novo; este continua
    const { rows: outras } = await db.query<{ familia_id: string }>(
      "SELECT DISTINCT familia_id FROM sessoes WHERE usuario_id = $1 AND revogada_em IS NULL AND familia_id <> $2",
      [u.id, u.sessaoId],
    );
    await auth.encerrarFamilias(
      db,
      outras.map((r) => r.familia_id),
      "senha_alterada",
      u.id,
    );
  });

  // ---- Painel de parede: entra pelo codigo de uso unico ----
  registrarEndpoint(app, endpoints.entrarPainel, async (req) => {
    const usuarioId = await transacao(db, async (c) => {
      const id = await consumirToken(c, req.body.codigo, "painel");
      if (!id) return null;
      const { rowCount } = await c.query(
        "SELECT 1 FROM usuarios WHERE id = $1 AND ativo AND perfil = 'painel'",
        [id],
      );
      return rowCount ? id : null;
    });
    if (!usuarioId) {
      await registrarTentativa(db, { ip: req.ip }, "senha_errada");
      throw naoAutenticado("Código inválido ou vencido. Gere outro no console.");
    }
    return auth.emitir(usuarioId, null, {
      plataforma: "painel",
      rotulo: "Painel de parede",
      origem: origemDe(req),
      dias: auth.painelDias,
    });
  });

  // Registro do token de push do aparelho
  registrarEndpoint(app, endpoints.registrarDispositivo, async (req) => {
    const { token, plataforma } = req.body;
    await db.query(
      `INSERT INTO dispositivos_push (usuario_id, token, plataforma) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET usuario_id = EXCLUDED.usuario_id, plataforma = EXCLUDED.plataforma,
                                         ultimo_uso = now()`,
      [req.usuario.id, token, plataforma],
    );
  });

  registrarEndpoint(app, endpoints.removerDispositivo, async (req) => {
    const { token } = req.params;
    await db.query("DELETE FROM dispositivos_push WHERE token = $1 AND usuario_id = $2", [
      token,
      req.usuario.id,
    ]);
  });
}
