import { describe, expect, it } from "vitest";
import { JanelaPorChave } from "../../src/compartilhado/janelaPorChave.js";

describe("JanelaPorChave", () => {
  const criar = () => {
    let agora = 1_000;
    const j = new JanelaPorChave(3, 60_000, () => agora);
    return {
      j,
      avancar: (ms: number) => {
        agora += ms;
      },
    };
  };

  it("conta por chave e estoura no limite", () => {
    const { j } = criar();
    expect(j.registrar("a")).toBe(1);
    j.registrar("a");
    expect(j.estourou("a")).toBe(false);
    j.registrar("a");
    expect(j.estourou("a")).toBe(true);
    expect(j.contagem("b")).toBe(0);
    j.encerrar();
  });

  it("zera quando a janela vence", () => {
    const { j, avancar } = criar();
    j.registrar("a");
    j.registrar("a");
    j.registrar("a");
    avancar(60_000);
    expect(j.estourou("a")).toBe(false);
    expect(j.registrar("a")).toBe(1);
    j.encerrar();
  });

  it("apaga as chaves vencidas (a memoria nao cresce sem limite)", () => {
    const { j, avancar } = criar();
    for (let i = 0; i < 100; i++) j.registrar(`ip-${i}`);
    avancar(30_000);
    j.registrar("recente");
    avancar(30_000);
    j.limparVencidas();
    expect(j.tamanho).toBe(1);
    j.encerrar();
  });
});
