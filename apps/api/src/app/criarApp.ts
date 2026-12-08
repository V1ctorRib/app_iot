import { existsSync } from "node:fs";
import { endpoints } from "@botoeira/contrato";
import { join } from "node:path";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import fastifyJwt from "@fastify/jwt";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { Agendador } from "../agendador/agendador.js";
import type { Config } from "../compartilhado/config.js";
import { relogioDoSistema, type Relogio } from "../compartilhado/relogio.js";
import type { Db } from "../compartilhado/db.js";
import { instalarZod, registrarEndpoint } from "../compartilhado/endpoint.js";
import { ErroHttp } from "../compartilhado/erros.js";
import { PushDeChamado } from "../modulos/notificacoes/pushDeChamado.js";
import { rotasTurnos } from "../modulos/turnos/rotas.js";
import { expirarTurnos } from "../modulos/turnos/repositorio.js";
import { ServicoAvisos } from "../modulos/avisos/servico.js";
import { rotasAvisos } from "../modulos/avisos/rotas.js";
import { rotasOperacao } from "../modulos/operacao/rotas.js";
import { ServicoSaude } from "../modulos/saude/servico.js";
import { rotasAnalise } from "../modulos/analise/rotas.js";
import { rotasAchados } from "../modulos/achados/rotas.js";
import { ServicoAchados } from "../modulos/achados/servico.js";
import { ServicoRetencao } from "../modulos/retencao/servico.js";
import { ServicoAnalise } from "../modulos/analise/servico.js";
import { rotasDeRoteamento } from "../modulos/areas/rotasDaSala.js";
import { SimuladorDeRotas } from "../modulos/areas/simulador.js";
import { ServicoOperacao } from "../modulos/operacao/servico.js";
import { rotasAuditoria } from "../modulos/auditoria/rotas.js";
import { ServicoAuditoria } from "../modulos/auditoria/servico.js";
import { registrarAutenticacao } from "../modulos/autenticacao/plugin.js";
import { rotasAutenticacao } from "../modulos/autenticacao/rotas.js";
import { ServicoAutenticacao } from "../modulos/autenticacao/servico.js";
import { rotasAreas } from "../modulos/areas/rotas.js";
import { rotasRelatorios } from "../modulos/chamados/relatorios.js";
import { rotasChamados } from "../modulos/chamados/rotas.js";
import { ServicoChamados, type PublicadorBotoeira } from "../modulos/chamados/servico.js";
import { HubTempoReal } from "../modulos/notificacoes/hub.js";
import { type EnviadorPush, ServicoPush } from "../modulos/notificacoes/push.js";
import { rotasTempoReal } from "../modulos/notificacoes/rotas.js";
import { rotasSalas } from "../modulos/salas/rotas.js";
import { rotasSessoes } from "../modulos/sessoes/rotas.js";
import { rotasConfiguracoes } from "../modulos/configuracoes/rotas.js";
import { ServicoConfiguracoes } from "../modulos/configuracoes/servico.js";
import { ServicoBotoeiras } from "../modulos/salas/servico.js";
import { rotasUsuarios } from "../modulos/usuarios/rotas.js";
import { rotasAprovacoes } from "../modulos/usuarios/aprovacoes.js";

export interface DependenciasApp {
  config: Pick<Config, "JWT_SEGREDO" | "ACESSO_MINUTOS" | "RENOVACAO_DIAS" | "CORS_ORIGENS"> &
    Partial<
      Pick<
        Config,
        | "CADASTRO_ABERTO"
        | "CADASTRO_DOMINIOS"
        | "TRUST_PROXY"
        | "PAINEL_RENOVACAO_DIAS"
        | "FUSO_HORARIO"
      >
    >;
  db: Db;
  enviadorPush: EnviadorPush;
  /** Quem avisa a botoeira (MQTT). Resolvido tarde para quebrar a dependencia circular. */
  publicador: () => PublicadorBotoeira;
  /** Estado do MQTT para o /saude */
  mqttConectado?: () => boolean;
  /** Pasta com o build web do app (apps/agente/dist). Opcional. */
  pastaWeb?: string;
  /** Pasta com o build do console (apps/console/dist). Opcional. */
  pastaConsole?: string;
  logger?: boolean;
  /** Relogio do agendador e das contas de tempo (os testes usam um falso). */
  relogio?: Relogio;
  /** Para onde vao os logs (padrao: saida padrao). Usado nos testes. */
  destinoLog?: { write(linha: string): void };
}

