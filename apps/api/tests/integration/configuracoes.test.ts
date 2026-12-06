// T28 (configuracoes): valor por area > global > padrao; o valor e validado pelo contrato; toda
// alteracao vai para a auditoria e pode ser desfeita; o lider so ve as proprias areas.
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
let lider: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  admin = await criarUsuario(a, "Admin Config", "administrador");
  lider = await criarUsuario(a, "Lider Limpeza", "lider", ["limpeza"]);
});

const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;

const put = (chave: string, corpo: object, u = admin) =>
  a.app.http.inject({
    method: "PUT",
    url: `/admin/configuracoes/${chave}`,
    headers: auth(u),
    payload: corpo,
  });

describe("T28 configuracoes", () => {
  it("as metas iniciais: 5 minutos para a Seguranca e 10 para as demais", async () => {
    expect(await a.app.config.obter("metas", await idArea("seguranca"))).toEqual({
      respostaMin: 5,
      atendimentoMin: null,
    });
    expect((await a.app.config.obter("metas", await idArea("ti"))).respostaMin).toBe(10);
    expect((await a.app.config.obter("cadastro")).politica).toBe("aprovacao");
  });

  it("valor da area vale no lugar do global; remover volta ao global", async () => {
    const ti = await idArea("ti");
    const r = await put("metas", { areaId: ti, valor: { respostaMin: 7, atendimentoMin: 30 } });
    expect(r.statusCode).toBe(200);
    expect(r.json().origem).toBe("area");
    expect((await a.app.config.obter("metas", ti)).respostaMin).toBe(7);

    const rem = await a.app.http.inject({
      method: "DELETE",
      url: `/admin/configuracoes/metas?areaId=${ti}`,
      headers: auth(admin),
    });
    expect(rem.statusCode).toBe(204);
    expect((await a.app.config.entrada("metas", ti)).origem).toBe("global");
  });

  it("recusa valor fora do schema e chave global com area", async () => {
    const r = await put("metas", { valor: { respostaMin: 0, atendimentoMin: null } });
    expect(r.statusCode).toBe(400);
    expect(r.json().campos[0].campo).toBe("respostaMin");
    const comArea = await put("cadastro", {
      areaId: await idArea("ti"),
      valor: { politica: "automatica" },
    });
    expect(comArea.statusCode).toBe(400);
    const etapaDupla = await put("escalonamento", {
      valor: { etapas: [{ multiploMeta: 1, aposMin: 5, avisar: "gestao" }] },
    });
    expect(etapaDupla.statusCode).toBe(400);
  });

  it("a alteracao vai para a auditoria e pode ser desfeita", async () => {
    await put("cadastro", { valor: { politica: "automatica" }, motivo: "Piloto" });
    expect((await a.app.config.obter("cadastro")).politica).toBe("automatica");
    const [entrada] = (
      await a.app.http.inject({ method: "GET", url: "/admin/auditoria", headers: auth(admin) })
    ).json() as { id: string; acao: string; antes: unknown; depois: unknown; recursoId: string }[];
    expect(entrada).toMatchObject({
      acao: "config.alterar",
      recursoId: "cadastro:global",
      antes: null,
      depois: { politica: "automatica" },
    });
    const r = await a.app.http.inject({
      method: "POST",
      url: `/admin/auditoria/${entrada!.id}/desfazer`,
      headers: auth(admin),
      payload: { motivo: "Volta a aprovação" },
    });
    expect(r.statusCode).toBe(200);
    expect((await a.app.config.obter("cadastro")).politica).toBe("aprovacao");
  });

  it("o lider ve as configuracoes so das proprias areas e nao altera", async () => {
    const r = await a.app.http.inject({
      method: "GET",
      url: "/configuracoes",
      headers: auth(lider),
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().areas.map((x: { areaId: string }) => x.areaId)).toEqual([
      await idArea("limpeza"),
    ]);
    const fora = await a.app.http.inject({
      method: "GET",
      url: `/configuracoes?areaId=${await idArea("ti")}`,
      headers: auth(lider),
    });
    expect(fora.statusCode).toBe(404);
    const { rows } = await a.db.query(
      "SELECT recurso FROM auditoria_acessos WHERE usuario_id = $1",
      [lider.id],
    );
    expect(rows).toEqual([{ recurso: "configuracao" }]);
    expect(
      (await put("metas", { valor: { respostaMin: 3, atendimentoMin: null } }, lider)).statusCode,
    ).toBe(403);
  });
});
