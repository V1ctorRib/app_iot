// Testes de aceite da especificacao (secao 12), automatizados contra o banco real.
// T02, T08 e T10 (isolamento) DEVEM rodar a cada mudanca no backend.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IntegracaoMqtt } from '../../src/integracoes/mqtt/cliente.js';
import {
  aguardarPush, auth, chamado, criarAmbiente, criarUsuario, limpar, SENHA_TESTE, type Ambiente, type UsuarioTeste,
} from '../ambiente.js';

let a: Ambiente;
let seguranca: UsuarioTeste, limpeza: UsuarioTeste, ti: UsuarioTeste, manutencao: UsuarioTeste;
let gestor: UsuarioTeste, admin: UsuarioTeste, seguranca2: UsuarioTeste;

beforeAll(async () => { a = await criarAmbiente(); });
afterAll(async () => { await a.app.http.close(); await a.db.end(); });
beforeEach(async () => {
  await limpar(a);
  seguranca = await criarUsuario(a, 'Ana Seguranca', 'agente', ['seguranca']);
  seguranca2 = await criarUsuario(a, 'Bruno Seguranca', 'agente', ['seguranca']);
  limpeza = await criarUsuario(a, 'Carla Limpeza', 'agente', ['limpeza']);
  ti = await criarUsuario(a, 'Davi TI', 'agente', ['ti']);
  manutencao = await criarUsuario(a, 'Eva Manutencao', 'agente', ['manutencao']);
  gestor = await criarUsuario(a, 'Gil Gestor', 'gestor', ['gestao']);
  admin = await criarUsuario(a, 'Ivo Admin', 'administrador');
});

const listar = async (u: UsuarioTeste, q = '') =>
  (await a.app.http.inject({ method: 'GET', url: `/chamados${q}`, headers: auth(u) })).json() as { id: string; status: string; tentativas: number }[];
const acao = (u: UsuarioTeste, id: string, qual: 'a-caminho' | 'concluir') =>
  a.app.http.inject({ method: 'POST', url: `/chamados/${id}/${qual}`, headers: auth(u) });

