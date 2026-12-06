// T35 (visao geral), T36 (quando e capacidade), T37 (onde, roteamento, desistencia, equipe,
// confiabilidade, emergencias) com numeros exatos sobre um historico fixo, e o T22 da analise:
// o lider so ve a propria area e pedir outra responde 404 com auditoria.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  auth,
  criarAmbiente,
  criarUsuario,
  limpar,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";
import { inserirChamado, inserirTurno, local } from "../fixtures/historico.js";

let a: Ambiente;
let gestor: UsuarioTeste;
let lider: UsuarioTeste;
let agente: UsuarioTeste;
let ids: Record<string, string>;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});

/** Semana de 2/11 (segunda) a 9/11, comparada com a semana anterior. */
const PERIODO = `de=${local(2, 0).toISOString()}&ate=${local(9, 0).toISOString()}`;

beforeEach(async () => {
  await limpar(a);
  gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
  lider = await criarUsuario(a, "Lia Limpeza", "lider", ["limpeza"]);
  agente = await criarUsuario(a, "Rui Limpeza", "agente", ["limpeza"]);
  ids = {
    // segunda 10:00: assumido em 4 min (dentro da meta de 10), atendido em 10 min
    c1: await inserirChamado(a, {
      pedido: "limpeza",
      areas: ["limpeza"],
      recebido: local(2, 10, 0),
      assumidoApos: 4,
      concluidoApos: 10,
      assumidoPor: agente.id,
      tentativas: 3,
    }),
    // segunda 10:02: o mesmo pedido de novo (reincidencia), assumido em 12 min (fora), 20 min
    c2: await inserirChamado(a, {
      pedido: "limpeza",
      areas: ["limpeza"],
      recebido: local(2, 10, 2),
      assumidoApos: 12,
      concluidoApos: 20,
      assumidoPor: agente.id,
    }),
    // terca 14:00: a sala desistiu em 15 min
    c3: await inserirChamado(a, {
      pedido: "limpeza",
      areas: ["limpeza"],
      recebido: local(3, 14, 0),
      canceladoApos: 15,
    }),
    // quarta 09:00: emergencia, assumida em 2 min (meta 5), atendida em 5
    c4: await inserirChamado(a, {
      pedido: "emergencia",
      areas: ["seguranca", "gestao"],
      prioridade: "alta",
      recebido: local(4, 9, 0),
      assumidoApos: 2,
      concluidoApos: 5,
    }),
    // semana anterior: assumido em 6 min
    anterior: await inserirChamado(a, {
      pedido: "limpeza",
      areas: ["limpeza"],
      recebido: new Date(Date.UTC(2026, 9, 26, 13, 0)), // segunda, 26/10, 10:00
      assumidoApos: 6,
      concluidoApos: 10,
    }),
  };
  await inserirTurno(a, agente.id, local(2, 8), local(2, 12));
});

const analise = (u: UsuarioTeste, rota: string, extra = "") =>
  a.app.http.inject({
    method: "GET",
    url: `/analise/${rota}?${PERIODO}${extra}`,
    headers: auth(u),
  });
const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;

