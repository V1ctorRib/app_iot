import { describe, expect, it } from "vitest";
import { espacamento, estiloTexto, FAMILIAS, pesoMaisProximo } from "./texto";

describe("texto da Base Nuvem no celular", () => {
  it("converte o espaçamento em em para pixels", () => {
    expect(espacamento("-0.02em", 36)).toBe(-0.72);
    expect(espacamento("normal", 14)).toBe(0);
  });

  it("usa o arquivo do peso mais próximo, porque cada peso é uma família", () => {
    expect(pesoMaisProximo(500)).toBe(500);
    expect(pesoMaisProximo(650)).toBe(600);
    expect(estiloTexto("headline")).toMatchObject({
      fontFamily: FAMILIAS[500],
      fontSize: 36,
      lineHeight: 42,
    });
    expect(estiloTexto("body", { peso: 700 }).fontFamily).toBe(FAMILIAS[700]);
  });

  it("números alinham em colunas e o código usa a mono", () => {
    expect(estiloTexto("numberLg").fontVariant).toEqual(["tabular-nums"]);
    expect(estiloTexto("code").fontFamily).toBe(FAMILIAS.mono);
    expect(estiloTexto("body").fontVariant).toBeUndefined();
  });
});
