// T43 tutorial guiado (ADR-0010): o servidor lembra, por pessoa, quem já viu ou pulou cada
// tutorial e em qual versão. Quem viu no APK não vê de novo no navegador, e vice-versa.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  auth,
  criarAmbiente,
  criarUsuario,
  limpar,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let ana: UsuarioTeste;
let bia: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  ana = await criarUsuario(a, "Ana Limpeza", "agente", ["limpeza"]);
  bia = await criarUsuario(a, "Bia Gestora", "gestor");
});

const eu = async (u: UsuarioTeste) =>
  (await a.app.http.inject({ method: "GET", url: "/auth/eu", headers: auth(u) })).json() as {
    tutoriais: { id: string; versao: number; pulado: boolean; vistoEm: string }[];
  };
const marcar = (u: UsuarioTeste, id: string, versao: number, pulado: boolean) =>
  a.app.http.inject({
    method: "POST",
    url: `/eu/tutoriais/${id}`,
    headers: auth(u),
    payload: { versao, pulado },
  });

describe("T43 tutorial guiado", () => {
  it("quem acabou de entrar ainda não viu nenhum tutorial", async () => {
    expect((await eu(ana)).tutoriais).toEqual([]);
  });

  it("concluir ou pular fica registrado para a pessoa, com a versão", async () => {
    const r = await marcar(ana, "app", 1, true);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ id: "app", versao: 1, pulado: true });

    expect((await eu(ana)).tutoriais).toMatchObject([{ id: "app", versao: 1, pulado: true }]);
    // é da pessoa, não do aparelho e não dos outros
    expect((await eu(bia)).tutoriais).toEqual([]);
  });

  it("rever e concluir uma versão nova atualiza o mesmo registro", async () => {
    await marcar(ana, "app", 1, true);
    await marcar(ana, "app", 2, false);
    await marcar(ana, "console", 1, false);
    expect((await eu(ana)).tutoriais).toMatchObject([
      { id: "app", versao: 2, pulado: false },
      { id: "console", versao: 1, pulado: false },
    ]);
  });

  it("só aceita os tutoriais que existem e uma versão válida", async () => {
    expect((await marcar(ana, "outro", 1, false)).statusCode).toBe(400);
    expect((await marcar(ana, "app", 0, false)).statusCode).toBe(400);
  });

  it("sem sessão, não marca nada", async () => {
    const r = await a.app.http.inject({
      method: "POST",
      url: "/eu/tutoriais/app",
      payload: { versao: 1, pulado: false },
    });
    expect(r.statusCode).toBe(401);
  });
});
