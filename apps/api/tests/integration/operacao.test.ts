// T22 (parte: operacao e filtro de areas) e T23 (painel de parede). A operacao respeita o escopo:
// o lider so ve a propria area, e pedir outra area responde 404 com registro em auditoria_acessos.
// O painel nunca recebe nome de pessoa e so enxerga o /painel.
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import {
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
let gestor: UsuarioTeste;
let lider: UsuarioTeste;
let agente: UsuarioTeste;
let painel: UsuarioTeste;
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
  lider = await criarUsuario(a, "Lia Limpeza", "lider", ["limpeza"]);
  agente = await criarUsuario(a, "Rui Limpeza", "agente", ["limpeza"]);
  painel = await criarUsuario(a, "Painel Central", "painel");
});

const get = (u: UsuarioTeste, url: string) =>
  a.app.http.inject({ method: "GET", url, headers: auth(u) });
const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;
const negados = async (u: UsuarioTeste) =>
  (
    await a.db.query<{ recurso: string; recurso_id: string }>(
      "SELECT recurso, recurso_id FROM auditoria_acessos WHERE usuario_id = $1",
      [u.id],
    )
  ).rows;

describe("T22 isolamento na operacao", () => {
  beforeEach(async () => {
    await a.app.chamados.receberChamado(chamado("limpeza", { id: "sala-03-1-1" }));
    await a.app.chamados.receberChamado(chamado("apoio", { id: "sala-03-1-2" }));
  });

  it("o lider ve so a propria area no Agora; o gestor ve tudo", async () => {
    const doLider = (await get(lider, "/operacao/agora")).json();
    expect(doLider.aguardando.map((c: { pedido: string }) => c.pedido)).toEqual(["limpeza"]);
    expect(doLider.contadores.aguardando).toBe(1);
    expect(doLider.equipe.map((e: { area: { codigo: string } }) => e.area.codigo)).toEqual([
      "limpeza",
    ]);
    const doGestor = (await get(gestor, "/operacao/agora")).json();
    expect(doGestor.contadores.aguardando).toBe(2);
  });

  it("pedir outra area na operacao ou na lista de chamados responde 404 e fica auditado", async () => {
    const seg = await idArea("seguranca");
    expect((await get(lider, `/operacao/agora?areaIds=${seg}`)).statusCode).toBe(404);
    expect((await get(lider, `/operacao/salas?areaIds=${seg}`)).statusCode).toBe(404);
    expect((await get(agente, `/chamados?areaIds=${seg}`)).statusCode).toBe(404);
    expect(await negados(lider)).toEqual([
      { recurso: "operacao", recurso_id: seg },
      { recurso: "operacao", recurso_id: seg },
    ]);
    expect(await negados(agente)).toEqual([{ recurso: "chamado", recurso_id: seg }]);
  });

  it("filtrar pela propria area funciona; o gestor filtra qualquer area", async () => {
    const limpeza = await idArea("limpeza");
    const seg = await idArea("seguranca");
    const r = await get(agente, `/chamados?areaIds=${limpeza}`);
    expect(r.json().map((c: { pedido: string }) => c.pedido)).toEqual(["limpeza"]);
    const g = (await get(gestor, `/operacao/agora?areaIds=${seg}`)).json();
    expect(g.aguardando.map((c: { pedido: string }) => c.pedido)).toEqual(["apoio"]);
  });

  it("a grade de salas mostra so o chamado que a pessoa ve", async () => {
    const [sala] = (await get(lider, "/operacao/salas"))
      .json()
      .filter((s: { sala: { codigo: string } }) => s.sala.codigo === "sala-03");
    expect(sala).toMatchObject({
      situacao: "aguardando",
      abertos: 1,
      chamado: { pedido: "limpeza" },
    });
    const detalhe = (await get(lider, `/operacao/salas/${sala.sala.id}`)).json();
    expect(detalhe.abertos.map((c: { pedido: string }) => c.pedido)).toEqual(["limpeza"]);
    expect(detalhe.recorrentes).toEqual([{ pedido: "limpeza", total: 1 }]);
  });

  it("o detalhe da sala conta so os reenvios das areas da pessoa", async () => {
    await a.db.query("UPDATE chamados SET tentativas = 3");
    const salaId = (
      await a.db.query<{ id: string }>("SELECT id FROM salas WHERE codigo = 'sala-03'")
    ).rows[0]!.id;
    expect((await get(lider, `/operacao/salas/${salaId}`)).json().semana.reenvios).toBe(1);
    expect((await get(gestor, `/operacao/salas/${salaId}`)).json().semana.reenvios).toBe(2);
  });

  it("o relatorio de tempos mostra ao lider so a propria area; ao gestor, todas", async () => {
    const areasDe = (u: UsuarioTeste) =>
      get(u, "/relatorios/tempos").then((r) => (r.json() as { area: string }[]).map((l) => l.area));
    expect(await areasDe(lider)).toEqual(["Limpeza"]);
    expect((await areasDe(gestor)).length).toBeGreaterThan(1);
    const csv = (await get(lider, "/relatorios/tempos?formato=csv")).body;
    expect(csv.trim().split("\n")).toHaveLength(2);
  });

  it("concluidos hoje e ontem contam tambem os chamados recebidos ha dias", async () => {
    const antes = a.relogio.agora();
    // meio-dia em Sao Paulo: "um minuto atras" e sempre hoje, sem depender da hora do teste
    const agora = a.relogio.definir("2026-03-10T15:00:00Z");
    onTestFinished(() => void a.relogio.definir(antes));
    const dia = 86_400_000;
    await a.db.query(
      `UPDATE chamados SET status = 'atendido', recebido_em = $1, concluido_em = $2
        WHERE pedido = 'limpeza'`,
      [new Date(agora.getTime() - 4 * dia), new Date(agora.getTime() - 60_000)],
    );
    expect((await get(lider, "/operacao/agora")).json().contadores.concluidosHoje).toBe(1);
    await a.db.query(`UPDATE chamados SET concluido_em = $1 WHERE pedido = 'limpeza'`, [
      new Date(agora.getTime() - dia - 60_000),
    ]);
    expect((await get(lider, "/operacao/agora")).json().contadores.concluidosOntem).toBe(1);
  });

  it("o agente nao acessa a operacao (403)", async () => {
    expect((await get(agente, "/operacao/agora")).statusCode).toBe(403);
  });
});

