import { describe, expect, it } from "vitest";
import {
  casosDeCapacidade,
  redigirCapacidade,
  type DadosCapacidade,
  type LinhaCapacidade,
} from "../../src/modulos/achados/regras/capacidade.js";

const LIMITES = { minChamados: 10, fatorMeta: 1.5, chamadosPorPessoa: 2, semanas: 4 };
let seq = 0;
/** 10 chamados num dia da semana e hora, em 2 datas, com 1 pessoa em servico. */
const faixa = (dia: number, hora: number, esperaSeg = 1080, pessoas = 1): LinhaCapacidade[] =>
  Array.from({ length: 10 }, (_, i) => ({
    id: `c${++seq}`,
    areaId: "MAN",
    codigo: "manutencao",
    area: "Manutenção",
    dia,
    hora,
    data: `2026-11-${10 + (i % 2)}`,
    esperaSeg,
    pessoas,
  }));
const metas = new Map([["MAN", 600]]);

describe("regra de capacidade (pura)", () => {
  it("junta faixas vizinhas e os dias com a mesma faixa numa frase so", () => {
    const casos = casosDeCapacidade(
      [...faixa(2, 14), ...faixa(2, 16), ...faixa(4, 14), ...faixa(4, 17)],
      metas,
      LIMITES,
    );
    expect(casos).toHaveLength(1);
    expect(casos[0]!.chave).toBe("capacidade:manutencao:2-4:14-18");
    const texto = redigirCapacidade(casos[0]!.dados as unknown as DadosCapacidade).texto;
    expect(texto).toBe(
      "Manutenção, terças e quintas das 14h às 18h: espera mediana de 18 min, quase 2× a meta, com 1 pessoa em serviço.",
    );
  });

  it("nao dispara com espera dentro de 1,5x a meta, nem com gente suficiente", () => {
    expect(casosDeCapacidade(faixa(2, 14, 900), metas, LIMITES)).toEqual([]);
    // 10 chamados em 2 dias = 5 por faixa; com 3 pessoas, menos de 2 por pessoa
    expect(casosDeCapacidade(faixa(2, 14, 1080, 3), metas, LIMITES)).toEqual([]);
  });

  it("sem ninguem em servico, a frase diz isso", () => {
    const [caso] = casosDeCapacidade(faixa(1, 8, 1800, 0), metas, LIMITES);
    expect(redigirCapacidade(caso!.dados as unknown as DadosCapacidade).texto).toBe(
      "Manutenção, segundas das 8h às 10h: espera mediana de 30 min, 3× a meta, sem ninguém em serviço.",
    );
  });
});