describe('aceite', () => {
  it('T01 chamado normal: ar_ligar vai para a Seguranca, "A caminho" e "Concluir" avisam a botoeira', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('ar_ligar'));
    await aguardarPush();
    expect((await listar(seguranca)).map((c) => c.id)).toEqual([chamadoId]);
    expect(a.push.destinatarios).toContain(seguranca.tokenPush);

    const r1 = await acao(seguranca, chamadoId!, 'a-caminho');
    expect(r1.statusCode).toBe(200);
    expect(r1.json().respostaEnviada).toBe(true);
    const r2 = await acao(seguranca, chamadoId!, 'concluir');
    expect(r2.json().chamado.status).toBe('atendido');
    expect(a.mqtt.respostas).toEqual([
      { sala: 'sala-03', status: 'a_caminho' },
      { sala: 'sala-03', status: 'concluido' },
    ]);
  });

  it('T02 isolamento: limpeza so chega a area Limpeza (lista e push)', async () => {
    await a.app.chamados.receberChamado(chamado('limpeza'));
    await aguardarPush();
    expect(await listar(limpeza)).toHaveLength(1);
    for (const u of [seguranca, ti, manutencao]) expect(await listar(u)).toHaveLength(0);
    expect(await listar(gestor)).toHaveLength(1);           // gestor ve todas as areas
    expect(a.push.destinatarios).toEqual([limpeza.tokenPush]);
  });

  it('T03 reenvio: 3 tentativas do mesmo id geram um unico chamado com a tentativa atualizada', async () => {
    const msg = chamado('ti');
    const r1 = await a.app.chamados.receberChamado(msg);
    const r2 = await a.app.chamados.receberChamado({ ...msg, tentativa: 2 });
    const r3 = await a.app.chamados.receberChamado({ ...msg, tentativa: 3 });
    expect([r1.novo, r2.novo, r3.novo]).toEqual([true, false, false]);
    const lista = await listar(ti);
    expect(lista).toHaveLength(1);
    expect(lista[0]!.tentativas).toBe(3);
  });

  it('T04 cancelamento pela sala: sai da fila e fica como cancelado no historico', async () => {
    const msg = chamado('limpeza');
    await a.app.chamados.receberChamado(msg);
    await a.app.chamados.receberCancelamento({ id: msg.id, sala: msg.sala });
    expect(await listar(limpeza, '?status=aguardando,a_caminho')).toHaveLength(0);
    expect((await listar(limpeza, '?status=cancelado'))[0]!.status).toBe('cancelado');
  });

  it('T05 emergencia: vai para Seguranca e Gestao, com push de emergencia', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('emergencia'));
    await aguardarPush();
    expect((await listar(seguranca)).map((c) => c.id)).toEqual([chamadoId]);
    expect(await listar(limpeza)).toHaveLength(0);
    const envio = a.push.enviados.find((e) => e.msg.emergencia);
    expect(envio?.tokens.sort()).toEqual([gestor.tokenPush, seguranca.tokenPush, seguranca2.tokenPush].sort());
  });

  it('T07 reinicio: chamado aberto continua gravado no banco', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('apoio'));
    const { rows } = await a.db.query('SELECT status FROM chamados WHERE id = $1', [chamadoId]);
    expect(rows[0].status).toBe('aguardando');
  });

  it('T08 agente de Limpeza abrindo chamado de TI recebe 404 e fica na auditoria', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('ti'));
    const r = await a.app.http.inject({ method: 'GET', url: `/chamados/${chamadoId}`, headers: auth(limpeza) });
    expect(r.statusCode).toBe(404);
    const { rows } = await a.db.query('SELECT acao FROM auditoria_acessos WHERE usuario_id = $1', [limpeza.id]);
    expect(rows).toEqual([{ acao: 'ver' }]);
    expect((await a.app.http.inject({ method: 'GET', url: `/chamados/${chamadoId}`, headers: auth(ti) })).statusCode).toBe(200);
  });

  it('T09 codigo desconhecido vai para a Triagem e a Gestao e avisada', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('item_novo'));
    await aguardarPush();
    const r = await a.app.http.inject({ method: 'GET', url: `/chamados/${chamadoId}`, headers: auth(gestor) });
    expect(r.json().areas.map((x: { codigo: string }) => x.codigo)).toEqual(['triagem']);
    expect(r.json().semRota).toBe(true);
    expect(a.push.enviados.some((e) => e.msg.titulo === 'Rota não cadastrada' && e.tokens.includes(gestor.tokenPush))).toBe(true);
  });

  it('T10 acao em chamado de outra area e negada e nada e publicado na botoeira', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('ti'));
    expect((await acao(limpeza, chamadoId!, 'a-caminho')).statusCode).toBe(404);
    expect((await acao(limpeza, chamadoId!, 'concluir')).statusCode).toBe(404);
    expect(a.mqtt.respostas).toEqual([]);
    const { rowCount } = await a.db.query('SELECT 1 FROM auditoria_acessos WHERE usuario_id = $1', [limpeza.id]);
    expect(rowCount).toBe(2);
  });

  it('T11 dois agentes tocam "A caminho" ao mesmo tempo: so o primeiro assume', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('apoio'));
    const [r1, r2] = await Promise.all([acao(seguranca, chamadoId!, 'a-caminho'), acao(seguranca2, chamadoId!, 'a-caminho')]);
    const codigos = [r1.statusCode, r2.statusCode].sort();
    expect(codigos).toEqual([200, 409]);
    const perdedor = r1.statusCode === 409 ? r1 : r2;
    expect(perdedor.json().codigo).toBe('ja_assumido');
    expect(perdedor.json().mensagem).toMatch(/Em atendimento por/);
    expect(a.mqtt.respostas).toHaveLength(1);
  });

  it('T12 usuario desativado: token deixa de valer e push e removido', async () => {
    const r = await a.app.http.inject({
      method: 'PATCH', url: `/admin/usuarios/${limpeza.id}`, headers: auth(admin), payload: { ativo: false },
    });
    expect(r.statusCode).toBe(200);
    expect((await a.app.http.inject({ method: 'GET', url: '/chamados', headers: auth(limpeza) })).statusCode).toBe(401);
    expect((await a.app.http.inject({ method: 'POST', url: '/auth/refresh', payload: { tokenRenovacao: limpeza.tokenRenovacao } })).statusCode).toBe(401);
    const { rowCount } = await a.db.query('SELECT 1 FROM dispositivos_push WHERE usuario_id = $1', [limpeza.id]);
    expect(rowCount).toBe(0);
    const login = await a.app.http.inject({ method: 'POST', url: '/auth/login', payload: { email: limpeza.email, senha: SENHA_TESTE } });
    expect(login.statusCode).toBe(401);
  });

  it('T12 logout: sessao revogada e aparelho sai da lista de push', async () => {
    const r = await a.app.http.inject({
      method: 'POST', url: '/auth/logout', payload: { tokenRenovacao: ti.tokenRenovacao, tokenPush: ti.tokenPush },
    });
    expect(r.statusCode).toBe(204);
    expect((await a.app.http.inject({ method: 'POST', url: '/auth/refresh', payload: { tokenRenovacao: ti.tokenRenovacao } })).statusCode).toBe(401);
    await a.app.chamados.receberChamado(chamado('ti'));
    await aguardarPush();
    expect(a.push.destinatarios).not.toContain(ti.tokenPush);
  });

  it('T14 varias botoeiras ao mesmo tempo: sem perda nem duplicacao, cada uma na area certa', async () => {
    const msgs = Array.from({ length: 12 }, (_, i) =>
      chamado(['limpeza', 'ti', 'manut_luz', 'ar_ligar'][i % 4]!, { sala: `sala-${10 + i}`, id: `sala-${10 + i}-1-1` }));
    await Promise.all([...msgs, ...msgs].map((m) => a.app.chamados.receberChamado(m)));   // cada um 2x
    expect(await listar(gestor)).toHaveLength(12);
    expect(await listar(limpeza)).toHaveLength(3);
    expect(await listar(seguranca)).toHaveLength(3);
  });
});