describe("T35 visao geral", () => {
  it("indicadores do periodo, do anterior e a diferenca", async () => {
    const r = (await analise(gestor, "visao-geral")).json();
    expect(r.periodo).toEqual({
      de: local(2, 0).toISOString(),
      ate: local(9, 0).toISOString(),
      anteriorDe: new Date(Date.UTC(2026, 9, 26, 3, 0)).toISOString(),
    });
    expect(r.indicadores).toEqual({
      // dentro: c1 e c4; fora: c2; estourada: c3 (ninguem assumiu)
      dentroDaMetaPct: { valor: 50, anterior: 100, delta: -50 },
      respostaMedianaSeg: { valor: 240, anterior: 360, delta: -120 },
      respostaP90Seg: { valor: 624, anterior: 360, delta: 264 },
      atendimentoMedianoSeg: { valor: 600, anterior: 600, delta: 0 },
      atendimentoP90Seg: { valor: 1080, anterior: 600, delta: 480 },
      chamados: { valor: 4, anterior: 1, delta: 3 },
      mediaPorDia: { valor: 0.6, anterior: 0.1, delta: 0.5 },
      desistenciaPct: { valor: 25, anterior: 0, delta: 25 },
      cancelados: { valor: 1, anterior: 0, delta: 1 },
      emergencias: { valor: 1, anterior: 0, delta: 1 },
      emergenciaRespostaMaxSeg: { valor: 120, anterior: null, delta: null },
    });
  });

  it("por dia e por area", async () => {
    const r = (await analise(gestor, "visao-geral")).json();
    const [limpeza, seguranca, gestao] = await Promise.all(
      ["limpeza", "seguranca", "gestao"].map(idArea),
    );
    expect(r.porDia).toEqual([
      { dia: "2026-11-02", total: 2, porArea: [{ areaId: limpeza, total: 2 }] },
      { dia: "2026-11-03", total: 1, porArea: [{ areaId: limpeza, total: 1 }] },
      {
        dia: "2026-11-04",
        total: 1,
        porArea: expect.arrayContaining([
          { areaId: seguranca, total: 1 },
          { areaId: gestao, total: 1 },
        ]),
      },
    ]);
    expect(r.porArea.map((x: { area: { codigo: string } }) => x.area.codigo)).toEqual([
      "limpeza",
      "gestao",
      "seguranca",
    ]);
    expect(r.porArea[0]).toEqual({
      area: expect.objectContaining({ codigo: "limpeza" }),
      chamados: 3,
      metaRespostaSeg: 600,
      dentroDaMetaPct: 33.3,
      respostaMedianaSeg: 480,
      respostaP90Seg: 672,
      atendimentoMedianoSeg: 900,
      desistenciaPct: 33.3,
      transferidos: 0,
    });
    expect(r.porArea[2]).toMatchObject({ metaRespostaSeg: 300, dentroDaMetaPct: 100 });
  });

  it("T22: o lider ve so a propria area; pedir outra responde 404 e fica auditado", async () => {
    const r = (await analise(lider, "visao-geral")).json();
    expect(r.indicadores.chamados.valor).toBe(3);
    expect(r.indicadores.emergencias.valor).toBe(0);
    expect(r.porArea.map((x: { area: { codigo: string } }) => x.area.codigo)).toEqual(["limpeza"]);

    const seg = await idArea("seguranca");
    for (const rota of ["visao-geral", "quando", "onde", "equipe", "emergencias"])
      expect((await analise(lider, rota, `&areaIds=${seg}`)).statusCode, rota).toBe(404);
    const { rows } = await a.db.query(
      "SELECT recurso, recurso_id FROM auditoria_acessos WHERE usuario_id = $1",
      [lider.id],
    );
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({ recurso: "analise", recurso_id: seg });
  });

  it("o agente nao ve a analise (403); periodo acima de 400 dias responde 400", async () => {
    expect((await analise(agente, "visao-geral")).statusCode).toBe(403);
    const longo = await a.app.http.inject({
      method: "GET",
      url: "/analise/visao-geral?de=2025-01-01T00:00:00Z&ate=2026-06-01T00:00:00Z",
      headers: auth(gestor),
    });
    expect(longo.statusCode).toBe(400);
  });
});

describe("T36 quando e capacidade", () => {
  it("mapa de calor, demanda x equipe nos dias uteis e pico de fila", async () => {
    const limpeza = await idArea("limpeza");
    const r = (await analise(gestor, "quando", `&areaIds=${limpeza}`)).json();
    expect(r.metaRespostaSeg).toBe(600);
    expect(r.mapaDeCalor).toEqual([
      { diaSemana: 1, hora: 10, chamados: 2, esperaMedianaSeg: 480 },
      { diaSemana: 2, hora: 14, chamados: 1, esperaMedianaSeg: null },
    ]);
    const hora = (h: number) =>
      r.demandaVsEquipe.find((x: { hora: number }) => x.hora === h) as {
        chamados: number;
        pessoas: number;
      };
    expect(r.demandaVsEquipe).toHaveLength(24);
    expect(hora(10)).toEqual({ hora: 10, chamados: 0.4, pessoas: 0.2 });
    expect(hora(8)).toMatchObject({ chamados: 0, pessoas: 0.2 });
    expect(hora(12)).toMatchObject({ pessoas: 0 });
    expect(hora(14)).toMatchObject({ chamados: 0.2 });
    expect(r.simultaneos).toEqual([
      { hora: 10, pico: 2 },
      { hora: 14, pico: 1 },
    ]);
  });
});

