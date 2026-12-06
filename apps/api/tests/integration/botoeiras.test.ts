// T33: eventos da botoeira e salas. Mudancas de status e de estado vao para botoeira_eventos; um
// "online" que nao veio retido do broker conta como reconexao; o retido (o backend reconectou) nao.
// A sala que surge pela botoeira abre o aviso botoeira_nova, que fecha quando o administrador cadastra.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { IntegracaoMqtt } from "../../src/integracoes/mqtt/cliente.js";
import {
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
const raiz = "hubgoias7f3a/botoeira";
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
});

const integracao = () =>
  new IntegracaoMqtt(
    { MQTT_URL: "", MQTT_RAIZ: raiz },
    a.app.chamados,
    a.app.botoeiras,
    a.app.avisos,
    {
      info() {},
      warn() {},
      error() {},
    },
  );
const eventos = async (sala: string) =>
  (
    await a.db.query(
      `SELECT e.tipo, e.estado, e.anterior, e.retido FROM botoeira_eventos e
         JOIN salas s ON s.id = e.sala_id WHERE s.codigo = $1 ORDER BY e.id`,
      [sala],
    )
  ).rows;
const botoeira = async (sala: string) =>
  (
    (
      await a.app.http.inject({ method: "GET", url: "/botoeiras", headers: auth(gestor) })
    ).json() as {
      sala: { codigo: string; cadastrada: boolean; andar: string | null };
      status: string;
      onlineDesde: string | null;
    }[]
  ).find((b) => b.sala.codigo === sala)!;
const avisosAbertos = async () =>
  (await a.app.http.inject({ method: "GET", url: "/avisos", headers: auth(gestor) })).json() as {
    tipo: string;
    sala: { codigo: string } | null;
  }[];

describe("T33 botoeira e salas", () => {
  it("grava mudancas de status, reconexoes e mudancas de estado", async () => {
    const m = integracao();
    await m.tratar(`${raiz}/sala-03/status`, "online", true); // retido: o backend reconectou
    await m.tratar(`${raiz}/sala-03/status`, "online", true); // de novo retido: nada muda
    await m.tratar(`${raiz}/sala-03/status`, "online", false); // a botoeira reconectou
    await m.tratar(`${raiz}/sala-03/status`, "offline", false); // Last Will
    await m.tratar(`${raiz}/sala-03/estado`, "ocioso", true);
    await m.tratar(`${raiz}/sala-03/estado`, "ocioso", false); // repetido: nada muda
    await m.tratar(`${raiz}/sala-03/estado`, "aguardando", false);

    expect(await eventos("sala-03")).toEqual([
      { tipo: "online", estado: null, anterior: "desconhecido", retido: true },
      { tipo: "online", estado: null, anterior: "online", retido: false },
      { tipo: "offline", estado: null, anterior: "online", retido: false },
      { tipo: "estado", estado: "ocioso", anterior: null, retido: true },
      { tipo: "estado", estado: "aguardando", anterior: "ocioso", retido: false },
    ]);
  });

  it("online_desde: comeca na conexao, sobrevive ao retido e zera no offline", async () => {
    const m = integracao();
    await m.tratar(`${raiz}/sala-03/status`, "offline", false);
    expect((await botoeira("sala-03")).onlineDesde).toBeNull();
    await m.tratar(`${raiz}/sala-03/status`, "online", false);
    const desde = (await botoeira("sala-03")).onlineDesde;
    expect(desde).not.toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    await m.tratar(`${raiz}/sala-03/status`, "online", true);
    expect((await botoeira("sala-03")).onlineDesde).toBe(desde);
    await m.tratar(`${raiz}/sala-03/status`, "online", false); // reconectou: conta de novo
    expect((await botoeira("sala-03")).onlineDesde).not.toBe(desde);
  });

  it("botoeira de sala desconhecida abre o aviso, uma vez; cadastrar a sala fecha", async () => {
    const m = integracao();
    await m.tratar(`${raiz}/sala-77/status`, "online", false);
    await m.tratar(`${raiz}/sala-77/estado`, "ocioso", false);
    expect((await botoeira("sala-77")).sala.cadastrada).toBe(false);
    const abertos = (await avisosAbertos()).filter((v) => v.tipo === "botoeira_nova");
    expect(abertos).toEqual([
      expect.objectContaining({ sala: expect.objectContaining({ codigo: "sala-77" }) }),
    ]);
    expect(await a.app.botoeiras.avisarSalasNovas()).toBe(0); // ja avisado

    const r = await a.app.http.inject({
      method: "POST",
      url: "/admin/salas",
      headers: auth(admin),
      payload: { codigo: "sala-77", nome: "Sala 77", andar: "2", bloco: "B", capacidade: 30 },
    });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({
      codigo: "sala-77",
      cadastrada: true,
      andar: "2",
      capacidade: 30,
    });
    expect((await avisosAbertos()).filter((v) => v.tipo === "botoeira_nova")).toEqual([]);
    // cadastrar de novo o mesmo codigo: conflito
    const de2 = await a.app.http.inject({
      method: "POST",
      url: "/admin/salas",
      headers: auth(admin),
      payload: { codigo: "sala-77", nome: "Outra" },
    });
    expect(de2.json().codigo).toBe("codigo_em_uso");
  });

  it("a sala que chegou por um chamado vira aviso pelo monitor", async () => {
    await a.app.chamados.receberChamado(chamado("limpeza", { sala: "sala-88", id: "sala-88-1-1" }));
    expect((await a.app.agendador.executar("monitor.botoeiras")).resultado).toMatchObject({
      salasNovas: 1,
    });
    expect((await avisosAbertos()).map((v) => v.tipo)).toContain("botoeira_nova");
  });

  it("alterar a sala grava andar, bloco e capacidade, e o desfazer volta tudo", async () => {
    const salas = (
      await a.app.http.inject({ method: "GET", url: "/admin/salas", headers: auth(admin) })
    ).json() as { id: string; codigo: string }[];
    const id = salas.find((s) => s.codigo === "sala-03")!.id;
    const r = await a.app.http.inject({
      method: "PATCH",
      url: `/admin/salas/${id}`,
      headers: auth(admin),
      payload: { andar: "Térreo", capacidade: 40 },
    });
    expect(r.json()).toMatchObject({
      andar: "Térreo",
      bloco: null,
      capacidade: 40,
      cadastrada: true,
    });
    const [entrada] = (
      await a.app.http.inject({
        method: "GET",
        url: "/admin/auditoria?acao=sala.alterar",
        headers: auth(admin),
      })
    ).json();
    const desfeito = await a.app.http.inject({
      method: "POST",
      url: `/admin/auditoria/${entrada.id}/desfazer`,
      headers: auth(admin),
      payload: { motivo: "teste do desfazer" },
    });
    expect(desfeito.statusCode).toBe(200);
    const sala = (await botoeira("sala-03")).sala;
    expect(sala.andar).toBeNull();
  });
});
