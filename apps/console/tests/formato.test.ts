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
