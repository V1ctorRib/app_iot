// T31: metas e escalonamento, com o relogio falso. O chamado guarda a meta de quando chegou; cada
// etapa vencida gera o evento e o aviso uma unica vez, para os lideres e depois para a gestao; o
// escalonamento nunca muda status nem areas; os avisos fecham quando alguem assume.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  aguardarPush,
  auth,
  chamado,
  criarAmbiente,
  criarUsuario,
  limpar,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let admin: UsuarioTeste;
let gestor: UsuarioTeste;
let lider: UsuarioTeste;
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
  admin = await criarUsuario(a, "Ana Admin", "administrador");
  gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
  lider = await criarUsuario(a, "Lia Lider", "lider", ["limpeza"]);
  agente = await criarUsuario(a, "Rui Limpeza", "agente", ["limpeza"]);
});

const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;
const receber = async (pedido = "limpeza", extra = {}) =>
  (await a.app.chamados.receberChamado(chamado(pedido, extra), a.relogio.agora())).chamadoId!;
const escalonar = async (minutos: number) =>
  (await a.app.agendador.executar("chamados.escalonar", a.relogio.avancar(minutos))).resultado;
const detalhe = async (id: string) =>
  (
    await a.app.http.inject({ method: "GET", url: `/chamados/${id}`, headers: auth(gestor) })
  ).json();
const avisos = async (u = gestor) =>
  (await a.app.http.inject({ method: "GET", url: "/avisos", headers: auth(u) })).json() as {
    tipo: string;
    chamadoId: string;
    dados: { etapa: number };
  }[];

describe("T31 metas e escalonamento", () => {
  it("o chamado guarda a meta de quando chegou (Limpeza 10 min, Seguranca 5 min)", async () => {
    const limpeza = await receber();
    expect((await detalhe(limpeza)).metaRespostaSeg).toBe(600);
    const emergencia = await receber("emergencia");
    expect((await detalhe(emergencia)).metaRespostaSeg).toBe(300);
    await a.app.http.inject({
      method: "PUT",
      url: "/admin/configuracoes/metas",
      headers: auth(admin),
      payload: { areaId: await idArea("limpeza"), valor: { respostaMin: 20, atendimentoMin: 30 } },
    });
    expect((await detalhe(limpeza)).metaRespostaSeg).toBe(600); // o passado nao muda
    await a.db.query("UPDATE chamados SET status = 'cancelado'");
    const depois = await receber("limpeza", { id: "sala-03-5-5" });
    expect(await detalhe(depois)).toMatchObject({
      metaRespostaSeg: 1200,
      metaAtendimentoSeg: 1800,
    });
  });

  it("etapa 1 na meta (lideres), etapa 2 no dobro (gestao), uma vez cada; nunca muda o chamado", async () => {
    const id = await receber();
    expect(await escalonar(9)).toEqual({ escalonados: 0 });
    a.push.enviados = [];
    expect(await escalonar(2)).toEqual({ escalonados: 1 }); // 11 min
    await aguardarPush();
    expect(a.push.destinatarios).toEqual([lider.tokenPush]);
    expect(await escalonar(1)).toEqual({ escalonados: 0 }); // nao repete
    expect((await avisos(lider)).map((v) => v.dados.etapa)).toEqual([1]);

    a.push.enviados = [];
    expect(await escalonar(9)).toEqual({ escalonados: 1 }); // 21 min
    await aguardarPush();
    expect(a.push.destinatarios).toEqual([admin.tokenPush, gestor.tokenPush].sort());

    const d = await detalhe(id);
    expect(d).toMatchObject({
      status: "aguardando",
      escalonamentoEtapa: 2,
      areas: [{ codigo: "limpeza" }],
    });
    expect(d.eventos.filter((e: { tipo: string }) => e.tipo === "escalonado")).toHaveLength(2);
  });

  it("assumir o chamado fecha os avisos de escalonamento", async () => {
    const id = await receber();
    await escalonar(11);
    expect(await avisos()).toHaveLength(1);
    await a.app.http.inject({
      method: "POST",
      url: `/chamados/${id}/a-caminho`,
      headers: auth(agente),
    });
    expect(await avisos()).toEqual([]);
    expect(await escalonar(30)).toEqual({ escalonados: 0 }); // a caminho nao escalona
  });

  it("fora do expediente so a emergencia escalona", async () => {
    for (const area of ["limpeza", "seguranca"])
      await a.app.http.inject({
        method: "PUT",
        url: "/admin/configuracoes/expediente",
        headers: auth(admin),
        payload: { areaId: await idArea(area), valor: { dias: {}, foraDoExpediente: "normal" } },
      });
    await receber();
    const emergencia = await receber("emergencia", { sala: "sala-04", id: "sala-04-1-1" });
    // 11 min: a limpeza (meta 10) ficaria na etapa 1, a emergencia (meta 5) passa das duas
    expect(await escalonar(11)).toEqual({ escalonados: 2 });
    expect(new Set((await avisos()).map((v) => v.chamadoId))).toEqual(new Set([emergencia]));
  });

  it("chamado com mais de 24 h nao escalona mais", async () => {
    await receber();
    a.relogio.avancar(60 * 25);
    expect(await escalonar(1)).toEqual({ escalonados: 0 });
  });
});
