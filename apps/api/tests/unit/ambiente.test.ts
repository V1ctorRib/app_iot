import { describe, expect, it } from "vitest";
import { garantirBancoDeTeste } from "../ambiente.js";

describe("trava do banco de teste", () => {
  it("aceita um banco terminado em _teste", () => {
    expect(() =>
      garantirBancoDeTeste("postgres://u:s@localhost:5433/botoeira_teste"),
    ).not.toThrow();
    expect(() =>
      garantirBancoDeTeste("postgres://u:s@db/outro_teste?sslmode=disable"),
    ).not.toThrow();
  });

  it.each([
    "postgres://u:s@localhost:5432/botoeira",
    "postgres://u:s@localhost:5432/botoeira_teste_dev",
    "postgres://u:s@localhost:5432/",
    "postgres://u:s@localhost:5432/teste",
    "isto-nao-e-url",
  ])("recusa %s", (url) => {
    expect(() => garantirBancoDeTeste(url)).toThrow();
  });
});
