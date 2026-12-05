import { endpoints, type EuDto } from "@botoeira/contrato";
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
import { registrarTentativa, type ServicoAutenticacao } from "./servico.js";

/** /auth/eu: o usuario, o que ele pode fazer e a situacao do cadastro. */
export async function montarEu(db: Db, u: UsuarioAtual): Promise<EuDto> {
  const usuario = (await buscarUsuario(db, u.id))!;
  const { rows } = await db.query<{ area: EuDto["areaSolicitada"]; em_servico: boolean }>(
    `SELECT CASE WHEN a.id IS NULL THEN NULL
                 ELSE json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) END AS area,
            false AS em_servico
       FROM usuarios x LEFT JOIN areas a ON a.id = x.area_solicitada_id WHERE x.id = $1`,
    [u.id],
  );
  return {
    ...usuario,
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
    return auth.cadastrar(d.nome, d.email, d.senha, "aprovado", { origem: origemDe(req) });
  });

  // ---- Questionario do primeiro acesso: nome + area em que trabalha ----
  // So vale enquanto o agente ainda nao tem area; depois, so o administrador muda (aba Cadastros).
  registrarEndpoint(app, endpoints.primeiroAcesso, async (req) => {
    const u = req.usuario;
    const d = req.body;
    if (!["agente", "lider"].includes(u.perfil) || u.areaIds.length > 0)
      throw conflito(
        "ja_configurado",
        "Sua área já foi definida. Para mudar, fale com o administrador.",
      );
    const area = await db.query<{ codigo: string; nome: string }>(
      `SELECT codigo, nome FROM areas WHERE id = $1 AND ativa AND codigo <> 'triagem'`,
      [d.areaId],
    );
    if (!area.rows[0]) throw invalido("Área inválida");

    await emTransacao(db, async (c) => {
      await c.query("UPDATE usuarios SET nome = $2 WHERE id = $1", [u.id, d.nome]);
      await definirAreas(c, u.id, [d.areaId]);
    });
    hub.desconectarUsuario(u.id, "permissoes_alteradas"); // reconecta ja inscrito na area nova

    // A gestao fica sabendo de quem entrou e em qual area (permite corrigir/desativar)
    const aviso = { nome: d.nome, email: u.email, area: area.rows[0].nome };
    hub.enviarParaGestao({ tipo: "aviso.novo_usuario", dados: aviso });
    void push
      .paraGestao({
        titulo: "Novo usuário cadastrado",
        corpo: `${d.nome} entrou na área ${aviso.area}`,
      })
      .catch(() => undefined);
    return (await buscarUsuario(db, u.id))!;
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