export interface App {
  http: FastifyInstance;
  hub: HubTempoReal;
  chamados: ServicoChamados;
  botoeiras: ServicoBotoeiras;
  avisos: ServicoAvisos;
  auth: ServicoAutenticacao;
  auditoria: ServicoAuditoria;
  config: ServicoConfiguracoes;
  agendador: Agendador;
  push: ServicoPush;
  relogio: Relogio;
  fuso: string;
}

/** TRUST_PROXY ("10.0.0.5,172.16.0.0/12") -> lista para o Fastify; vazio -> false. */
export function proxiesConfiaveis(valor: string | undefined): string[] | false {
  const lista = (valor ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return lista.length ? lista : false;
}

/** Monta o servidor (raiz de composicao). Usado pelo main.ts e pelos testes. */
export async function criarApp(d: DependenciasApp): Promise<App> {
  const http = Fastify({
    logger:
      d.logger === false
        ? false
        : {
            level: "info",
            ...(d.destinoLog ? { stream: d.destinoLog } : {}),
            // Registra a ROTA (/chamados/:id), e nao a URL: sem ids, sem query string (o token do
            // WebSocket vai nela) e sem dado pessoal.
            serializers: {
              req: (r) => ({ method: r.method, url: r.routeOptions?.url ?? r.url.split("?")[0] }),
            },
            // Se algum dia um desses campos for parar num log, sai como [REDACTED]
            redact: [
              "req.headers.authorization",
              "senha",
              "*.senha",
              "tokenAcesso",
              "*.tokenAcesso",
              "tokenRenovacao",
              "*.tokenRenovacao",
              "token",
              "*.token",
            ],
          },
    // So acredita no X-Forwarded-For quando a requisicao vem do proxy configurado
    trustProxy: proxiesConfiaveis(d.config.TRUST_PROXY),
  });

  await http.register(cors, {
    origin:
      d.config.CORS_ORIGENS === "*" ? true : d.config.CORS_ORIGENS.split(",").map((s) => s.trim()),
  });
  await http.register(fastifyJwt, {
    secret: d.config.JWT_SEGREDO,
    sign: { expiresIn: `${d.config.ACESSO_MINUTOS}m` },
  });
  await http.register(websocket);
  instalarZod(http);

  http.setErrorHandler((erro, req, rep) => {
    if (erro instanceof ErroHttp)
      return rep
        .code(erro.status)
        .send({ codigo: erro.codigo, mensagem: erro.message, ...erro.extra });
    if (erro instanceof ZodError)
      return rep.code(400).send({
        codigo: "invalido",
        mensagem: erro.issues[0]?.message ?? "Dados inválidos",
        campos: erro.issues.map((i) => ({ campo: i.path.join("."), mensagem: i.message })),
      });
    const status = (erro as { statusCode?: number }).statusCode;
    if (status && status < 500)
      return rep
        .code(status)
        .send({ codigo: "requisicao_invalida", mensagem: (erro as Error).message });
    req.log.error(erro);
    return rep
      .code(500)
      .send({ codigo: "erro_interno", mensagem: "Erro interno. Tente novamente." });
  });

  const log = {
    info: (m: string) => http.log.info(m),
    warn: (m: string) => http.log.warn(m),
    error: (m: string) => http.log.error(m),
  };

  const hub = new HubTempoReal();
  const auditoria = new ServicoAuditoria(d.db);
  const config = new ServicoConfiguracoes(d.db);
  const relogio = d.relogio ?? relogioDoSistema;
  const fuso = d.config.FUSO_HORARIO ?? "America/Sao_Paulo";
  const agendador = new Agendador(d.db, relogio, fuso, log);
  const push = new ServicoPush(d.db, d.enviadorPush);
  const auth = new ServicoAutenticacao(
    d.db,
    (p) => http.jwt.sign(p),
    d.config.ACESSO_MINUTOS,
    d.config.RENOVACAO_DIAS,
    d.config.PAINEL_RENOVACAO_DIAS,
  );
  auth.aoEncerrar = (familias) => hub.desconectarSessoes(familias);
  const avisos = new ServicoAvisos(d.db, hub, push, config, relogio, log);
  const botoeiras = new ServicoBotoeiras(d.db, hub, avisos);
  const pushDeChamado = new PushDeChamado(d.db, push, config, relogio, fuso);
  const chamados = new ServicoChamados(
    d.db,
    hub,
    push,
    { responder: (sala, status) => d.publicador().responder(sala, status) },
    log,
    avisos,
    pushDeChamado,
    config,
  );

  registrarAutenticacao(http, d.db);
  rotasAutenticacao(http, d.db, auth, hub, push, config, avisos, {
    cadastroAberto: d.config.CADASTRO_ABERTO !== false,
    dominiosPermitidos: (d.config.CADASTRO_DOMINIOS ?? "")
      .split(",")
      .map((x) => x.trim().toLowerCase().replace(/^@/, ""))
      .filter(Boolean),
  });
  rotasChamados(http, d.db, chamados, fuso);
  rotasRelatorios(http, d.db);
  rotasUsuarios(http, d.db, hub, auditoria, avisos);
  rotasAprovacoes(http, d.db, hub, push, auditoria, avisos);
  rotasAreas(http, d.db, auditoria, avisos);
  rotasDeRoteamento(
    http,
    d.db,
    auditoria,
    avisos,
    new SimuladorDeRotas(d.db, chamados, pushDeChamado, config, relogio, fuso),
  );
  rotasAvisos(http, avisos, fuso);
  rotasTurnos(http, d.db, hub);
  rotasOperacao(http, d.db, new ServicoOperacao(d.db, relogio, fuso));
  rotasAnalise(http, d.db, new ServicoAnalise(d.db, config, relogio, fuso), relogio);
  const achados = new ServicoAchados(d.db, config, fuso);
  rotasAchados(http, d.db, achados);
  rotasSalas(http, d.db, botoeiras, auditoria, avisos);
  rotasAuditoria(http, auditoria);
  rotasSessoes(http, d.db, auth, auditoria);
  rotasConfiguracoes(http, d.db, config, auditoria);
  rotasTempoReal(http, d.db, hub);

  // App web (build do apps/agente) servido em /app, na mesma origem da API
  const comApp = !!d.pastaWeb && existsSync(join(d.pastaWeb, "index.html"));
  if (comApp) {
    await http.register(fastifyStatic, {
      root: d.pastaWeb!,
      prefix: "/app/",
      wildcard: true,
      index: "index.html",
      // o Expo exporta as fontes e imagens de pacotes em assets/__node_modules/.pnpm/...; com o
      // padrão ("ignore") elas caíam no index.html. A pasta é só o build, sem segredo nenhum.
      dotfiles: "allow",
    });
    http.get("/app", (_req, rep) => rep.redirect("/app/"));
  }
  // Console web (build do apps/console) em /console: gestão, administração e o painel de parede
  const comConsole = !!d.pastaConsole && existsSync(join(d.pastaConsole, "index.html"));
  if (comConsole) {
    await http.register(fastifyStatic, {
      root: d.pastaConsole!,
      prefix: "/console/",
      wildcard: true,
      index: "index.html",
      decorateReply: !comApp,
    });
    http.get("/console", (_req, rep) => rep.redirect("/console/"));
  }
  // A raiz leva ao console quando ele existe (no computador); o app do agente fica em /app
  if (comConsole || comApp)
    http.get("/", (_req, rep) => rep.redirect(comConsole ? "/console/" : "/app/"));
  // Rota inexistente: sempre por aqui. O 404 padrao do Fastify registra a URL inteira no log,
  // com a query (ex.: um token na URL do WebSocket digitada errado).
  http.setNotFoundHandler((req, rep) => {
    // SPA: rotas do app (ex.: /app/fila) devolvem o index.html
    if (comApp && req.method === "GET" && req.url.startsWith("/app/"))
      return rep.sendFile("index.html", d.pastaWeb!);
    if (comConsole && req.method === "GET" && req.url.startsWith("/console/"))
      return rep.sendFile("index.html", d.pastaConsole!);
    return rep.code(404).send({ codigo: "nao_encontrado", mensagem: "Rota não encontrada" });
  });

  // Operabilidade: endpoint de saude (banco + broker). Publico: nao expoe numeros internos.
  registrarEndpoint(http, endpoints.saude, async (_req, rep) => {
    const banco = await d.db.query("SELECT 1").then(
      () => true,
      () => false,
    );
    const mqtt = d.mqttConectado?.() ?? false;
    return rep.code(banco ? 200 : 503).send({ ok: banco && mqtt, banco, mqtt });
  });

  const saude = new ServicoSaude(d.db, hub, () => d.mqttConectado?.() ?? false, relogio);
  registrarEndpoint(http, endpoints.saudeSistema, async () => saude.estado());

  // RF13: botoeira offline por tempo prolongado, e sala "aguardando" sem chamado no sistema
  // (o chamado se perdeu no caminho). Os minutos vem das Configuracoes (avisos).
  agendador.registrar({
    nome: "monitor.botoeiras",
    intervaloMs: 60_000,
    executar: async (agora) => {
      const minutos = await config.obter("avisos");
      return {
        offline: await botoeiras.avisarOfflineProlongado(minutos.botoeiraOfflineMin, agora),
        semChamado: await botoeiras.avisarAguardandoSemChamado(minutos.salaSemChamadoMin, agora),
        salasNovas: await botoeiras.avisarSalasNovas(),
      };
    },
  });
  // Escalonamento: chamado aguardando alem da meta avisa os lideres e depois a gestao
  agendador.registrar({
    nome: "chamados.escalonar",
    intervaloMs: 60_000,
    executar: async (agora) => ({ escalonados: await chamados.escalonar(agora, fuso) }),
  });
  // Turno esquecido aberto fecha na duracao maxima (Configuracoes > turnos)
  agendador.registrar({
    nome: "turnos.expirar",
    intervaloMs: 15 * 60_000,
    executar: async (agora) => ({
      expirados: await expirarTurnos(
        d.db,
        (await config.obter("turnos")).duracaoMaximaHoras,
        agora,
      ),
    }),
  });
  // Achados (ADR-0008): as regras leves de hora em hora; todas, as 3h
  agendador.registrar({
    nome: "achados.hora",
    intervaloMs: 60 * 60_000,
    executar: (agora) => achados.rodar("hora", agora),
  });
  agendador.registrar({
    nome: "achados.completo",
    diariaAs: 3,
    executar: (agora) => achados.rodar("completo", agora),
  });
  // Retencao: apaga o que passou do prazo de cada tabela (Configuracoes), as 4h
  const retencao = new ServicoRetencao(d.db, config);
  agendador.registrar({
    nome: "retencao",
    diariaAs: 4,
    executar: (agora) => retencao.executar(agora),
  });
  http.addHook("onClose", async () => {
    agendador.parar();
    await push.ocioso();
  });

  return {
    http,
    hub,
    chamados,
    botoeiras,
    avisos,
    auth,
    auditoria,
    config,
    push,
    agendador,
    relogio,
    fuso,
  };
}