describe("T37 onde, roteamento, desistencia, equipe, confiabilidade e emergencias", () => {
  it("salas com reincidencia em 24 h e pedidos com a espera", async () => {
    const r = (await analise(gestor, "onde")).json();
    expect(r.salas).toEqual([
      {
        sala: expect.objectContaining({ codigo: "sala-03" }),
        chamados: 4,
        reincidencias: 1,
      },
    ]);
    expect(r.pedidos).toEqual([
      { pedido: "limpeza", descricao: "Pedido limpeza", chamados: 3, esperaMedianaSeg: 480 },
      { pedido: "emergencia", descricao: "Pedido emergencia", chamados: 1, esperaMedianaSeg: 120 },
    ]);
  });

  it("transferencias e pedidos sem rota", async () => {
    await a.db.query(
      `INSERT INTO chamado_eventos (chamado_id, tipo, area_id, detalhe, criado_em)
       SELECT $1, 'transferido', id, '{"de":["limpeza"],"para":"ti"}', $2 FROM areas WHERE codigo = 'ti'`,
      [ids.c1, local(2, 10, 1)],
    );
    for (const dia of [5, 6])
      await inserirChamado(a, {
        pedido: "cafe",
        areas: ["triagem"],
        semRota: true,
        recebido: local(dia, 11),
      });
    const r = (await analise(gestor, "roteamento")).json();
    expect(r.transferencias).toEqual([
      {
        de: expect.objectContaining({ codigo: "limpeza" }),
        para: expect.objectContaining({ codigo: "ti" }),
        total: 1,
      },
    ]);
    expect(r.semRota).toEqual([
      { pedido: "cafe", total: 2, destino: expect.objectContaining({ codigo: "triagem" }) },
    ]);
    const visao = (await analise(gestor, "visao-geral")).json();
    expect(
      visao.porArea.find((x: { area: { codigo: string } }) => x.area.codigo === "limpeza"),
    ).toMatchObject({ transferidos: 1 });
  });

  it("desistencia por faixa de espera", async () => {
    const r = (await analise(gestor, "desistencia")).json();
    expect(r.faixas).toEqual([
      { faixa: "0-2", chamados: 0, cancelados: 0, pct: null },
      { faixa: "2-5", chamados: 2, cancelados: 0, pct: 0 },
      { faixa: "5-10", chamados: 0, cancelados: 0, pct: null },
      { faixa: "10-20", chamados: 2, cancelados: 1, pct: 50 },
      { faixa: "20+", chamados: 0, cancelados: 0, pct: null },
    ]);
  });

  it("carga da equipe: horas em servico, chamados por hora e atendimento", async () => {
    const r = (await analise(lider, "equipe")).json();
    expect(r.pessoas).toEqual([
      {
        pessoa: { id: lider.id, nome: "Lia Limpeza" },
        areas: ["Limpeza"],
        emServicoSeg: 0,
        chamados: 0,
        porHora: null,
        atendimentoMedianoSeg: null,
      },
      {
        pessoa: { id: agente.id, nome: "Rui Limpeza" },
        areas: ["Limpeza"],
        emServicoSeg: 4 * 3600,
        chamados: 2,
        porHora: 0.5,
        atendimentoMedianoSeg: 900,
      },
    ]);
    // o gestor ve tambem quem e da Gestao
    const doGestor = (await analise(gestor, "equipe")).json();
    expect(doGestor.pessoas.map((p: { pessoa: { nome: string } }) => p.pessoa.nome)).toEqual([
      "Gil Gestor",
      "Lia Limpeza",
      "Rui Limpeza",
    ]);
  });

  it("confiabilidade: tempo offline, reconexoes, reenvios e falhas de push", async () => {
    await a.db.query(
      `INSERT INTO botoeira_eventos (sala_id, tipo, retido, criado_em)
       SELECT id, 'offline', false, $1::timestamptz FROM salas WHERE codigo = 'sala-03'
       UNION ALL SELECT id, 'online', false, $2::timestamptz FROM salas WHERE codigo = 'sala-03'`,
      [local(2, 9, 0), local(2, 9, 30)],
    );
    await a.db.query(
      `INSERT INTO push_envios (motivo, chamado_id, tokens, falhas, invalidos, criado_em)
       VALUES ('chamado', $1, 4, 1, 0, $2)`,
      [ids.c1, local(2, 10, 0)],
    );
    const r = (await analise(gestor, "confiabilidade")).json();
    expect(r).toMatchObject({
      offlineTotalSeg: 1800,
      reconexoes: 1,
      reenvios: 2,
      pushFalhasPct: 25,
    });
    expect(r.botoeiras).toEqual([
      {
        sala: expect.objectContaining({ codigo: "sala-03" }),
        offlineSeg: 1800,
        quedas: 1,
        reconexoes: 1,
      },
    ]);
  });

  it("emergencias: total, dentro da meta, mediana e pior resposta", async () => {
    const r = (await analise(gestor, "emergencias")).json();
    expect(r).toMatchObject({
      total: 1,
      dentroDaMeta: 1,
      respostaMedianaSeg: 120,
      respostaMaxSeg: 120,
    });
    expect(r.lista[0]).toMatchObject({ id: ids.c4, respostaSeg: 120, atendimentoSeg: 300 });
    expect((await analise(lider, "emergencias")).json().total).toBe(0);
  });
});
