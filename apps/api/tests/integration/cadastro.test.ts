// Autocadastro + questionario do primeiro acesso (nome e area de trabalho).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarApp, type App } from "../../src/app/criarApp.js";
import {
  aguardarPush,
  chamado,
  criarAmbiente,
  criarUsuario,
  limpar,
  type Ambiente,
} from "../ambiente.js";

let a: Ambiente;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
});

const cadastrar = (app: App, email: string, senha = "SenhaForte@123", nome = "Maria Souza") =>
  app.http.inject({ method: "POST", url: "/auth/cadastro", payload: { nome, email, senha } });

async function idArea(codigo: string) {
  return (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo]))
    .rows[0]!.id;
}

describe("autocadastro e primeiro acesso", () => {
  it("cadastro cria agente SEM area, que nao ve nenhum chamado ate responder o questionario", async () => {
    await a.app.chamados.receberChamado(chamado("limpeza"));
    const r = await cadastrar(a.app, "maria@hub.local");
    expect(r.statusCode).toBe(201);
    const { tokenAcesso, usuario } = r.json();
    expect(usuario.perfil).toBe("agente");
    expect(usuario.areas).toEqual([]);
    const lista = await a.app.http.inject({
      method: "GET",
      url: "/chamados",
      headers: { authorization: `Bearer ${tokenAcesso}` },
    });
    expect(lista.json()).toEqual([]);
  });

  it("questionario define nome e area: passa a ver so os chamados dessa area e a gestao e avisada", async () => {
    const gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
    const { tokenAcesso } = (await cadastrar(a.app, "joao@hub.local")).json();
    const cab = { authorization: `Bearer ${tokenAcesso}` };

    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/eu/primeiro-acesso",
      headers: cab,
      payload: { nome: "João da Limpeza", areaId: await idArea("limpeza") },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().nome).toBe("João da Limpeza");
    expect(r.json().areas.map((x: { codigo: string }) => x.codigo)).toEqual(["limpeza"]);
    await aguardarPush();
    expect(
      a.push.enviados.some(
        (e) => e.msg.titulo === "Novo usuário cadastrado" && e.tokens.includes(gestor.tokenPush),
      ),
    ).toBe(true);

    await a.app.chamados.receberChamado(chamado("limpeza"));
    await a.app.chamados.receberChamado(chamado("ti", { id: "sala-03-9-9" }));
    const lista = (
      await a.app.http.inject({ method: "GET", url: "/chamados", headers: cab })
    ).json();
    expect(lista.map((c: { pedido: string }) => c.pedido)).toEqual(["limpeza"]);
  });

  it("depois de escolhida, a pessoa nao consegue trocar a propria area (so o administrador)", async () => {
    const { tokenAcesso } = (await cadastrar(a.app, "ana@hub.local")).json();
    const cab = { authorization: `Bearer ${tokenAcesso}` };
    await a.app.http.inject({
      method: "POST",
      url: "/auth/eu/primeiro-acesso",
      headers: cab,
      payload: { nome: "Ana", areaId: await idArea("ti") },
    });
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/eu/primeiro-acesso",
      headers: cab,
      payload: { nome: "Ana", areaId: await idArea("seguranca") },
    });
    expect(r.statusCode).toBe(409);
  });

  it("nao permite escolher a Triagem nem e-mail repetido", async () => {
    const { tokenAcesso } = (await cadastrar(a.app, "bia@hub.local")).json();
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/eu/primeiro-acesso",
      headers: { authorization: `Bearer ${tokenAcesso}` },
      payload: { nome: "Bia", areaId: await idArea("triagem") },
    });
    expect(r.statusCode).toBe(400);
    expect((await cadastrar(a.app, "bia@hub.local")).statusCode).toBe(409);
  });

  it("rejeita senha fraca", async () => {
    expect((await cadastrar(a.app, "x@hub.local", "123")).statusCode).toBe(400);
  });

  it("restricao opcional por dominio de e-mail e cadastro desligado", async () => {
    const comDominio = await criarApp({
      config: {
        JWT_SEGREDO: "segredo-de-teste-com-pelo-menos-32-caracteres!",
        ACESSO_MINUTOS: 15,
        RENOVACAO_DIAS: 30,
        CORS_ORIGENS: "*",
        CADASTRO_DOMINIOS: "hubgoias.com.br",
      },
      db: a.db,
      enviadorPush: a.push,
      publicador: () => a.mqtt,
      logger: false,
    });
    expect((await cadastrar(comDominio, "alguem@gmail.com")).statusCode).toBe(400);
    expect((await cadastrar(comDominio, "alguem@hubgoias.com.br")).statusCode).toBe(201);
    await comDominio.http.close();

    const fechado = await criarApp({
      config: {
        JWT_SEGREDO: "segredo-de-teste-com-pelo-menos-32-caracteres!",
        ACESSO_MINUTOS: 15,
        RENOVACAO_DIAS: 30,
        CORS_ORIGENS: "*",
        CADASTRO_ABERTO: false,
      },
      db: a.db,
      enviadorPush: a.push,
      publicador: () => a.mqtt,
      logger: false,
    });
    expect((await cadastrar(fechado, "outro@hub.local")).statusCode).toBe(403);
    await fechado.http.close();
  });
});
