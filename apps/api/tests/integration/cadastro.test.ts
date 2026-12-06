// Autocadastro + questionario do primeiro acesso (nome e area de trabalho).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarApp, type App } from "../../src/app/criarApp.js";
import {
  aguardarPush,
  auth,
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

const comToken = (t: string) => ({ authorization: `Bearer ${t}` });

/** Cadastra, responde o primeiro acesso e devolve o token e o id. */
async function cadastrarNaArea(email: string, nome: string, area: string) {
  const r = (await cadastrar(a.app, email, "SenhaForte@123", nome)).json();
  await a.app.http.inject({
    method: "POST",
    url: "/auth/eu/primeiro-acesso",
    headers: comToken(r.tokenAcesso),
    payload: { nome, areaId: await idArea(area) },
  });
  return { token: r.tokenAcesso as string, id: r.usuario.id as string };
}

describe("autocadastro e primeiro acesso", () => {
  it("cadastro cria agente SEM area e pendente, que nao ve nenhum chamado", async () => {
    await a.app.chamados.receberChamado(chamado("limpeza"));
    const r = await cadastrar(a.app, "maria@hub.local");
    expect(r.statusCode).toBe(201);
    const { tokenAcesso, usuario, permissoes } = r.json();
    expect(usuario.perfil).toBe("agente");
    expect(usuario.areas).toEqual([]);
    expect(permissoes).toEqual([]);
    const lista = await a.app.http.inject({
      method: "GET",
      url: "/chamados",
      headers: comToken(tokenAcesso),
    });
    expect(lista.statusCode).toBe(403);
    const eu = (
      await a.app.http.inject({ method: "GET", url: "/auth/eu", headers: comToken(tokenAcesso) })
    ).json();
    expect(eu.aprovacao).toBe("pendente");
  });

  it("T25 o questionario pede a area; o lider dela aprova e a pessoa passa a ver so essa area", async () => {
    const lider = await criarUsuario(a, "Lia Lider", "lider", ["limpeza"]);
    const outroLider = await criarUsuario(a, "Tito Lider", "lider", ["ti"]);
    const joao = await cadastrarNaArea("joao@hub.local", "João da Limpeza", "limpeza");

    const eu = (
      await a.app.http.inject({ method: "GET", url: "/auth/eu", headers: comToken(joao.token) })
    ).json();
    expect(eu.areas).toEqual([]);
    expect(eu.areaSolicitada.codigo).toBe("limpeza");
    await aguardarPush();
    const avisados = a.push.enviados.filter(
      (e) => e.msg.titulo === "Cadastro aguardando aprovação",
    );
    expect(avisados.flatMap((e) => e.tokens)).toContain(lider.tokenPush);
    expect(avisados.flatMap((e) => e.tokens)).not.toContain(outroLider.tokenPush);

    // o lider da TI nao ve nem aprova (404, com registro)
    const doOutro = (
      await a.app.http.inject({ method: "GET", url: "/aprovacoes", headers: auth(outroLider) })
    ).json();
    expect(doOutro).toEqual([]);
    const negado = await a.app.http.inject({
      method: "POST",
      url: `/aprovacoes/${joao.id}/aprovar`,
      headers: auth(outroLider),
      payload: {},
    });
    expect(negado.statusCode).toBe(404);
    const acessos = await a.db.query(
      "SELECT recurso FROM auditoria_acessos WHERE usuario_id = $1",
      [outroLider.id],
    );
    expect(acessos.rows).toEqual([{ recurso: "aprovacao" }]);

    const pendentes = (
      await a.app.http.inject({ method: "GET", url: "/aprovacoes", headers: auth(lider) })
    ).json();
    expect(pendentes.map((p: { usuario: { nome: string } }) => p.usuario.nome)).toEqual([
      "João da Limpeza",
    ]);
    // o lider nao aprova alguem como lider
    const comoLider = await a.app.http.inject({
      method: "POST",
      url: `/aprovacoes/${joao.id}/aprovar`,
      headers: auth(lider),
      payload: { perfil: "lider" },
    });
    expect(comoLider.statusCode).toBe(400);

    const ok = await a.app.http.inject({
      method: "POST",
      url: `/aprovacoes/${joao.id}/aprovar`,
      headers: auth(lider),
      payload: {},
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().areas.map((x: { codigo: string }) => x.codigo)).toEqual(["limpeza"]);
    const auditoria = await a.db.query(
      "SELECT acao, ator_id FROM auditoria_admin WHERE recurso_id = $1",
      [joao.id],
    );
    expect(auditoria.rows).toEqual([{ acao: "usuario.aprovar", ator_id: lider.id }]);

    await a.app.chamados.receberChamado(chamado("limpeza"));
    await a.app.chamados.receberChamado(chamado("ti", { id: "sala-03-9-9" }));
    const lista = (
      await a.app.http.inject({ method: "GET", url: "/chamados", headers: comToken(joao.token) })
    ).json();
    expect(lista.map((c: { pedido: string }) => c.pedido)).toEqual(["limpeza"]);
    const segunda = await a.app.http.inject({
      method: "POST",
      url: `/aprovacoes/${joao.id}/aprovar`,
      headers: auth(lider),
      payload: {},
    });
    expect(segunda.statusCode).toBe(409);
  });

  it("T25 recusar encerra as sessoes da pessoa", async () => {
    const admin = await criarUsuario(a, "Ana Admin", "administrador");
    const bia = await cadastrarNaArea("bia@hub.local", "Bia", "ti");
    const r = await a.app.http.inject({
      method: "POST",
      url: `/aprovacoes/${bia.id}/recusar`,
      headers: auth(admin),
      payload: { motivo: "Não trabalha no Hub" },
    });
    expect(r.statusCode).toBe(204);
    expect(
      (await a.app.http.inject({ method: "GET", url: "/auth/eu", headers: comToken(bia.token) }))
        .statusCode,
    ).toBe(401);
  });

  it("T25 com a politica automatica, o questionario ja define a area e a gestao e avisada", async () => {
    const admin = await criarUsuario(a, "Ana Admin", "administrador");
    const gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
    await a.app.http.inject({
      method: "PUT",
      url: "/admin/configuracoes/cadastro",
      headers: auth(admin),
      payload: { valor: { politica: "automatica" } },
    });
    const joao = await cadastrarNaArea("joao@hub.local", "João da Limpeza", "limpeza");
    await aguardarPush();
    expect(
      a.push.enviados.some(
        (e) => e.msg.titulo === "Novo usuário cadastrado" && e.tokens.includes(gestor.tokenPush),
      ),
    ).toBe(true);
    await a.app.chamados.receberChamado(chamado("limpeza"));
    const lista = (
      await a.app.http.inject({ method: "GET", url: "/chamados", headers: comToken(joao.token) })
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
