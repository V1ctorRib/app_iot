import { describe, expect, it } from "vitest";
import { resolverRota, type Rota } from "../../src/modulos/areas/roteamento.js";

const r = (
  padrao: string,
  areaId: string,
  prioridadeMinima: Rota["prioridadeMinima"] = null,
): Rota => ({
  padrao,
  areaId,
  prioridadeMinima,
});
const gerais = [r("ti", "TI"), r("manut_*", "MAN"), r("emergencia", "SEG"), r("emergencia", "GES")];

describe("resolverRota (rotas por sala)", () => {
  it("sem excecao vale a tabela geral, com o padrao que decidiu", () => {
    expect(resolverRota("manut_luz", "normal", gerais, [])).toEqual({
      areaIds: ["MAN"],
      origem: "geral",
      regra: "manut_*",
    });
  });

  it("a excecao da sala vence a geral, inclusive o prefixo da sala sobre o exato geral", () => {
    expect(resolverRota("ti", "normal", gerais, [r("t*", "LAB")])).toEqual({
      areaIds: ["LAB"],
      origem: "sala",
      regra: "t*",
    });
  });

  it("excecao que nao casa (ou so vale para alta) deixa a geral decidir", () => {
    const daSala = [r("limpeza", "LAB"), r("ti", "LAB", "alta")];
    expect(resolverRota("ti", "normal", gerais, daSala).origem).toBe("geral");
    expect(resolverRota("ti", "alta", gerais, daSala).origem).toBe("sala");
  });

  it("nada casa: triagem, sem regra", () => {
    expect(resolverRota("xyz", "normal", gerais, [])).toEqual({
      areaIds: [],
      origem: "triagem",
      regra: null,
    });
  });

  it("um padrao com varias areas devolve todas", () => {
    expect(resolverRota("emergencia", "alta", gerais, []).areaIds).toEqual(["SEG", "GES"]);
  });
});
