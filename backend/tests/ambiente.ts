// Ambiente de teste: banco real (botoeira_teste), MQTT e push falsos.
import { criarApp, type App } from '../src/app/criarApp.js';
import { criarPool, type Db } from '../src/compartilhado/db.js';
import { migrar } from '../src/compartilhado/migrar.js';
import { gerarHashSenha } from '../src/modulos/autenticacao/senhas.js';
import type { PublicadorBotoeira, MensagemChamado } from '../src/modulos/chamados/servico.js';
import type { EnviadorPush, MensagemPush } from '../src/modulos/notificacoes/push.js';

export const URL_TESTE =
  process.env.TEST_DATABASE_URL ?? 'postgres://botoeira:botoeira@localhost:5432/botoeira_teste';

/**
 * Os testes apagam o banco inteiro (DROP SCHEMA). So aceitam um banco cujo nome termina em
 * "_teste", para que uma TEST_DATABASE_URL errada nunca apague o banco de desenvolvimento.
 */
export function garantirBancoDeTeste(url: string): void {
  let nome: string;
  try {
    nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    throw new Error('TEST_DATABASE_URL invalida.');
  }
  if (!nome.endsWith('_teste'))
    throw new Error(
      `Os testes apagam o banco inteiro e so rodam num banco terminado em "_teste" (recebido: "${nome || '(vazio)'}"). Confira a TEST_DATABASE_URL.`,
    );
}

export class PublicadorFalso implements PublicadorBotoeira {
  respostas: { sala: string; status: string }[] = [];
  online = true;
  async responder(sala: string, status: 'a_caminho' | 'concluido') {
    if (!this.online) return false;
    this.respostas.push({ sala, status });
    return true;
  }
}

export class PushFalso implements EnviadorPush {
  enviados: { tokens: string[]; msg: MensagemPush }[] = [];
  async enviar(tokens: string[], msg: MensagemPush) {
    this.enviados.push({ tokens: [...tokens].sort(), msg });
    return { tokensInvalidos: [] };
  }
  /** Tokens que receberam algum push */
  get destinatarios(): string[] {
    return [...new Set(this.enviados.flatMap((e) => e.tokens))].sort();
  }
}

export interface Ambiente {
  db: Db;
  app: App;
  mqtt: PublicadorFalso;
  push: PushFalso;
}

const SENHA = 'SenhaForte@123';

export async function criarAmbiente(): Promise<Ambiente> {
  garantirBancoDeTeste(URL_TESTE);
  const db = criarPool(URL_TESTE);
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrar(db);
  const mqtt = new PublicadorFalso();
  const push = new PushFalso();
  const app = await criarApp({
    config: { JWT_SEGREDO: 'segredo-de-teste-com-pelo-menos-32-caracteres!', ACESSO_MINUTOS: 15, RENOVACAO_DIAS: 30, CORS_ORIGENS: '*' },
    db,
    enviadorPush: push,
    publicador: () => mqtt,
    mqttConectado: () => true,
    logger: false,
  });
  await app.http.ready();
  return { db, app, mqtt, push };
}

/** Limpa os dados variaveis, mantendo areas e rotas iniciais. */
export async function limpar(a: Ambiente): Promise<void> {
  await a.db.query('TRUNCATE chamado_eventos, chamado_areas, chamados, auditoria_acessos, dispositivos_push, sessoes, usuario_areas, usuarios CASCADE');
  a.mqtt.respostas = [];
  a.mqtt.online = true;
  a.push.enviados = [];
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
  a: Ambiente, nome: string, perfil: 'agente' | 'gestor' | 'administrador', areas: string[] = [],
): Promise<UsuarioTeste> {
  const email = `${nome.toLowerCase().replace(/\s+/g, '.')}@teste.local`;
  const { rows } = await a.db.query<{ id: string }>(
    'INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, $2, $3, $4) RETURNING id',
    [nome, email, await gerarHashSenha(SENHA), perfil],
  );
  const id = rows[0]!.id;
  if (areas.length)
    await a.db.query(
      'INSERT INTO usuario_areas (usuario_id, area_id) SELECT $1, id FROM areas WHERE codigo = ANY($2)',
      [id, areas],
    );
  const login = await a.app.http.inject({ method: 'POST', url: '/auth/login', payload: { email, senha: SENHA } });
  const { tokenAcesso, tokenRenovacao } = login.json();
  const tokenPush = `ExponentPushToken[${nome.replace(/\s+/g, '')}]`;
  await a.app.http.inject({
    method: 'POST', url: '/dispositivos', headers: { authorization: `Bearer ${tokenAcesso}` },
    payload: { token: tokenPush, plataforma: 'android' },
  });
  return { id, email, token: tokenAcesso, tokenRenovacao, tokenPush };
}

export const SENHA_TESTE = SENHA;

export function chamado(pedido: string, extra: Partial<MensagemChamado> = {}): MensagemChamado {
  return {
    id: `sala-03-1-${Math.floor(Math.random() * 1e6)}`,
    sala: 'sala-03',
    nome: 'Sala 03',
    pedido,
    descricao: `Pedido ${pedido}`,
    prioridade: pedido === 'emergencia' ? 'alta' : 'normal',
    hora: '14:32:10',
    tentativa: 1,
    ...extra,
  };
}

export const auth = (u: UsuarioTeste) => ({ authorization: `Bearer ${u.token}` });

/** Espera as notificacoes disparadas em segundo plano (push nao bloqueia o MQTT). */
export const aguardarPush = () => new Promise((r) => setTimeout(r, 50));
