// T32: avisos persistidos. Abrem uma vez por caso (repeticao soma ocorrencias), fecham por uma pessoa
// ou quando a condicao volta ao normal, e so chegam a quem pode ver as areas do aviso (regra 1):
// aviso sem area e so da gestao; o lider ve os da propria area; fora do escopo e 404 com registro.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  aguardarPush,
  auth,
  chamado,
  criarAmbiente,
  criarUsuario,
  limpar,
  ouvirTempoReal,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let admin: UsuarioTeste;
let gestor: UsuarioTeste;
let liderLimpeza: UsuarioTeste;
let liderTi: UsuarioTeste;
let agente: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  await a.db.query("DELETE FROM rotas WHERE padrao = 'cafe'"); // as rotas sao semeadas, nao truncadas
  admin = await criarUsuario(a, "Ana Admin", "administrador");
  gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
  liderLimpeza = await criarUsuario(a, "Lia Limpeza", "lider", ["limpeza"]);
  liderTi = await criarUsuario(a, "Tito Ti", "lider", ["ti"]);
  agente = await criarUsuario(a, "Rui Limpeza", "agente", ["limpeza"]);
});

const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;
const listar = async (u: UsuarioTeste, estado = "abertos") =>
  (
    await a.app.http.inject({ method: "GET", url: `/avisos?estado=${estado}`, headers: auth(u) })
  ).json();
const resolver = (u: UsuarioTeste, id: string, nota?: string) =>
  a.app.http.inject({
    method: "POST",
    url: `/avisos/${id}/resolver`,
    headers: auth(u),
    payload: nota ? { nota } : {},
  });
const botoeiraOffline = async (sala: string) => {
  await a.app.botoeiras.atualizarStatus(sala, "online");
  await a.app.botoeiras.atualizarStatus(sala, "offline");
  await a.db.query("UPDATE botoeiras SET ultimo_sinal_em = now() - interval '10 minutes'");
  return a.app.agendador.executar("monitor.botoeiras");
};

