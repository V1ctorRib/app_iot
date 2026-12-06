// T27: a auditoria administrativa grava na mesma transacao da mudanca.
// T28: desfazer pela auditoria (cria uma entrada nova; recusa quando mudou depois ou ja foi desfeita).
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
let admin: UsuarioTeste;
let agente: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  admin = await criarUsuario(a, "Admin Auditoria", "administrador");
  agente = await criarUsuario(a, "Agente Auditoria", "agente", ["limpeza"]);
});

const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;

const req = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
  a.app.http.inject({
    method,
    url,
    headers: { ...auth(admin), "user-agent": "teste-auditoria" },
    payload,
  });

const entradas = async () =>
  (await req("GET", "/admin/auditoria")).json() as {
    id: string;
    acao: string;
    recursoId: string;
    antes: Record<string, unknown> | null;
    depois: Record<string, unknown> | null;
    motivo: string | null;
    ator: { nome: string } | null;
    reversivel: boolean;
    desfeitaPor: string | null;
  }[];

describe("T27 auditoria na mesma transacao", () => {
  it("alterar um usuario grava quem, o antes, o depois e o motivo, sem senha", async () => {
    const limpeza = await idArea("limpeza");
    const ti = await idArea("ti");
    const r = await req("PATCH", `/admin/usuarios/${agente.id}`, {
      areaIds: [ti],
      motivo: "Mudou de equipe",
    });
    expect(r.statusCode).toBe(200);
    const link = await req("POST", `/admin/usuarios/${agente.id}/redefinicao-senha`);
    const token = link.json().token as string;

    const [redefinicao, alteracao] = await entradas();
    expect(redefinicao!.acao).toBe("usuario.redefinicao_senha");
    expect(alteracao!.acao).toBe("usuario.alterar");
    expect(alteracao!.ator?.nome).toBe("Admin Auditoria");
    expect(alteracao!.motivo).toBe("Mudou de equipe");
    expect(alteracao!.antes?.areaIds).toEqual([limpeza]);
    expect(alteracao!.depois?.areaIds).toEqual([ti]);
    const tudo = JSON.stringify(await entradas());
    expect(tudo).not.toContain(token);
    expect(tudo).not.toContain("argon");
  });

  it("uma mudanca que falha nao deixa entrada", async () => {
    const r = await req("POST", "/admin/areas", { codigo: "limpeza", nome: "Outra limpeza" });
    expect(r.statusCode).toBe(409);
    expect(await entradas()).toEqual([]);
  });

  it("mudar() sem registro de auditoria desfaz a mudanca", async () => {
    await expect(
      a.app.auditoria.mudar(
        { ator: null, origem: { ip: null, agenteUsuario: null } },
        async (c) => {
          await c.query("UPDATE areas SET nome = 'Sem auditoria' WHERE codigo = 'ti'");
        },
      ),
    ).rejects.toThrow(/sem registro de auditoria/);
    const { rows } = await a.db.query("SELECT nome FROM areas WHERE codigo = 'ti'");
    expect(rows[0].nome).toBe("TI");
  });

  it("a tabela so aceita insercao (a retencao liga a chave para apagar)", async () => {
    await req("PATCH", `/admin/usuarios/${agente.id}`, { nome: "Agente Novo" });
    await expect(a.db.query("UPDATE auditoria_admin SET motivo = 'x'")).rejects.toThrow(
      /so aceita insercao/,
    );
    await expect(a.db.query("DELETE FROM auditoria_admin")).rejects.toThrow(/so aceita insercao/);
    const c = await a.db.connect();
    try {
      await c.query("BEGIN");
      await c.query("SET LOCAL botoeira.retencao = 'on'");
      await c.query("DELETE FROM auditoria_admin");
      await c.query("COMMIT");
    } finally {
      c.release();
    }
    expect(await entradas()).toEqual([]);
  });

  it("guarda o ip e o aparelho, e exporta CSV", async () => {
    await req("PATCH", `/admin/usuarios/${agente.id}`, { nome: "Agente CSV" });
    const { rows } = await a.db.query("SELECT ip, agente_usuario FROM auditoria_admin");
    expect(rows[0].agente_usuario).toBe("teste-auditoria");
    expect(rows[0].ip).not.toBeNull();
    const csv = await req("GET", "/admin/auditoria/csv");
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.body).toContain("usuario.alterar");
    expect(csv.body).toContain("Admin Auditoria");
  });
});

describe("T28 desfazer pela auditoria", () => {
  it("desfaz a troca de area, e nao desfaz duas vezes", async () => {
    const limpeza = await idArea("limpeza");
    await req("PATCH", `/admin/usuarios/${agente.id}`, { areaIds: [await idArea("ti")] });
    const [alteracao] = await entradas();
    expect(alteracao!.reversivel).toBe(true);

    const r = await req("POST", `/admin/auditoria/${alteracao!.id}/desfazer`, {
      motivo: "Engano",
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().depois.areaIds).toEqual([limpeza]);
    const { rows } = await a.db.query("SELECT area_id FROM usuario_areas WHERE usuario_id = $1", [
      agente.id,
    ]);
    expect(rows.map((x) => x.area_id)).toEqual([limpeza]);

    const original = (await entradas()).find((e) => e.id === alteracao!.id)!;
    expect(original.desfeitaPor).not.toBeNull();
    expect(original.reversivel).toBe(false);

    const deNovo = await req("POST", `/admin/auditoria/${alteracao!.id}/desfazer`, {
      motivo: "De novo",
    });
    expect(deNovo.statusCode).toBe(409);
    expect(deNovo.json().codigo).toBe("ja_desfeita");
  });

  it("recusa quando o item mudou depois", async () => {
    await req("PATCH", `/admin/usuarios/${agente.id}`, { nome: "Primeiro Nome" });
    const [primeira] = await entradas();
    await req("PATCH", `/admin/usuarios/${agente.id}`, { nome: "Segundo Nome" });
    const r = await req("POST", `/admin/auditoria/${primeira!.id}/desfazer`, { motivo: "Volta" });
    expect(r.statusCode).toBe(409);
    expect(r.json().codigo).toBe("mudou_depois");
  });

  it("recria a rota excluida, com o mesmo id", async () => {
    const criada = await req("POST", "/admin/rotas", {
      padrao: "cafe",
      areaId: await idArea("limpeza"),
    });
    const id = criada.json().id;
    await req("DELETE", `/admin/rotas/${id}`);
    const [exclusao] = await entradas();
    expect(exclusao!.acao).toBe("rota.excluir");
    const r = await req("POST", `/admin/auditoria/${exclusao!.id}/desfazer`, {
      motivo: "Excluí sem querer",
    });
    expect(r.statusCode).toBe(200);
    const { rows } = await a.db.query("SELECT padrao FROM rotas WHERE id = $1", [id]);
    expect(rows[0].padrao).toBe("cafe");
  });

  it("criar usuario nao se desfaz por aqui", async () => {
    await req("POST", "/admin/usuarios", {
      nome: "Novo Usuario",
      email: "novo@teste.local",
      perfil: "agente",
    });
    const [criacao] = await entradas();
    expect(criacao!.reversivel).toBe(false);
    const r = await req("POST", `/admin/auditoria/${criacao!.id}/desfazer`, { motivo: "Nao" });
    expect(r.json().codigo).toBe("nao_reversivel");
  });
});
