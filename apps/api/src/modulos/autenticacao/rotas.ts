import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { emTransacao, type Db } from "../../compartilhado/db.js";
import { JanelaPorChave } from "../../compartilhado/janelaPorChave.js";
import { conflito, invalido, proibido } from "../../compartilhado/erros.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import type { ServicoPush } from "../notificacoes/push.js";
import { buscarUsuario, definirAreas } from "../usuarios/repositorio.js";
import { validarForcaSenha } from "./senhas.js";
import type { ServicoAutenticacao } from "./servico.js";

export interface OpcoesCadastro {
  cadastroAberto: boolean;
  dominiosPermitidos: string[]; // vazio = qualquer e-mail
}

const corpoLogin = z.object({ email: z.string().email(), senha: z.string().min(1) });
const corpoToken = z.object({
  tokenRenovacao: z.string().min(10),
  tokenPush: z.string().optional(),
});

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
      if (falhasPorIp.estourou(req.ip))
        return rep
          .code(429)
          .send({ codigo: "muitas_tentativas", mensagem: "Muitas tentativas. Aguarde um minuto." });
      falhasPorIp.registrar(req.ip);
      reservadas.add(req);
    }
    if (ehRota(req, "/auth/cadastro") && cadastrosPorIp.registrar(req.ip) > 10)
      return rep
        .code(429)
        .send({
          codigo: "muitas_tentativas",
          mensagem: "Muitos cadastros deste aparelho. Tente mais tarde.",
        });
  });
  app.addHook("onResponse", async (req, rep) => {
    if (reservadas.has(req) && rep.statusCode !== 401) falhasPorIp.desfazer(req.ip);
  });

  app.post("/auth/login", async (req) => {
    const { email, senha } = corpoLogin.parse(req.body);
    return auth.login(email, senha);
  });

  app.post("/auth/refresh", async (req) => {
    const { tokenRenovacao } = corpoToken.parse(req.body);
    return auth.renovar(tokenRenovacao);
  });

  // Logout: revoga a sessao e tira o aparelho da lista de push (RF01)
  app.post("/auth/logout", async (req, rep) => {
    const { tokenRenovacao, tokenPush } = corpoToken.parse(req.body);
    const usuarioId = await auth.logout(tokenRenovacao);
    // So tira o aparelho de quem era dono da sessao revogada: sem isso, qualquer um que soubesse
    // o token de push de outra pessoa conseguiria tira-la da lista de push.
    if (tokenPush && usuarioId)
      await db.query("DELETE FROM dispositivos_push WHERE token = $1 AND usuario_id = $2", [
        tokenPush,
        usuarioId,
      ]);
    return rep.code(204).send();
  });

  app.get("/auth/eu", { preHandler: app.autenticar }, async (req) =>
    buscarUsuario(db, req.usuario.id),
  );

  // ---- Autocadastro (conta criada pela propria pessoa) ----
  const corpoCadastro = z.object({
    nome: z.string().trim().min(2, "Informe seu nome"),
    email: z.string().trim().toLowerCase().email("E-mail inválido"),
    senha: z.string(),
  });
  app.post("/auth/cadastro", async (req, rep) => {
    if (!opcoes.cadastroAberto)
      throw proibido("Cadastro desativado. Peça uma conta ao administrador.");
    const d = corpoCadastro.parse(req.body);
    const dominio = d.email.split("@")[1] ?? "";
    if (opcoes.dominiosPermitidos.length && !opcoes.dominiosPermitidos.includes(dominio))
      throw invalido(
        `Use seu e-mail institucional (${opcoes.dominiosPermitidos.map((x) => "@" + x).join(", ")})`,
      );
    const fraca = validarForcaSenha(d.senha);
    if (fraca) throw invalido(fraca);
    return rep.code(201).send(await auth.cadastrar(d.nome, d.email, d.senha));
  });

  // ---- Questionario do primeiro acesso: nome + area em que trabalha ----
  // So vale enquanto o agente ainda nao tem area; depois, so o administrador muda (aba Cadastros).
  const corpoPrimeiroAcesso = z.object({
    nome: z.string().trim().min(2, "Informe seu nome"),
    areaId: z.string().uuid("Escolha sua área"),
  });
  app.post("/auth/eu/primeiro-acesso", { preHandler: app.autenticar }, async (req) => {
    const u = req.usuario;
    const d = corpoPrimeiroAcesso.parse(req.body);
    if (u.perfil !== "agente" || u.areaIds.length > 0)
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
    return buscarUsuario(db, u.id);
  });

  // Registro do token de push do aparelho
  const corpoDispositivo = z.object({
    token: z.string().min(10),
    plataforma: z.enum(["android", "ios", "web"]),
  });
  app.post("/dispositivos", { preHandler: app.autenticar }, async (req, rep) => {
    const { token, plataforma } = corpoDispositivo.parse(req.body);
    await db.query(
      `INSERT INTO dispositivos_push (usuario_id, token, plataforma) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET usuario_id = EXCLUDED.usuario_id, plataforma = EXCLUDED.plataforma,
                                         ultimo_uso = now()`,
      [req.usuario.id, token, plataforma],
    );
    return rep.code(204).send();
  });

  app.delete("/dispositivos/:token", { preHandler: app.autenticar }, async (req, rep) => {
    const { token } = req.params as { token: string };
    await db.query("DELETE FROM dispositivos_push WHERE token = $1 AND usuario_id = $2", [
      token,
      req.usuario.id,
    ]);
    return rep.code(204).send();
  });
}
