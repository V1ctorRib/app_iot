// T26: pessoas. Convite (a pessoa define a senha), redefinicao, troca de senha, desbloqueio,
// desativar e reativar, acoes em lote e o codigo do painel. Tudo auditado.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  auth,
  criarAmbiente,
  criarUsuario,
  limpar,
  SENHA_TESTE,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let admin: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  admin = await criarUsuario(a, "Admin Pessoas", "administrador");
});

const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;
const adm = (method: "GET" | "POST" | "PATCH", url: string, payload?: object) =>
  a.app.http.inject({ method, url, headers: auth(admin), payload });
const login = (email: string, senha: string) =>
  a.app.http.inject({ method: "POST", url: "/auth/login", payload: { email, senha } });
const eu = (token: string) =>
  a.app.http.inject({
    method: "GET",
    url: "/auth/eu",
    headers: { authorization: `Bearer ${token}` },
  });
const acoes = async (id: string) =>
  (
    await a.db.query("SELECT acao FROM auditoria_admin WHERE recurso_id = $1 ORDER BY id", [id])
  ).rows.map((r) => r.acao);

describe("T26 pessoas", () => {
  it("convite: sem senha ate aceitar; o link serve uma vez", async () => {
    const r = await adm("POST", "/admin/usuarios", {
      nome: "Carla Convidada",
      email: "carla@teste.local",
      perfil: "agente",
      areaIds: [await idArea("ti")],
    });
    expect(r.statusCode).toBe(201);
    const { usuario, convite } = r.json();
    expect(usuario.situacao).toBe("convidado");
    expect(convite.caminho).toBe(`/console/convite?token=${convite.token}`);
    expect((await login("carla@teste.local", "qualquer")).statusCode).toBe(401);

    const aceite = await a.app.http.inject({
      method: "POST",
      url: "/auth/convite/aceitar",
      payload: { token: convite.token, senha: "MinhaSenha@2026" },
    });
    expect(aceite.statusCode).toBe(200);
    expect(aceite.json().permissoes).toContain("chamados.ver");
    expect((await login("carla@teste.local", "MinhaSenha@2026")).statusCode).toBe(200);

    const deNovo = await a.app.http.inject({
      method: "POST",
      url: "/auth/convite/aceitar",
      payload: { token: convite.token, senha: "OutraSenha@2026" },
    });
    expect(deNovo.statusCode).toBe(409);

    const situacao = (await adm("GET", "/admin/usuarios?situacao=ativo")).json();
    expect(situacao.map((u: { email: string }) => u.email)).toContain("carla@teste.local");
    expect(await acoes(usuario.id)).toEqual(["usuario.criar"]);
  });

  it("um convite novo invalida o anterior", async () => {
    const { usuario, convite } = (
      await adm("POST", "/admin/usuarios", {
        nome: "Davi",
        email: "davi@teste.local",
        perfil: "agente",
      })
    ).json();
    const novo = (await adm("POST", `/admin/usuarios/${usuario.id}/convite`)).json();
    const antigo = await a.app.http.inject({
      method: "POST",
      url: "/auth/convite/aceitar",
      payload: { token: convite.token, senha: "MinhaSenha@2026" },
    });
    expect(antigo.statusCode).toBe(409);
    const valido = await a.app.http.inject({
      method: "POST",
      url: "/auth/convite/aceitar",
      payload: { token: novo.token, senha: "MinhaSenha@2026" },
    });
    expect(valido.statusCode).toBe(200);
  });

  it("redefinicao de senha encerra todas as sessoes", async () => {
    const agente = await criarUsuario(a, "Rui Agente", "agente", ["ti"]);
    const link = (await adm("POST", `/admin/usuarios/${agente.id}/redefinicao-senha`)).json();
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/redefinir-senha",
      payload: { token: link.token, senha: "NovaSenha@2026" },
    });
    expect(r.statusCode).toBe(204);
    expect((await eu(agente.token)).statusCode).toBe(401);
    expect((await login(agente.email, SENHA_TESTE)).statusCode).toBe(401);
    expect((await login(agente.email, "NovaSenha@2026")).statusCode).toBe(200);
  });

  it("trocar a propria senha mantem este aparelho e encerra os outros", async () => {
    const agente = await criarUsuario(a, "Rui Agente", "agente", ["ti"]);
    const outro = (await login(agente.email, SENHA_TESTE)).json().tokenAcesso as string;
    const errada = await a.app.http.inject({
      method: "POST",
      url: "/auth/eu/senha",
      headers: auth(agente),
      payload: { senhaAtual: "errada", senhaNova: "NovaSenha@2026" },
    });
    expect(errada.statusCode).toBe(400);
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/eu/senha",
      headers: auth(agente),
      payload: { senhaAtual: SENHA_TESTE, senhaNova: "NovaSenha@2026" },
    });
    expect(r.statusCode).toBe(204);
    expect((await eu(agente.token)).statusCode).toBe(200);
    expect((await eu(outro)).statusCode).toBe(401);
  });

  it("desbloquear a conta presa por senha errada, com registro", async () => {
    const agente = await criarUsuario(a, "Bia Bloqueada", "agente", ["ti"]);
    for (let i = 0; i < 5; i++) await login(agente.email, "errada");
    expect((await login(agente.email, SENHA_TESTE)).statusCode).toBe(429);
    const lista = (await adm("GET", "/admin/usuarios?situacao=bloqueado")).json();
    expect(lista.map((u: { id: string }) => u.id)).toEqual([agente.id]);

    const r = await adm("POST", `/admin/usuarios/${agente.id}/desbloquear`, { motivo: "Ligou" });
    expect(r.statusCode).toBe(200);
    expect(r.json().situacao).toBe("ativo");
    expect((await login(agente.email, SENHA_TESTE)).statusCode).toBe(200);
    expect(await acoes(agente.id)).toEqual(["usuario.desbloquear"]);
  });

  it("desativar derruba o acesso na hora; reativar devolve", async () => {
    const agente = await criarUsuario(a, "Davi Agente", "agente", ["ti"]);
    const r = await adm("POST", `/admin/usuarios/${agente.id}/desativar`, { motivo: "Saiu" });
    expect(r.json().situacao).toBe("desativado");
    expect((await eu(agente.token)).statusCode).toBe(401);
    expect((await adm("POST", `/admin/usuarios/${admin.id}/desativar`, {})).statusCode).toBe(400);
    await adm("POST", `/admin/usuarios/${agente.id}/reativar`, {});
    expect((await login(agente.email, SENHA_TESTE)).statusCode).toBe(200);
    expect(await acoes(agente.id)).toEqual(["usuario.desativar", "usuario.reativar"]);
  });

  it("acao em lote: um lote_id para todos, e o proprio administrador fica de fora", async () => {
    const um = await criarUsuario(a, "Um Agente", "agente", ["ti"]);
    const dois = await criarUsuario(a, "Dois Agente", "agente", ["ti"]);
    const limpeza = await idArea("limpeza");
    const r = await adm("POST", "/admin/usuarios/lote", {
      ids: [um.id, dois.id],
      acao: "definir_areas",
      areaIds: [limpeza],
      motivo: "Equipe nova",
    });
    expect(r.json()).toMatchObject({ alterados: 2, ignorados: [] });
    const { rows } = await a.db.query(
      "SELECT DISTINCT lote_id FROM auditoria_admin WHERE acao = 'usuario.definir_areas'",
    );
    expect(rows).toEqual([{ lote_id: r.json().loteId }]);

    const desativar = await adm("POST", "/admin/usuarios/lote", {
      ids: [um.id, admin.id],
      acao: "desativar",
      motivo: "Saida",
    });
    expect(desativar.json().alterados).toBe(1);
    expect(desativar.json().ignorados[0].id).toBe(admin.id);
    expect((await eu(um.token)).statusCode).toBe(401);
  });

  it("painel: entra pelo codigo uma vez so, nunca pela senha", async () => {
    const { usuario, convite } = (
      await adm("POST", "/admin/usuarios", {
        nome: "TV Recepção",
        email: "tv@teste.local",
        perfil: "painel",
      })
    ).json();
    expect(convite).toBeNull();
    const { codigo } = (await adm("POST", `/admin/usuarios/${usuario.id}/codigo-painel`)).json();
    expect(codigo).toMatch(/^[A-Z2-9]{8}$/);
    const entrar = (c: string) =>
      a.app.http.inject({ method: "POST", url: "/auth/painel", payload: { codigo: c } });
    const r = await entrar(codigo.toLowerCase());
    expect(r.statusCode).toBe(200);
    expect(r.json().permissoes).toEqual(["painel.ver"]);
    expect((await entrar(codigo)).statusCode).toBe(401);
    const sessao = await a.db.query(
      "SELECT plataforma, expira_em > now() + interval '170 days' AS longa FROM sessoes WHERE usuario_id = $1",
      [usuario.id],
    );
    expect(sessao.rows[0]).toEqual({ plataforma: "painel", longa: true });
    // codigo para quem nao e painel: recusado
    expect((await adm("POST", `/admin/usuarios/${admin.id}/codigo-painel`)).statusCode).toBe(400);
  });

  it("a ficha da pessoa junta sessoes, aparelhos, chamados e historico", async () => {
    const agente = await criarUsuario(a, "Fabi Ficha", "agente", ["ti"]);
    await adm("PATCH", `/admin/usuarios/${agente.id}`, { nome: "Fabi da Ficha" });
    const f = (await adm("GET", `/admin/usuarios/${agente.id}`)).json();
    expect(f.usuario.nome).toBe("Fabi da Ficha");
    expect(f.sessoes.length).toBe(1);
    expect(f.dispositivos).toEqual([{ plataforma: "android", ultimoUso: expect.any(String) }]);
    expect(f.chamados30d.atendidos).toBe(0);
    expect(f.historico.map((h: { acao: string }) => h.acao)).toEqual(["usuario.alterar"]);
  });
});
