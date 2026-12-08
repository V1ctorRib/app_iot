// Ambiente de teste: banco real (botoeira_teste), MQTT e push falsos.
import { criarApp, type App, type DependenciasApp } from "../src/app/criarApp.js";
import { criarPool, type Db } from "../src/compartilhado/db.js";
import { migrar } from "../src/compartilhado/migrar.js";
import { gerarHashSenha } from "../src/modulos/autenticacao/senhas.js";
import type { PublicadorBotoeira, MensagemChamado } from "../src/modulos/chamados/servico.js";
import type { EnviadorPush, MensagemPush } from "../src/modulos/notificacoes/push.js";
import { PERMISSOES_DO_PERFIL } from "../src/modulos/permissoes/catalogo.js";
import { escopoDe } from "../src/modulos/permissoes/escopo.js";
import type { Perfil } from "@botoeira/contrato";

export const URL_TESTE =
  process.env.TEST_DATABASE_URL ?? "postgres://botoeira:botoeira@localhost:5432/botoeira_teste";

/**
 * Os testes apagam o banco inteiro (DROP SCHEMA). So aceitam um banco cujo nome termina em
 * "_teste", para que uma TEST_DATABASE_URL errada nunca apague o banco de desenvolvimento.
 */
export function garantirBancoDeTeste(url: string): void {
  let nome: string;
  try {
    nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  } catch {
    throw new Error("TEST_DATABASE_URL invalida.");
  }
  if (!nome.endsWith("_teste"))
    throw new Error(
      `Os testes apagam o banco inteiro e so rodam num banco terminado em "_teste" (recebido: "${nome || "(vazio)"}"). Confira a TEST_DATABASE_URL.`,
    );
}

export class PublicadorFalso implements PublicadorBotoeira {
  respostas: { sala: string; status: string }[] = [];
  online = true;
  async responder(sala: string, status: "a_caminho" | "concluido") {
    if (!this.online) return false;
    this.respostas.push({ sala, status });
    return true;
  }
}

export class PushFalso implements EnviadorPush {
  enviados: { tokens: string[]; msg: MensagemPush }[] = [];
  /** Simula uma falha no envio (rede ou banco), para testar que nada derruba o processo. */
  falhar = false;
  async enviar(tokens: string[], msg: MensagemPush) {
    if (this.falhar) throw new Error("falha simulada no push");
    this.enviados.push({ tokens: [...tokens].sort(), msg });
    return { tokensInvalidos: [] };
  }
  /** Tokens que receberam algum push */
  get destinatarios(): string[] {
    return [...new Set(this.enviados.flatMap((e) => e.tokens))].sort();
  }
}

/** Relogio dos testes: comeca agora e anda quando o teste manda. */
export class RelogioFalso {
  constructor(public atual = new Date()) {}
  agora(): Date {
    return new Date(this.atual);
  }
  avancar(minutos: number): Date {
    this.atual = new Date(this.atual.getTime() + minutos * 60_000);
    return this.agora();
  }
  definir(d: Date | string): Date {
    this.atual = new Date(d);
    return this.agora();
  }
}

export interface Ambiente {
  db: Db;
  app: App;
  mqtt: PublicadorFalso;
  push: PushFalso;
  relogio: RelogioFalso;
}

const SENHA = "SenhaForte@123";

type ConfigApp = DependenciasApp["config"];
const CONFIG_TESTE: ConfigApp = {
  JWT_SEGREDO: "segredo-de-teste-com-pelo-menos-32-caracteres!",
  ACESSO_MINUTOS: 15,
  RENOVACAO_DIAS: 30,
  CORS_ORIGENS: "*",
};

/** Monta um app sobre um banco ja migrado. Permite criar um segundo app com outra config. */
export async function criarAppDeTeste(
  db: Db,
  mqtt: PublicadorFalso,
  push: PushFalso,
  config: Partial<ConfigApp> = {},
  destinoLog?: { write(linha: string): void },
  relogio?: RelogioFalso,
  extra: Partial<DependenciasApp> = {},
): Promise<App> {
  const app = await criarApp({
    ...extra,
    config: { ...CONFIG_TESTE, ...config },
    db,
    enviadorPush: push,
    publicador: () => mqtt,
    mqttConectado: () => true,
    logger: destinoLog !== undefined,
    destinoLog,
    relogio,
  });
  await app.http.ready();
  return app;
}

export async function criarAmbiente(config: Partial<ConfigApp> = {}): Promise<Ambiente> {
  garantirBancoDeTeste(URL_TESTE);
  const db = criarPool(URL_TESTE);
  await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrar(db);
  const mqtt = new PublicadorFalso();
  const push = new PushFalso();
  const relogio = new RelogioFalso();
  const app = await criarAppDeTeste(db, mqtt, push, config, undefined, relogio);
  return { db, app, mqtt, push, relogio };
}

const truncar = (a: Ambiente) =>
  a.db.query(
    "TRUNCATE tutoriais_vistos, chamado_eventos, chamado_areas, chamados, auditoria_acessos, auditoria_admin, tentativas_login, tokens_uso_unico, configuracoes, avisos, botoeira_eventos, turnos, filtros_salvos, rotas_sala, push_envios, achados, agendador_execucoes, eventos_sistema, dispositivos_push, sessoes, usuario_areas, usuarios CASCADE",
  );

