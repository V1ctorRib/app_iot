// T34: rotas por sala e simulador. A excecao da sala vence a tabela geral so naquela sala, e o
// simulador da o mesmo resultado da realidade (areas, meta e quem recebe o push).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
let lider: UsuarioTeste;
let pessoas: UsuarioTeste[];
let sala03: string;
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
  lider = await criarUsuario(a, "Lia Limpeza", "lider", ["limpeza"]);
  pessoas = [
    lider,
    await criarUsuario(a, "Rui Limpeza", "agente", ["limpeza"]),
    await criarUsuario(a, "Teo Ti", "agente", ["ti"]),
    await criarUsuario(a, "Mia Manutencao", "agente", ["manutencao"]),
    await criarUsuario(a, "Sol Seguranca", "agente", ["seguranca"]),
    await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]),
  ];
  sala03 = (await a.db.query<{ id: string }>("SELECT id FROM salas WHERE codigo = 'sala-03'"))
    .rows[0]!.id;
});
afterEach(async () => {
  // as rotas gerais sao semeadas (nao truncadas): desfaz o que o teste mudou
  await a.db.query(
    `UPDATE rotas SET area_id = (SELECT id FROM areas WHERE codigo = 'ti'), prioridade_minima = NULL
      WHERE padrao = 'ti'`,
  );
});

const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;
const req = (
  u: UsuarioTeste,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  payload?: object,
) => a.app.http.inject({ method, url, headers: auth(u), payload });
const simular = async (pedido: string, sala = sala03, prioridade = "normal") =>
  (await req(admin, "POST", "/admin/rotas/simular", { sala, pedido, prioridade })).json();
const excecao = async (padrao: string, area: string, sala = sala03) =>
  req(admin, "POST", `/admin/salas/${sala}/rotas`, { padrao, areaId: await idArea(area) });

/** Recebe o chamado de verdade e devolve as areas, a meta e os tokens que receberam o push. */
async function real(pedido: string, extra: Parameters<typeof chamado>[1] = {}) {
  a.push.enviados = [];
  const { chamadoId } = await a.app.chamados.receberChamado(chamado(pedido, extra));
  await aguardarPush();
  const c = (await req(admin, "GET", `/chamados/${chamadoId}`)).json();
  return {
    areas: c.areas.map((x: { codigo: string }) => x.codigo).sort(),
    meta: c.metaRespostaSeg,
    // so o push do chamado (o aviso de rota nao cadastrada vai a gestao por outro caminho)
    tokens: [
      ...new Set(
        a.push.enviados
          .filter((e) => e.msg.dados?.chamadoId === chamadoId && !e.msg.titulo.startsWith("Rota"))
          .flatMap((e) => e.tokens),
      ),
    ].sort(),
  };
}
const tokensDe = (ids: string[]) =>
  pessoas
    .filter((p) => ids.includes(p.id))
    .map((p) => p.tokenPush)
    .sort();

