// T21: para cada endpoint do registro do contrato, sem token responde 401 e sem a permissao, 403.
// O registro e a unica fonte das rotas da API: um endpoint novo entra aqui sozinho.
import { endpoints, type Endpoint, type Permissao } from "@botoeira/contrato";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  criarAmbiente,
  criarUsuario,
  limpar,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let agente: UsuarioTeste;
let painel: UsuarioTeste;
let pendente: UsuarioTeste;

beforeAll(async () => {
  a = await criarAmbiente();
  await limpar(a);
  agente = await criarUsuario(a, "Agente T21", "agente", ["limpeza"]);
  painel = await criarUsuario(a, "Painel T21", "painel");
  pendente = await criarUsuario(a, "Pendente T21", "agente", ["limpeza"]);
  await a.db.query("UPDATE usuarios SET aprovacao = 'pendente' WHERE id = $1", [pendente.id]);
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});

const ID = "00000000-0000-4000-8000-000000000000";
const lista = Object.entries(endpoints) as [string, Endpoint][];
const exigidas = (e: Endpoint): Permissao[] =>
  e.acesso === "publico" || e.acesso === "autenticado"
    ? []
    : typeof e.acesso === "string"
      ? [e.acesso as Permissao]
      : [...(e.acesso as readonly Permissao[])];

const chamar = (e: Endpoint, u?: UsuarioTeste) =>
  a.app.http.inject({
    method: e.metodo,
    url: e.url.replace(/:\w+/g, ID),
    headers: u ? { authorization: `Bearer ${u.token}` } : {},
    payload: e.metodo === "GET" || e.metodo === "DELETE" ? undefined : {},
  });

describe("T21 permissoes por capacidade", () => {
  it.each(lista.filter(([, e]) => e.acesso !== "publico"))(
    "%s sem token responde 401",
    async (_nome, e) => {
      expect((await chamar(e)).statusCode).toBe(401);
    },
  );

  it.each(lista.filter(([, e]) => exigidas(e).length > 0))(
    "%s sem a permissao responde 403",
    async (_nome, e) => {
      // o painel so tem painel.ver; para os endpoints do painel, quem nao tem e o agente
      const semPermissao = exigidas(e).includes("painel.ver") ? agente : painel;
      expect((await chamar(e, semPermissao)).statusCode).toBe(403);
    },
  );

  it("quem espera aprovacao nao tem permissao nenhuma, mas ainda ve o proprio cadastro", async () => {
    expect((await chamar(endpoints.listarChamados, pendente)).statusCode).toBe(403);
    expect((await chamar(endpoints.eu, pendente)).statusCode).toBe(200);
  });

  it("o agente atende, mas nao administra", async () => {
    expect((await chamar(endpoints.listarChamados, agente)).statusCode).toBe(200);
    expect((await chamar(endpoints.adminListarUsuarios, agente)).statusCode).toBe(403);
  });
});
