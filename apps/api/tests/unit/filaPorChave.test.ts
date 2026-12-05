import { describe, expect, it } from "vitest";
import { FilaPorChave } from "../../src/compartilhado/filaPorChave.js";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("FilaPorChave", () => {
  it("a mesma chave roda em ordem, mesmo quando a primeira tarefa demora mais", async () => {
    const fila = new FilaPorChave();
    const ordem: string[] = [];
    await Promise.all([
      fila.executar("sala-03", async () => {
        await esperar(30);
        ordem.push("cancelamento");
      }),
      fila.executar("sala-03", async () => {
        ordem.push("ocioso");
      }),
    ]);
    expect(ordem).toEqual(["cancelamento", "ocioso"]);
  });

  it("chaves diferentes nao esperam umas pelas outras", async () => {
    const fila = new FilaPorChave();
    const ordem: string[] = [];
    await Promise.all([
      fila.executar("sala-01", async () => {
        await esperar(30);
        ordem.push("sala-01");
      }),
      fila.executar("sala-02", async () => {
        ordem.push("sala-02");
      }),
    ]);
    expect(ordem).toEqual(["sala-02", "sala-01"]);
  });

  it("um erro nao trava a fila e a fila vazia e apagada", async () => {
    const fila = new FilaPorChave();
    await expect(
      fila.executar("s", async () => {
        throw new Error("x");
      }),
    ).rejects.toThrow("x");
    expect(await fila.executar("s", async () => "ok")).toBe("ok");
    await esperar(0);
    expect(fila.chavesAtivas).toBe(0);
  });
});
