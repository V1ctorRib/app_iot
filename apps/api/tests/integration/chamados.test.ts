// T42: observacao e etiquetas ao concluir, motivo ao transferir, "meus chamados", a sala hoje no
// detalhe, filtros novos, exportacao e filtros salvos. Tudo dentro do escopo (regra 1).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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
let gestor: UsuarioTeste;
let limpeza: UsuarioTeste;
let ti: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
  limpeza = await criarUsuario(a, "Rui Limpeza", "agente", ["limpeza"]);
  ti = await criarUsuario(a, "Tito Ti", "agente", ["ti"]);
});

const req = (u: UsuarioTeste, method: "GET" | "POST" | "DELETE", url: string, payload?: object) =>
  a.app.http.inject({ method, url, headers: auth(u), ...(payload ? { payload } : {}) });
const receber = async (pedido: string, n: number) =>
  (await a.app.chamados.receberChamado(chamado(pedido, { id: `sala-03-1-${n}` }))).chamadoId!;

describe("T42 chamados", () => {
  it("concluir guarda a observacao e as etiquetas, no chamado e no historico", async () => {
    const id = await receber("limpeza", 1);
    await req(limpeza, "POST", `/chamados/${id}/a-caminho`);
    const r = await req(limpeza, "POST", `/chamados/${id}/concluir`, {
      observacao: "Faltou saco de lixo",
      etiquetas: ["Material", "material", "lixo"],
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().chamado).toMatchObject({
      observacao: "Faltou saco de lixo",
      etiquetas: ["material", "lixo"],
    });
    const d = (await req(gestor, "GET", `/chamados/${id}`)).json();
    expect(d.eventos.find((e: { tipo: string }) => e.tipo === "concluido").detalhe).toEqual({
      observacao: "Faltou saco de lixo",
      etiquetas: ["material", "lixo"],
    });
    // sem corpo continua valendo (APK antigo)
    const outro = await receber("limpeza", 2);
    await req(limpeza, "POST", `/chamados/${outro}/a-caminho`);
    expect((await req(limpeza, "POST", `/chamados/${outro}/concluir`)).statusCode).toBe(200);
  });

  it("observacao longa demais e mais de 5 etiquetas: 400", async () => {
    const id = await receber("limpeza", 1);
    await req(limpeza, "POST", `/chamados/${id}/a-caminho`);
    expect(
      (await req(limpeza, "POST", `/chamados/${id}/concluir`, { observacao: "x".repeat(501) }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await req(limpeza, "POST", `/chamados/${id}/concluir`, {
          etiquetas: ["a", "b", "c", "d", "e", "f"],
        })
      ).statusCode,
    ).toBe(400);
  });

  it("transferir guarda o motivo", async () => {
    const id = await receber("limpeza", 1);
    await req(limpeza, "POST", `/chamados/${id}/transferir`, {
      area: "ti",
      motivo: "É o projetor",
    });
    const d = (await req(gestor, "GET", `/chamados/${id}`)).json();
    expect(d.eventos.find((e: { tipo: string }) => e.tipo === "transferido").detalhe).toMatchObject(
      {
        para: "ti",
        motivo: "É o projetor",
      },
    );
  });

  it("meus chamados: em andamento e concluidos hoje", async () => {
    const a1 = await receber("limpeza", 1);
    const a2 = await receber("limpeza", 2);
    await receber("limpeza", 3);
    await req(limpeza, "POST", `/chamados/${a1}/a-caminho`);
    await req(limpeza, "POST", `/chamados/${a2}/a-caminho`);
    await req(limpeza, "POST", `/chamados/${a2}/concluir`);
    const meus = (await req(limpeza, "GET", "/chamados/meus")).json();
    expect(meus.emAndamento.map((c: { id: string }) => c.id)).toEqual([a1]);
    expect(meus.concluidosHoje.map((c: { id: string }) => c.id)).toEqual([a2]);
  });

  it("o detalhe traz a sala hoje, so com os chamados que a pessoa ve", async () => {
    await receber("limpeza", 1);
    await receber("internet", 2); // TI: o agente da limpeza nao ve
    const id = await receber("limpeza", 3);
    const d = (await req(limpeza, "GET", `/chamados/${id}`)).json();
    expect(d.mesmaSala).toMatchObject({ hojeTotal: 2, hojeMesmoPedido: 2 });
    expect(d.mesmaSala.ultimos.map((c: { pedido: string }) => c.pedido)).toEqual(["limpeza"]);
    const g = (await req(gestor, "GET", `/chamados/${id}`)).json();
    expect(g.mesmaSala.hojeTotal).toBe(3);
  });

  it("um chamado de outro dia nao conta como pedido de hoje da sala", async () => {
    const antigo = await receber("limpeza", 1);
    await a.db.query("UPDATE chamados SET recebido_em = now() - interval '3 days' WHERE id = $1", [
      antigo,
    ]);
    await receber("limpeza", 2);
    const d = (await req(limpeza, "GET", `/chamados/${antigo}`)).json();
    expect(d.mesmaSala).toMatchObject({ hojeTotal: 1, hojeMesmoPedido: 1 });
    expect(d.mesmaSala.ultimos).toHaveLength(1);
  });

  it("filtros novos: busca, prioridade, pedido, quem assumiu e paginacao", async () => {
    const um = await receber("limpeza", 1);
    await receber("emergencia", 2);
    await req(limpeza, "POST", `/chamados/${um}/a-caminho`);
    const ids = async (q: string) =>
      ((await req(gestor, "GET", `/chamados?${q}`)).json() as { id: string }[]).length;
    expect(await ids("prioridade=alta")).toBe(1);
    expect(await ids("pedido=limpeza")).toBe(1);
    expect(await ids(`assumidoPor=${limpeza.id}`)).toBe(1);
    expect(await ids("q=Pedido%20emerg")).toBe(1);
    expect(await ids("q=100%25")).toBe(0); // o % e literal, nao curinga
    expect(await ids(`ids=${um}`)).toBe(1);
    expect(await ids(`antes=${new Date(Date.now() - 3600_000).toISOString()}`)).toBe(0);
    // a busca respeita o escopo
    expect(((await req(ti, "GET", "/chamados?q=limpeza")).json() as unknown[]).length).toBe(0);
  });

  it("exportar: CSV no escopo, com periodo obrigatorio de ate 366 dias", async () => {
    const id = await receber("limpeza", 1);
    const de = new Date(Date.now() - 86_400_000).toISOString();
    const ate = new Date(Date.now() + 60_000).toISOString();
    const r = await req(gestor, "GET", `/chamados/exportar?de=${de}&ate=${ate}`);
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toContain("text/csv");
    expect(r.body).toContain(id);
    expect((await req(gestor, "GET", "/chamados/exportar")).statusCode).toBe(400);
    const longe = new Date(Date.now() - 400 * 86_400_000).toISOString();
    expect((await req(gestor, "GET", `/chamados/exportar?de=${longe}&ate=${ate}`)).statusCode).toBe(
      400,
    );
    expect((await req(limpeza, "GET", `/chamados/exportar?de=${de}&ate=${ate}`)).statusCode).toBe(
      403,
    );
  });

  it("exportar passa de 500 linhas: o CSV nao corta na pagina da lista", async () => {
    const id = await receber("limpeza", 1);
    // 510 copias do mesmo chamado, direto no banco (receber um por um seria lento)
    await a.db.query(
      `INSERT INTO chamados
       SELECT (jsonb_populate_record(NULL::chamados, to_jsonb(c) || jsonb_build_object(
                 'id', gen_random_uuid(), 'origem_id', c.origem_id || '-' || g))).*
         FROM chamados c, generate_series(1, 510) g WHERE c.id = $1`,
      [id],
    );
    await a.db.query(
      `INSERT INTO chamado_areas (chamado_id, area_id)
       SELECT c.id, ca.area_id FROM chamados c, chamado_areas ca
        WHERE ca.chamado_id = $1 AND c.id <> $1`,
      [id],
    );
    const de = new Date(Date.now() - 86_400_000).toISOString();
    const ate = new Date(Date.now() + 60_000).toISOString();
    const r = await req(gestor, "GET", `/chamados/exportar?de=${de}&ate=${ate}`);
    expect(r.statusCode).toBe(200);
    expect(r.body.trim().split("\n")).toHaveLength(1 + 511);
  });

  it("filtros salvos sao de cada pessoa", async () => {
    const r = await req(gestor, "POST", "/filtros", {
      tela: "historico",
      nome: "Emergências",
      filtros: { prioridade: "alta" },
    });
    expect(r.statusCode).toBe(201);
    expect(
      (
        await req(gestor, "POST", "/filtros", {
          tela: "historico",
          nome: "Emergências",
          filtros: {},
        })
      ).json().codigo,
    ).toBe("nome_em_uso");
    expect((await req(gestor, "GET", "/filtros?tela=historico")).json()).toHaveLength(1);
    expect((await req(limpeza, "GET", "/filtros?tela=historico")).json()).toEqual([]);
    expect((await req(limpeza, "DELETE", `/filtros/${r.json().id}`)).statusCode).toBe(404);
    expect((await req(gestor, "DELETE", `/filtros/${r.json().id}`)).statusCode).toBe(204);
  });
});
