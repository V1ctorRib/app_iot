// T39: agendador. Grava cada execucao; um erro nunca derruba o processo e vira evento do sistema;
// a trava do Postgres impede duas instancias de rodar a mesma tarefa; a tarefa diaria roda uma vez.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarAmbiente, limpar, type Ambiente } from "../ambiente.js";

let a: Ambiente;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
});

describe("T39 agendador", () => {
  it("grava a execucao com o resultado", async () => {
    a.app.agendador.registrar({ nome: "teste.ok", executar: async () => ({ feitos: 3 }) });
    const r = await a.app.agendador.executar("teste.ok");
    expect(r).toEqual({ executou: true, ok: true, resultado: { feitos: 3 } });
    const { rows } = await a.db.query(
      "SELECT ok, resultado, erro FROM agendador_execucoes WHERE tarefa = 'teste.ok'",
    );
    expect(rows[0]).toEqual({ ok: true, resultado: { feitos: 3 }, erro: null });
  });

  it("a falha nao e lancada: vai para a execucao e para os eventos do sistema", async () => {
    a.app.agendador.registrar({
      nome: "teste.falha",
      executar: async () => {
        throw new Error("banco fora");
      },
    });
    const r = await a.app.agendador.executar("teste.falha");
    expect(r).toEqual({ executou: true, ok: false, erro: "banco fora" });
    const ev = await a.db.query("SELECT tipo, dados FROM eventos_sistema");
    expect(ev.rows).toEqual([
      { tipo: "tarefa_falhou", dados: { tarefa: "teste.falha", erro: "banco fora" } },
    ]);
  });

  it("com a trava tomada por outra instancia, nao executa", async () => {
    let execucoes = 0;
    a.app.agendador.registrar({ nome: "teste.trava", executar: async () => ++execucoes });
    const outra = await a.db.connect();
    try {
      await outra.query("SELECT pg_advisory_lock(hashtextextended('agendador:teste.trava', 0))");
      expect(await a.app.agendador.executar("teste.trava")).toEqual({ executou: false });
      await outra.query("SELECT pg_advisory_unlock(hashtextextended('agendador:teste.trava', 0))");
    } finally {
      outra.release();
    }
    expect((await a.app.agendador.executar("teste.trava")).executou).toBe(true);
    expect(execucoes).toBe(1);
  });

  it("nao roda a mesma tarefa duas vezes ao mesmo tempo no processo", async () => {
    let liberar!: () => void;
    const presa = new Promise<void>((r) => (liberar = r));
    a.app.agendador.registrar({ nome: "teste.lenta", executar: () => presa });
    const primeira = a.app.agendador.executar("teste.lenta");
    await new Promise((r) => setTimeout(r, 30));
    expect(await a.app.agendador.executar("teste.lenta")).toEqual({ executou: false });
    liberar();
    expect((await primeira).executou).toBe(true);
  });

  it("a tarefa diaria vence uma vez por dia, depois da hora, no fuso da operacao", async () => {
    const t = { nome: "teste.diaria", diariaAs: 3, executar: async () => null };
    a.app.agendador.registrar(t);
    // 02:30 em Sao Paulo (05:30 UTC): ainda nao
    expect(await a.app.agendador.venceuDiaria(t, new Date("2026-03-10T05:30:00Z"))).toBe(false);
    // 03:10 em Sao Paulo
    const as3 = new Date("2026-03-10T06:10:00Z");
    expect(await a.app.agendador.venceuDiaria(t, as3)).toBe(true);
    await a.app.agendador.executar(t.nome, as3);
    expect(await a.app.agendador.venceuDiaria(t, new Date("2026-03-10T20:00:00Z"))).toBe(false);
    expect(await a.app.agendador.venceuDiaria(t, new Date("2026-03-11T06:10:00Z"))).toBe(true);
  });

  it("o monitor das botoeiras usa os minutos das Configuracoes e o relogio", async () => {
    await a.app.botoeiras.atualizarStatus("sala-03", "offline");
    await a.db.query("UPDATE botoeiras SET ultimo_sinal_em = $1", [a.relogio.agora()]);
    expect(
      (await a.app.agendador.executar("monitor.botoeiras", a.relogio.avancar(4))).resultado,
    ).toEqual({
      offline: 0,
      semChamado: 0,
      salasNovas: 0,
    });
    expect(
      (await a.app.agendador.executar("monitor.botoeiras", a.relogio.avancar(2))).resultado,
    ).toEqual({
      offline: 1,
      semChamado: 0,
      salasNovas: 0,
    });
  });
});
