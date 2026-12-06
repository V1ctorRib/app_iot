import { describe, expect, it } from "vitest";
import { ordemDoAndar } from "../src/telas/operacao/Salas";
import { duracao, nomeSala, pct } from "../src/util/formato";

describe("formato", () => {
  it("durações curtas e longas", () => {
    expect(duracao(42)).toBe("42 s");
    expect(duracao(240)).toBe("4 min");
    expect(duracao(3600 + 20 * 60)).toBe("1 h 20");
    expect(duracao(2 * 3600)).toBe("2 h");
    expect(duracao(3 * 86400)).toBe("3 dias");
    expect(duracao(null)).toBe("—");
  });

  it("porcentagem da API (0 a 100) e nome da sala", () => {
    expect(pct(73.4)).toBe("73%");
    expect(pct(null)).toBe("—");
    expect(nomeSala({ nome: "Sala 03", andar: "Térreo", bloco: "A" })).toBe(
      "Sala 03 · Térreo · Bloco A",
    );
  });

  it("andares: térreo primeiro, depois pelo número", () => {
    const andares = ["2º andar", "Sem andar cadastrado", "Térreo", "10º andar", "1º andar"];
    expect(andares.sort((a, b) => ordemDoAndar(a) - ordemDoAndar(b))).toEqual([
      "Térreo",
      "1º andar",
      "2º andar",
      "10º andar",
      "Sem andar cadastrado",
    ]);
  });
});

describe("período da análise", () => {
  it("7 dias vai do começo do primeiro dia ao fim de hoje", async () => {
    const { periodoDe, consultaDoPeriodo } = await import("../src/telas/analise/comum");
    const p = periodoDe("7");
    const c = consultaDoPeriodo(p, "a1");
    expect(c.ate.getTime() - c.de.getTime()).toBe(7 * 86_400_000);
    expect(c.de.getHours()).toBe(0);
    expect(c.areaIds).toEqual(["a1"]);
    expect(consultaDoPeriodo(periodoDe("hoje")).areaIds).toBeUndefined();
  });

  it("a variação diz se melhorou, com a direção certa para cada indicador", async () => {
    const { variacao } = await import("../src/telas/analise/comum");
    const min = (v: number) => `${v} min`;
    expect(variacao({ valor: 4, anterior: 5, delta: -1 }, min, true)).toEqual({
      texto: "−1 min vs período anterior",
      cor: "verde",
    });
    expect(variacao({ valor: 80, anterior: 85, delta: -5 }, min).cor).toBe("laranja");
    expect(variacao({ valor: 1, anterior: null, delta: null }, min).texto).toMatch(/Sem período/);
  });
});