describe('regras adicionais', () => {
  it('concluir: so quem assumiu ou a gestao', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('apoio'));
    expect((await acao(seguranca, chamadoId!, 'concluir')).json().codigo).toBe('nao_assumido');
    await acao(seguranca, chamadoId!, 'a-caminho');
    expect((await acao(seguranca2, chamadoId!, 'concluir')).statusCode).toBe(403);
    expect((await acao(gestor, chamadoId!, 'concluir')).statusCode).toBe(200);
  });

  it('responde a botoeira so para o chamado aberto mais recente da sala', async () => {
    const antigo = await a.app.chamados.receberChamado(chamado('apoio', { id: 'sala-03-1-1' }));
    await a.app.chamados.receberChamado(chamado('apoio', { id: 'sala-03-2-9' }));
    const r = await acao(seguranca, antigo.chamadoId!, 'a-caminho');
    expect(r.json().respostaEnviada).toBe(false);
    expect(a.mqtt.respostas).toEqual([]);
  });

  it('transferencia: some da fila de origem e entra na de destino', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado('ar_ligar'));
    const r = await a.app.http.inject({
      method: 'POST', url: `/chamados/${chamadoId}/transferir`, headers: auth(seguranca), payload: { area: 'manutencao' },
    });
    expect(r.statusCode).toBe(200);
    expect(await listar(seguranca)).toHaveLength(0);
    expect(await listar(manutencao)).toHaveLength(1);
    const det = await a.app.http.inject({ method: 'GET', url: `/chamados/${chamadoId}`, headers: auth(manutencao) });
    expect(det.json().eventos.map((e: { tipo: string }) => e.tipo)).toContain('transferido');
  });

  it('fila: emergencia no topo, depois do mais antigo para o mais novo', async () => {
    const c1 = await a.app.chamados.receberChamado(chamado('apoio'));
    const c2 = await a.app.chamados.receberChamado(chamado('apoio', { sala: 'sala-04', id: 'sala-04-1-1' }));
    const em = await a.app.chamados.receberChamado(chamado('emergencia', { sala: 'sala-05', id: 'sala-05-1-1' }));
    expect((await listar(seguranca, '?ordem=fila')).map((c) => c.id)).toEqual([em.chamadoId, c1.chamadoId, c2.chamadoId]);
  });

  it('login: bloqueio apos 5 senhas erradas', async () => {
    for (let i = 0; i < 5; i++)
      await a.app.http.inject({ method: 'POST', url: '/auth/login', payload: { email: ti.email, senha: 'errada' } });
    const r = await a.app.http.inject({ method: 'POST', url: '/auth/login', payload: { email: ti.email, senha: SENHA_TESTE } });
    expect(r.statusCode).toBe(429);
  });

  it('refresh rotaciona o token (o antigo deixa de valer)', async () => {
    const r1 = await a.app.http.inject({ method: 'POST', url: '/auth/refresh', payload: { tokenRenovacao: ti.tokenRenovacao } });
    expect(r1.statusCode).toBe(200);
    const r2 = await a.app.http.inject({ method: 'POST', url: '/auth/refresh', payload: { tokenRenovacao: ti.tokenRenovacao } });
    expect(r2.statusCode).toBe(401);
  });

  it('cadastros so para administrador', async () => {
    expect((await a.app.http.inject({ method: 'GET', url: '/admin/usuarios', headers: auth(gestor) })).statusCode).toBe(403);
    expect((await a.app.http.inject({ method: 'GET', url: '/admin/usuarios', headers: auth(admin) })).statusCode).toBe(200);
    expect((await a.app.http.inject({ method: 'GET', url: '/botoeiras', headers: auth(limpeza) })).statusCode).toBe(403);
  });

  it('MQTT: mensagens da botoeira passam pelo contrato e atualizam o painel de botoeiras (T06)', async () => {
    const raiz = 'hubgoias7f3a/botoeira';
    const mqtt = new IntegracaoMqtt({ MQTT_URL: '', MQTT_RAIZ: raiz }, a.app.chamados, a.app.botoeiras, a.app.hub,
      { info() {}, warn() {}, error() {} });
    await mqtt.tratar(`${raiz}/chamados`, JSON.stringify({ ...chamado('limpeza'), tipo: 'chamado' }), false);
    await mqtt.tratar(`${raiz}/chamados`, '{json quebrado', false);
    await mqtt.tratar(`${raiz}/sala-03/status`, 'online', true);
    await mqtt.tratar(`${raiz}/sala-03/status`, 'offline', false);   // Last Will
    expect(await listar(limpeza)).toHaveLength(1);
    const b = (await a.app.http.inject({ method: 'GET', url: '/botoeiras', headers: auth(gestor) })).json();
    expect(b.find((x: { sala: { codigo: string } }) => x.sala.codigo === 'sala-03').status).toBe('offline');
  });

  it('reconciliacao: estado retido "ocioso" encerra chamado aberto da sala', async () => {
    const raiz = 'hubgoias7f3a/botoeira';
    const mqtt = new IntegracaoMqtt({ MQTT_URL: '', MQTT_RAIZ: raiz }, a.app.chamados, a.app.botoeiras, a.app.hub,
      { info() {}, warn() {}, error() {} });
    await a.app.chamados.receberChamado(chamado('limpeza'));
    await mqtt.tratar(`${raiz}/sala-03/estado`, 'ocioso', false);   // nao retido: ignora
    expect(await listar(limpeza, '?status=aguardando')).toHaveLength(1);
    await mqtt.tratar(`${raiz}/sala-03/estado`, 'ocioso', true);    // retido: reconcilia
    expect(await listar(limpeza, '?status=aguardando')).toHaveLength(0);
  });
});