describe("T23 painel de parede", () => {
  it("o estado do painel nunca leva nomes, nem depois que alguem assume", async () => {
    await a.app.chamados.receberChamado(chamado("limpeza", { id: "sala-03-1-1" }));
    const [c] = (await get(agente, "/chamados")).json();
    await a.app.http.inject({
      method: "POST",
      url: `/chamados/${c.id}/a-caminho`,
      headers: auth(agente),
    });
    const r = await get(painel, "/painel/estado");
    expect(r.statusCode).toBe(200);
    const corpo = r.json();
    expect(corpo.aCaminho).toHaveLength(1);
    expect(corpo.aCaminho[0]).toMatchObject({ pedido: "limpeza", areas: ["Limpeza"] });
    expect(JSON.stringify(corpo)).not.toContain("Rui");
    expect(JSON.stringify(corpo)).not.toContain("assumidoPor");
    expect(corpo.botoeiras.total).toBeGreaterThanOrEqual(1);
  });

  it("fora do /painel o painel recebe 403", async () => {
    for (const url of ["/chamados", "/operacao/agora", "/avisos", "/operacao/salas"])
      expect((await get(painel, url)).statusCode, url).toBe(403);
  });

  it("no tempo real o painel recebe so painel.atualizado, sem dados de chamado", async () => {
    const ws = ouvirTempoReal(a, painel.id, "painel");
    await a.app.chamados.receberChamado(chamado("limpeza"));
    ws.sair();
    expect(ws.tipos()).toEqual(["painel.atualizado"]);
    expect(Object.keys(ws.msgs[0]!.dados)).toEqual(["em"]);
  });
});