describe("T34 rotas por sala e simulador", () => {
  it("a excecao da sala vence a tabela geral so naquela sala", async () => {
    expect((await excecao("ti", "manutencao")).statusCode).toBe(201);
    const naSala = await simular("ti");
    expect(naSala).toMatchObject({
      origem: "sala",
      regra: "ti",
      areas: [{ codigo: "manutencao" }],
    });
    expect((await real("ti")).areas).toEqual(["manutencao"]);

    const outra = await real("ti", { sala: "sala-07", nome: "Sala 07", id: "sala-07-1-1" });
    expect(outra.areas).toEqual(["ti"]);
    const sala07 = (
      await a.db.query<{ id: string }>("SELECT id FROM salas WHERE codigo = 'sala-07'")
    ).rows[0]!.id;
    expect(await simular("ti", sala07)).toMatchObject({
      origem: "geral",
      areas: [{ codigo: "ti" }],
    });
  });

  it("o simulador da o mesmo resultado da realidade", async () => {
    await excecao("limpeza", "ti");
    const casos: [string, "normal" | "alta"][] = [
      ["limpeza", "normal"],
      ["emergencia", "alta"],
      ["manut_eletrica", "normal"],
      ["ar_quente", "normal"],
      ["pedido_desconhecido", "normal"],
    ];
    for (const [i, [pedido, prioridade]] of casos.entries()) {
      // um chamado por vez na sala: o pedido novo desvincularia o anterior (e avisaria a gestao)
      await a.db.query("UPDATE chamados SET status = 'cancelado'");
      const s = await simular(pedido, sala03, prioridade);
      const r = await real(pedido, { id: `sala-03-9-${i}`, prioridade });
      expect(s.areas.map((x: { codigo: string }) => x.codigo).sort(), pedido).toEqual(r.areas);
      expect(s.metaRespostaSeg, pedido).toBe(r.meta);
      expect(tokensDe(s.destinatarios.pessoas.map((p: { id: string }) => p.id)), pedido).toEqual(
        r.tokens,
      );
    }
    expect(await simular("pedido_desconhecido")).toMatchObject({
      origem: "triagem",
      regra: null,
      areas: [{ codigo: "triagem" }],
    });
  });

  it("fora do expediente: sem escalonamento para o normal, e o push segue a regra da area", async () => {
    await req(admin, "PUT", "/admin/configuracoes/expediente", {
      areaId: await idArea("limpeza"),
      valor: { dias: {}, foraDoExpediente: "ninguem" },
    });
    const s = await simular("limpeza");
    expect(s.dentroDoExpediente).toEqual([
      { area: expect.objectContaining({ codigo: "limpeza" }), dentro: false },
    ]);
    expect(s.escalonamento).toEqual([]);
    expect(s.destinatarios.pessoas).toEqual([]);
    expect(s.destinatarios.foraDoExpediente).toEqual([await idArea("limpeza")]);
    expect((await real("limpeza")).tokens).toEqual([]);
  });

  it("dentro do expediente mostra as etapas do escalonamento e a meta", async () => {
    const s = await simular("limpeza");
    expect(s.metaRespostaSeg).toBe(600);
    expect(s.escalonamento.length).toBeGreaterThan(0);
    expect(s.escalonamento[0]).toMatchObject({ etapa: 1, prazoSeg: 600 });
  });

  it("a mediana de espera usa so a mesma hora do dia nas mesmas areas", async () => {
    const agora = new Date();
    const { chamadoId } = await a.app.chamados.receberChamado(
      chamado("limpeza"),
      new Date(agora.getTime() - 24 * 3600_000),
    );
    await a.db.query(
      "UPDATE chamados SET assumido_em = recebido_em + interval '4 minutes', status = 'atendido' WHERE id = $1",
      [chamadoId],
    );
    expect((await simular("limpeza")).esperaMedianaNessaHoraSeg).toBe(240);
    expect((await simular("ti")).esperaMedianaNessaHoraSeg).toBeNull();
  });

  it("matriz, alterar rota com auditoria e excluir excecao", async () => {
    await excecao("emergencia", "ti");
    const m = (await req(admin, "GET", "/admin/rotas/matriz")).json();
    const emergencia = m.linhas.find((l: { padrao: string }) => l.padrao === "emergencia");
    expect(emergencia.celulas).toHaveLength(2);
    expect(emergencia.excecoes).toBe(1);

    const ti = m.linhas.find((l: { padrao: string }) => l.padrao === "ti").celulas[0].rotaId;
    const alterada = await req(admin, "PATCH", `/admin/rotas/${ti}`, {
      areaId: await idArea("manutencao"),
      motivo: "TI terceirizada",
    });
    expect(alterada.json()).toMatchObject({ padrao: "ti", area: { codigo: "manutencao" } });
    const { rows } = await a.db.query(
      "SELECT acao, motivo FROM auditoria_admin WHERE recurso_id = $1",
      [ti],
    );
    expect(rows).toEqual([{ acao: "rota.alterar", motivo: "TI terceirizada" }]);
    expect((await simular("ti")).areas).toMatchObject([{ codigo: "manutencao" }]);

    const lista = (await req(admin, "GET", `/admin/salas/${sala03}/rotas`)).json();
    expect(lista).toMatchObject([{ padrao: "emergencia", area: { codigo: "ti" } }]);
    expect(
      (await req(admin, "DELETE", `/admin/salas/${sala03}/rotas/${lista[0].id}`)).statusCode,
    ).toBe(204);
    expect((await req(admin, "GET", `/admin/salas/${sala03}/rotas`)).json()).toEqual([]);
  });

  it("excecao de outra sala responde 404; o lider nao gere rotas (403)", async () => {
    const criada = (await excecao("ti", "manutencao")).json();
    await real("ti", { sala: "sala-07", nome: "Sala 07", id: "sala-07-1-1" });
    const { rows } = await a.db.query<{ id: string }>(
      "SELECT id FROM salas WHERE codigo = 'sala-07'",
    );
    const sala07 = rows[0]!.id;
    expect(
      (await req(admin, "DELETE", `/admin/salas/${sala07}/rotas/${criada.id}`)).statusCode,
    ).toBe(404);
    expect((await excecao("ti", "manutencao")).statusCode).toBe(409);
    expect(
      (await req(lider, "POST", "/admin/rotas/simular", { sala: sala03, pedido: "ti" })).statusCode,
    ).toBe(403);
  });
});
