// Fase 1 das propostas de robustez (docs/propostas/fase-1-brechas-de-seguranca.md).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app/criarApp.js";
import { ServicoPush } from "../../src/modulos/notificacoes/push.js";
import { ServicoAvisos } from "../../src/modulos/avisos/servico.js";
import { ServicoBotoeiras } from "../../src/modulos/salas/servico.js";
import {
  auth,
  criarAmbiente,
  criarAppDeTeste,
  criarUsuario,
  limpar,
  PushFalso,
  SENHA_TESTE,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let gestor: UsuarioTeste, admin: UsuarioTeste, ti: UsuarioTeste;

beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
  admin = await criarUsuario(a, "Ivo Admin", "administrador");
  ti = await criarUsuario(a, "Davi TI", "agente", ["ti"]);
});

/** Login com um e-mail que nao existe: sempre 401, sem bloquear nenhum usuario. */
const loginErrado = (app: App, ip: string, opcoes: { url?: string; xff?: string } = {}) =>
  app.http.inject({
    method: "POST",
    url: opcoes.url ?? "/auth/login",
    remoteAddress: ip,
    headers: opcoes.xff ? { "x-forwarded-for": opcoes.xff } : {},
    payload: { email: "ninguem@teste.local", senha: "errada" },
  });
const loginCerto = (app: App, ip: string, u: UsuarioTeste, xff?: string) =>
  app.http.inject({
    method: "POST",
    url: "/auth/login",
    remoteAddress: ip,
    headers: xff ? { "x-forwarded-for": xff } : {},
    payload: { email: u.email, senha: SENHA_TESTE },
  });

describe("1.4 o processo nao cai por causa de um aviso", () => {
  it("push de botoeira offline que falha vira log, sem promessa rejeitada solta", async () => {
    const rejeicoes: unknown[] = [];
    const ouvir = (e: unknown) => rejeicoes.push(e);
    process.on("unhandledRejection", ouvir);
    try {
      const enviador = new PushFalso();
      enviador.falhar = true;
      const erros: string[] = [];
      const avisos = new ServicoAvisos(
        a.db,
        a.app.hub,
        new ServicoPush(a.db, enviador),
        a.app.config,
        a.relogio,
        { error: (m) => erros.push(m) },
      );
      const botoeiras = new ServicoBotoeiras(a.db, a.app.hub, avisos);
      await botoeiras.atualizarStatus("sala-09", "online");
      await botoeiras.atualizarStatus("sala-09", "offline");
      expect(await botoeiras.avisarOfflineProlongado(0)).toBe(1);
      await new Promise((r) => setTimeout(r, 50));
      expect(erros.join()).toContain("sala-09");
      expect(rejeicoes).toEqual([]);
    } finally {
      process.off("unhandledRejection", ouvir);
    }
  });
});