describe("T32 avisos", () => {
  it("botoeira offline: o monitor abre o aviso da gestao e ele fecha sozinho quando ela volta", async () => {
    const ws = ouvirTempoReal(a, gestor.id, "gestor", [await idArea("gestao")]);
    const wsLider = ouvirTempoReal(a, liderLimpeza.id, "lider", [await idArea("limpeza")]);
    await botoeiraOffline("sala-03");
    await aguardarPush();

    const [aviso] = await listar(gestor);
    expect(aviso).toMatchObject({
      tipo: "botoeira_offline",
      severidade: "critico",
      titulo: "Botoeira offline",
      areaIds: [],
      sala: { codigo: "sala-03" },
      ocorrencias: 1,
      resolvidoEm: null,
    });
    expect(await listar(liderLimpeza)).toEqual([]); // sem area: so quem ve todas
    expect(a.push.destinatarios).toEqual([admin.tokenPush, gestor.tokenPush].sort());

    await a.app.botoeiras.atualizarStatus("sala-03", "online");
    expect(await listar(gestor)).toEqual([]);
    const [hoje] = await listar(gestor, "resolvidos_hoje");
    expect(hoje).toMatchObject({
      id: aviso.id,
      resolucao: "condicao_normalizada",
      resolvidoPor: null,
    });
    ws.sair();
    wsLider.sair();
    expect(ws.tipos()).toEqual(expect.arrayContaining(["aviso.novo", "aviso.resolvido"]));
    expect(wsLider.tipos().filter((t) => t.startsWith("aviso."))).toEqual([]);
  });

  it("o mesmo pedido sem rota soma ocorrencias e a rota nova fecha o aviso", async () => {
    await a.app.chamados.receberChamado(chamado("cafe", { sala: "sala-01", id: "sala-01-1-1" }));
    await a.app.chamados.receberChamado(chamado("cafe", { sala: "sala-02", id: "sala-02-1-1" }));
    const avisos = await listar(gestor);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      tipo: "sem_rota",
      ocorrencias: 2,
      titulo: "Rota não cadastrada",
    });

    const r = await a.app.http.inject({
      method: "POST",
      url: "/admin/rotas",
      headers: auth(admin),
      payload: { padrao: "cafe", areaId: await idArea("limpeza") },
    });
    expect(r.statusCode).toBe(201);
    expect(await listar(gestor)).toEqual([]);
  });

  it("a rota so de emergencia nao fecha o aviso de um pedido normal", async () => {
    await a.app.chamados.receberChamado(chamado("cafe"));
    await a.app.http.inject({
      method: "POST",
      url: "/admin/rotas",
      headers: auth(admin),
      payload: { padrao: "cafe", areaId: await idArea("limpeza"), prioridadeMinima: "alta" },
    });
    expect(await listar(gestor)).toHaveLength(1);
  });

  it("aviso de area: o lider da area ve e resolve; o de outra area recebe 404 e fica registrado", async () => {
    const aviso = (await a.app.avisos.abrir({
      tipo: "cadastro_pendente",
      chave: "cadastro_pendente:teste",
      severidade: "info",
      areaIds: [await idArea("limpeza")],
      titulo: "Cadastro aguardando aprovação",
      texto: "Fulano quer entrar na área Limpeza",
    }))!;
    expect((await listar(liderLimpeza)).map((x: { id: string }) => x.id)).toEqual([aviso.id]);
    expect(await listar(liderTi)).toEqual([]);
    expect((await listar(gestor)).map((x: { id: string }) => x.id)).toEqual([aviso.id]);

    const negado = await resolver(liderTi, aviso.id);
    expect(negado.statusCode).toBe(404);
    const reg = await a.db.query(
      "SELECT acao, recurso, recurso_id FROM auditoria_acessos WHERE usuario_id = $1",
      [liderTi.id],
    );
    expect(reg.rows).toEqual([{ acao: "resolver", recurso: "aviso", recurso_id: aviso.id }]);

    expect((await resolver(agente, aviso.id)).statusCode).toBe(403); // agente nao resolve avisos
    const ok = await resolver(liderLimpeza, aviso.id, "Falei com ele");
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({
      resolucao: "pessoa",
      nota: "Falei com ele",
      resolvidoPor: { id: liderLimpeza.id, nome: "Lia Limpeza" },
    });
    expect((await resolver(liderLimpeza, aviso.id)).json().codigo).toBe("ja_resolvido");
  });

  it("o aviso do chamado acompanha a transferencia: a area que saiu deixa de ver", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("limpeza"));
    const areas = (
      await a.db.query<{ area_id: string }>(
        "SELECT area_id FROM chamado_areas WHERE chamado_id = $1",
        [chamadoId],
      )
    ).rows.map((r) => r.area_id);
    const aviso = (await a.app.avisos.abrir({
      tipo: "escalonamento",
      chave: `escalonamento:${chamadoId}:1`,
      severidade: "atencao",
      areaIds: areas,
      chamadoId,
      titulo: "Sala 03: chamado sem resposta",
      texto: "espera há 12 min",
    }))!;
    expect((await listar(liderLimpeza)).map((x: { id: string }) => x.id)).toEqual([aviso.id]);
    expect(await listar(liderTi)).toEqual([]);

    const ti = ouvirTempoReal(a, liderTi.id, "lider", [await idArea("ti")]);
    const limpeza = ouvirTempoReal(a, liderLimpeza.id, "lider", [await idArea("limpeza")]);
    const r = await a.app.http.inject({
      method: "POST",
      url: `/chamados/${chamadoId}/transferir`,
      headers: auth(agente),
      payload: { area: "ti", motivo: "É o projetor" },
    });
    expect(r.statusCode).toBe(200);
    expect(await listar(liderLimpeza)).toEqual([]);
    expect((await listar(liderTi)).map((x: { id: string }) => x.id)).toEqual([aviso.id]);
    expect(ti.msgs.filter((m) => m.tipo === "aviso.atualizado").map((m) => m.dados.id)).toEqual([
      aviso.id,
    ]);
    // a area que saiu so fica sabendo que o chamado saiu, sem o texto do aviso
    expect(limpeza.tipos()).toEqual(["chamado.removido"]);
    ti.sair();
    limpeza.sair();
  });

  it("depois de resolvido, o mesmo caso abre um aviso novo", async () => {
    const abrir = () =>
      a.app.avisos.abrir({
        tipo: "broker",
        chave: "broker",
        severidade: "critico",
        titulo: "Sem conexão com as botoeiras",
        texto: "x",
      });
    const primeiro = (await abrir())!;
    expect((await abrir())!.id).toBe(primeiro.id);
    await a.app.avisos.resolverPorCondicao(["broker"]);
    const segundo = (await abrir())!;
    expect(segundo.id).not.toBe(primeiro.id);
    expect(segundo.ocorrencias).toBe(1);
  });

  it("aprovar o cadastro fecha o aviso de cadastro pendente", async () => {
    const limpeza = await idArea("limpeza");
    const { rows } = await a.db.query<{ id: string }>(
      `INSERT INTO usuarios (nome, email, perfil, aprovacao, area_solicitada_id)
       VALUES ('Novo', 'novo@teste.local', 'agente', 'pendente', $1) RETURNING id`,
      [limpeza],
    );
    const id = rows[0]!.id;
    await a.app.avisos.abrir({
      tipo: "cadastro_pendente",
      chave: `cadastro_pendente:${id}`,
      severidade: "info",
      areaIds: [limpeza],
      usuarioId: id,
      titulo: "Cadastro aguardando aprovação",
      texto: "Novo quer entrar na área Limpeza",
    });
    const r = await a.app.http.inject({
      method: "POST",
      url: `/aprovacoes/${id}/aprovar`,
      headers: auth(liderLimpeza),
      payload: {},
    });
    expect(r.statusCode).toBe(200);
    expect(await listar(liderLimpeza)).toEqual([]);
  });

  it("o push de cada tipo segue as Configuracoes", async () => {
    const destinos = (await a.app.config.obter("avisos")).destinos;
    await a.app.http.inject({
      method: "PUT",
      url: "/admin/configuracoes/avisos",
      headers: auth(admin),
      payload: {
        valor: {
          ...(await a.app.config.obter("avisos")),
          destinos: { ...destinos, botoeira_offline: { push: false, para: ["gestao"] } },
        },
      },
    });
    await botoeiraOffline("sala-03");
    await aguardarPush();
    expect(await listar(gestor)).toHaveLength(1);
    expect(a.push.enviados).toEqual([]);
  });

  it("aviso para os lideres de uma area sem lider vai para a gestao", async () => {
    await a.app.avisos.abrir({
      tipo: "escalonamento",
      chave: "escalonamento:teste",
      severidade: "atencao",
      areaIds: [await idArea("manutencao")],
      titulo: "Chamado passou da meta",
      texto: "x",
    });
    await aguardarPush();
    // escalonamento: para lideres e gestao. Sem lider na Manutencao, so a gestao recebe
    expect(a.push.destinatarios).toEqual([admin.tokenPush, gestor.tokenPush].sort());
    a.push.enviados = [];
    await a.app.avisos.abrir({
      tipo: "cadastro_pendente",
      chave: "cadastro_pendente:outro",
      severidade: "info",
      areaIds: [await idArea("limpeza")],
      titulo: "Cadastro aguardando aprovação",
      texto: "x",
    });
    await aguardarPush();
    expect(a.push.destinatarios).toEqual([liderLimpeza.tokenPush]);
  });
});
