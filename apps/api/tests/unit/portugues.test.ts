import { describe, expect, it } from "vitest";
import {
  duracao,
  faixaHoras,
  fator,
  lista,
  listaDias,
  mediana,
  plural,
  proporcao,
  vezes,
} from "../../src/modulos/achados/portugues.js";

describe("portugues dos achados", () => {
  it("plural e vezes", () => {
    expect(plural(1, "pessoa")).toBe("1 pessoa");
    expect(plural(2, "pessoa")).toBe("2 pessoas");
    expect(plural(1.5, "pessoa")).toBe("1,5 pessoas");
    expect(vezes(1)).toBe("1 vez");
    expect(vezes(9)).toBe("9 vezes");
  });

  it("listas e dias da semana", () => {
    expect(lista(["a"])).toBe("a");
    expect(lista(["a", "b", "c"])).toBe("a, b e c");
    expect(listaDias([4, 2])).toBe("terças e quintas");
    expect(listaDias([1, 2, 3, 4, 5])).toBe("dias úteis");
    expect(listaDias([6, 7])).toBe("fins de semana");
    expect(listaDias([1, 3, 6])).toBe("segundas, quartas e sábados");
  });

  it("faixas de hora e duracao", () => {
    expect(faixaHoras(14, 16)).toBe("das 14h às 16h");
    expect(faixaHoras(0, 2)).toBe("da 0h às 2h");
    expect(faixaHoras(22, 24)).toBe("das 22h à meia-noite");
    expect(duracao(45)).toBe("45 s");
    expect(duracao(1080)).toBe("18 min");
    expect(duracao(5400)).toBe("1 h 30");
    expect(duracao(7200)).toBe("2 h");
  });

  it("fator da meta e proporcao", () => {
    expect(fator(1.8)).toBe("quase 2×");
    expect(fator(2.1)).toBe("2×");
    expect(fator(1.5)).toBe("1,5×");
    expect(fator(3.4)).toBe("3,5×");
    expect(proporcao(25)).toBe("1 em cada 4");
    expect(proporcao(40)).toBe("4 em cada 10");
    expect(proporcao(50)).toBe("1 em cada 2");
  });

  it("mediana", () => {
    expect(mediana([])).toBeNull();
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 2, 3])).toBe(2.5);
  });
});