describe("1.3 limite de tentativas de login", () => {
  it("a 21a senha errada do mesmo IP responde 429, inclusive para quem acerta a senha", async () => {
    for (let i = 0; i < 20; i++)
      expect((await loginErrado(a.app, "10.0.0.1")).statusCode).toBe(401);
    expect((await loginErrado(a.app, "10.0.0.1")).statusCode).toBe(429);
    expect((await loginCerto(a.app, "10.0.0.1", ti)).statusCode).toBe(429);
    expect((await loginCerto(a.app, "10.0.0.2", ti)).statusCode).toBe(200); // outro IP segue normal
  });

  it("/auth/login?x=1 tambem conta e tambem e bloqueado", async () => {
    for (let i = 0; i < 20; i++)
      await loginErrado(a.app, "10.0.1.1", { url: `/auth/login?x=${i}` });
    expect((await loginErrado(a.app, "10.0.1.1", { url: "/auth/login?y=2" })).statusCode).toBe(429);
    expect((await loginCerto(a.app, "10.0.1.1", ti)).statusCode).toBe(429);
  });

  it("logins certos nao contam (uma turma inteira atras do mesmo IP consegue entrar)", async () => {
    for (let i = 0; i < 25; i++)
      expect((await loginCerto(a.app, "10.0.2.1", ti)).statusCode).toBe(200);
  });

  it("sem TRUST_PROXY, o X-Forwarded-For e ignorado (nao da para trocar de IP forjando o cabecalho)", async () => {
    for (let i = 0; i < 20; i++) await loginErrado(a.app, "10.0.3.1", { xff: `203.0.113.${i}` });
    expect((await loginErrado(a.app, "10.0.3.1", { xff: "198.51.100.99" })).statusCode).toBe(429);
  });

  it("com TRUST_PROXY, o IP vem do X-Forwarded-For so quando a requisicao chega pelo proxy", async () => {
    const proxy = "10.9.9.9";
    const app = await criarAppDeTeste(a.db, a.mqtt, a.push, {
      TRUST_PROXY: `${proxy}, 10.8.0.0/16`,
    });
    try {
      for (let i = 0; i < 20; i++) await loginErrado(app, proxy, { xff: "203.0.113.1" });
      expect((await loginErrado(app, proxy, { xff: "203.0.113.1" })).statusCode).toBe(429);
      // outra pessoa atras do mesmo proxy nao e bloqueada
      expect((await loginCerto(app, proxy, ti, "203.0.113.2")).statusCode).toBe(200);
      // faixa CIDR tambem vale como proxy
      expect((await loginErrado(app, "10.8.1.2", { xff: "203.0.113.1" })).statusCode).toBe(429);
      // quem nao e o proxy nao escolhe o proprio IP pelo cabecalho
      for (let i = 0; i < 20; i++)
        await loginErrado(app, "192.0.2.50", { xff: `203.0.113.${100 + i}` });
      expect((await loginErrado(app, "192.0.2.50", { xff: "203.0.113.200" })).statusCode).toBe(429);
    } finally {
      await app.http.close();
    }
  });

  it("duas senhas erradas ao mesmo tempo contam como duas", async () => {
    const errada = () =>
      a.app.http.inject({
        method: "POST",
        url: "/auth/login",
        remoteAddress: "10.0.4.1",
        payload: { email: ti.email, senha: "errada" },
      });
    await Promise.all([errada(), errada()]);
    const { rows } = await a.db.query<{ tentativas_falhas: number }>(
      "SELECT tentativas_falhas FROM usuarios WHERE id = $1",
      [ti.id],
    );
    expect(rows[0]!.tentativas_falhas).toBe(2);
  });

  it("30 senhas erradas simultaneas no mesmo usuario: so 5 chegam a ser conferidas", async () => {
    // IPs diferentes, para medir so o bloqueio por usuario
    const rs = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        a.app.http.inject({
          method: "POST",
          url: "/auth/login",
          remoteAddress: `10.1.0.${i + 1}`,
          payload: { email: ti.email, senha: "errada" },
        }),
      ),
    );
    const codigos = rs.map((r) => r.statusCode);
    expect(codigos.filter((c) => c === 401)).toHaveLength(5);
    expect(codigos.filter((c) => c === 429)).toHaveLength(25);
  });

  it("60 senhas erradas simultaneas do mesmo IP: so 20 chegam a ser conferidas", async () => {
    const rs = await Promise.all(Array.from({ length: 60 }, () => loginErrado(a.app, "10.0.6.1")));
    const codigos = rs.map((r) => r.statusCode);
    expect(codigos.filter((c) => c === 401)).toHaveLength(20);
    expect(codigos.filter((c) => c === 429)).toHaveLength(40);
  });

  it("a tentativa reservada que nao foi senha errada volta para o IP", async () => {
    for (let i = 0; i < 19; i++) await loginErrado(a.app, "10.0.7.1");
    for (let i = 0; i < 5; i++)
      expect((await loginCerto(a.app, "10.0.7.1", ti)).statusCode).toBe(200);
    expect((await loginErrado(a.app, "10.0.7.1")).statusCode).toBe(401); // a 20a errada
    expect((await loginErrado(a.app, "10.0.7.1")).statusCode).toBe(429);
  });

  it("o bloqueio vencido recomeca a contagem do zero", async () => {
    await a.db.query(
      `UPDATE usuarios SET tentativas_falhas = 5, bloqueado_ate = now() - interval '1 minute' WHERE id = $1`,
      [ti.id],
    );
    const errada = () =>
      a.app.http.inject({
        method: "POST",
        url: "/auth/login",
        remoteAddress: "10.0.8.1",
        payload: { email: ti.email, senha: "errada" },
      });
    expect((await errada()).statusCode).toBe(401);
    const { rows } = await a.db.query<{ tentativas_falhas: number }>(
      "SELECT tentativas_falhas FROM usuarios WHERE id = $1",
      [ti.id],
    );
    expect(rows[0]!.tentativas_falhas).toBe(1);
    expect((await loginCerto(a.app, "10.0.8.2", ti)).statusCode).toBe(200);
  });

  it("5 senhas erradas, mesmo simultaneas, bloqueiam o usuario", async () => {
    const errada = () =>
      a.app.http.inject({
        method: "POST",
        url: "/auth/login",
        remoteAddress: "10.0.5.1",
        payload: { email: ti.email, senha: "errada" },
      });
    await Promise.all(Array.from({ length: 5 }, errada));
    expect((await loginCerto(a.app, "10.0.5.2", ti)).statusCode).toBe(429);
  });
});