/** Limpa os dados variaveis, mantendo areas e rotas iniciais. */
export async function limpar(a: Ambiente): Promise<void> {
  // um push do teste anterior ainda pode estar gravando em push_envios: espera, e repete o
  // TRUNCATE se mesmo assim colidir (deadlock com a checagem de chave estrangeira)
  await a.app.push.ocioso();
  for (let tentativa = 1; ; tentativa++) {
    try {
      await truncar(a);
      break;
    } catch (e) {
      if ((e as { code?: string }).code !== "40P01" || tentativa === 3) throw e;
    }
  }
  // so a sala da seed (migration 002) fica: as que os testes criam nao vazam para o proximo
  await a.db.query("DELETE FROM salas WHERE codigo <> 'sala-03'");
  await a.db.query(
    `UPDATE salas SET nome = 'Sala 03', ativa = true, andar = NULL, bloco = NULL, capacidade = NULL,
            cadastrada_em = COALESCE(cadastrada_em, now())`,
  );
  await a.db.query(
    `UPDATE botoeiras SET status = 'desconhecido', estado = NULL, estado_desde = NULL,
            ultimo_sinal_em = NULL, online_desde = NULL, offline_avisado = false,
            aguardando_avisado = false`,
  );
  await a.db.query("SELECT semear_configuracoes()");
  a.app.config.limparCache();
  a.mqtt.respostas = [];
  a.mqtt.online = true;
  a.push.enviados = [];
  a.push.falhar = false;
  a.relogio.definir(new Date());
}

export interface UsuarioTeste {
  id: string;
  email: string;
  token: string;
  tokenRenovacao: string;
  tokenPush: string;
}

/** Cria usuario, faz login pela API e registra um aparelho de push. */
export async function criarUsuario(
  a: Ambiente,
  nome: string,
  perfil: Perfil,
  areas: string[] = [],
): Promise<UsuarioTeste> {
  const email = `${nome.toLowerCase().replace(/\s+/g, ".")}@teste.local`;
  const { rows } = await a.db.query<{ id: string }>(
    "INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, $2, $3, $4) RETURNING id",
    [nome, email, await gerarHashSenha(SENHA), perfil],
  );
  const id = rows[0]!.id;
  if (areas.length)
    await a.db.query(
      "INSERT INTO usuario_areas (usuario_id, area_id) SELECT $1, id FROM areas WHERE codigo = ANY($2)",
      [id, areas],
    );
  // o painel nao entra com senha (so pelo codigo): a sessao dele e aberta direto
  const { tokenAcesso, tokenRenovacao } =
    perfil === "painel"
      ? await a.app.auth.emitir(id, null, { plataforma: "painel" })
      : (
          await a.app.http.inject({
            method: "POST",
            url: "/auth/login",
            payload: { email, senha: SENHA },
          })
        ).json();
  const tokenPush = `ExponentPushToken[${nome.replace(/\s+/g, "")}]`;
  await a.app.http.inject({
    method: "POST",
    url: "/dispositivos",
    headers: { authorization: `Bearer ${tokenAcesso}` },
    payload: { token: tokenPush, plataforma: "android" },
  });
  return { id, email, token: tokenAcesso, tokenRenovacao, tokenPush };
}

export const SENHA_TESTE = SENHA;

export interface MensagemTempoReal {
  tipo: string;
  dados: Record<string, unknown>;
}

/** Escuta o tempo real como uma conexao do perfil (sem abrir WebSocket de verdade). */
export function ouvirTempoReal(
  a: Ambiente,
  usuarioId: string,
  perfil: Perfil,
  areaIds: string[] = [],
  sessaoId?: string,
) {
  const msgs: MensagemTempoReal[] = [];
  const permissoes = PERMISSOES_DO_PERFIL[perfil];
  let fechada: string | null = null;
  const sair = a.app.hub.registrar(
    { usuarioId, sessaoId, permissoes, escopo: escopoDe(permissoes, areaIds) },
    {
      readyState: 1,
      send: (m) => msgs.push(JSON.parse(m) as MensagemTempoReal),
      close: (_codigo?: number, motivo?: string) => {
        fechada = motivo ?? "";
      },
    },
  );
  return {
    msgs,
    sair,
    get fechada() {
      return fechada;
    },
    tipos: () => msgs.map((m) => m.tipo),
  };
}

export function chamado(pedido: string, extra: Partial<MensagemChamado> = {}): MensagemChamado {
  return {
    id: `sala-03-1-${Math.floor(Math.random() * 1e6)}`,
    sala: "sala-03",
    nome: "Sala 03",
    pedido,
    descricao: `Pedido ${pedido}`,
    prioridade: pedido === "emergencia" ? "alta" : "normal",
    hora: "14:32:10",
    tentativa: 1,
    ...extra,
  };
}

export const auth = (u: UsuarioTeste) => ({ authorization: `Bearer ${u.token}` });

/** Espera as notificacoes disparadas em segundo plano (push nao bloqueia o MQTT). */
export const aguardarPush = () => new Promise((r) => setTimeout(r, 50));