describe("1.6 ajustes pequenos", () => {
  it.each([
    ["PATCH", "/admin/usuarios/nao-e-uuid"],
    ["PATCH", "/admin/areas/nao-e-uuid"],
    ["PATCH", "/admin/salas/nao-e-uuid"],
    ["DELETE", "/admin/rotas/nao-e-uuid"],
    ["GET", "/chamados/------------------------------------"],
    ["POST", `/chamados/${"a".repeat(36)}/a-caminho`],
    ["POST", "/chamados/nao-e-uuid/concluir"],
  ] as const)("%s %s com id invalido responde 404, e nao 500", async (method, url) => {
    const r = await a.app.http.inject({
      method,
      url,
      headers: auth(admin),
      payload: method === "PATCH" ? { ativa: true } : undefined,
    });
    expect(r.statusCode).toBe(404);
  });

  it("logout nao apaga o aparelho de push de outra pessoa", async () => {
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { tokenRenovacao: ti.tokenRenovacao, tokenPush: gestor.tokenPush },
    });
    expect(r.statusCode).toBe(204);
    const { rowCount } = await a.db.query("SELECT 1 FROM dispositivos_push WHERE token = $1", [
      gestor.tokenPush,
    ]);
    expect(rowCount).toBe(1);
  });

  it("logout com a sessao ja revogada ainda tira o aparelho do proprio usuario da lista de push", async () => {
    await a.app.http.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { tokenRenovacao: ti.tokenRenovacao },
    });
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { tokenRenovacao: ti.tokenRenovacao, tokenPush: ti.tokenPush },
    });
    expect(r.statusCode).toBe(204);
    const { rowCount } = await a.db.query("SELECT 1 FROM dispositivos_push WHERE token = $1", [
      ti.tokenPush,
    ]);
    expect(rowCount).toBe(0);
  });

  it("logout com sessao invalida nao apaga nenhum aparelho", async () => {
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { tokenRenovacao: "token-que-nao-existe", tokenPush: gestor.tokenPush },
    });
    expect(r.statusCode).toBe(204);
    const { rowCount } = await a.db.query("SELECT 1 FROM dispositivos_push WHERE token = $1", [
      gestor.tokenPush,
    ]);
    expect(rowCount).toBe(1);
  });

  it("/saude nao expoe o numero de conexoes", async () => {
    const r = await a.app.http.inject({ method: "GET", url: "/saude" });
    expect(r.json()).toEqual({ ok: true, banco: true, mqtt: true });
  });
});

describe("1.5 logs sem dados sensiveis", () => {
  it("registra a rota, e nao a URL; nao registra token nem senha", async () => {
    const linhas: string[] = [];
    const app = await criarAppDeTeste(
      a.db,
      a.mqtt,
      a.push,
      {},
      {
        write: (l) => {
          linhas.push(l);
        },
      },
    );
    try {
      const id = "00000000-0000-4000-8000-000000000123";
      await app.http.inject({
        method: "GET",
        url: `/chamados/${id}?token=segredo-na-query`,
        headers: auth(gestor),
      });
      await app.http.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: gestor.email, senha: SENHA_TESTE },
      });
      app.http.log.info(
        {
          corpo: {
            senha: "senha-vazada",
            tokenRenovacao: "renovacao-vazada",
            token: "push-vazado",
          },
        },
        "teste",
      );
      const log = linhas.join("\n");
      expect(log).toContain("/chamados/:id");
      for (const vazado of [
        id,
        "segredo-na-query",
        gestor.token,
        SENHA_TESTE,
        "senha-vazada",
        "renovacao-vazada",
        "push-vazado",
      ])
        expect(log).not.toContain(vazado);
      expect(log).toContain("[Redacted]");

      // rota que nao existe tambem nao grava a query (o 404 padrao do Fastify gravava a URL inteira)
      const r = await app.http.inject({
        method: "GET",
        url: "/ws-errado?token=token-na-rota-errada",
      });
      expect(r.statusCode).toBe(404);
      expect(linhas.join("\n")).not.toContain("token-na-rota-errada");
    } finally {
      await app.http.close();
    }
  });
});
