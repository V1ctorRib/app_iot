import { endpoints } from "@botoeira/contrato";
import { describe, expect, it, vi } from "vitest";
import { ClienteApi, ErroRequisicao, montarCaminho, type Armazenamento } from "../src/cliente.js";

const memoria = (): Armazenamento & { dados: Map<string, string> } => {
  const dados = new Map<string, string>();
  return {
    dados,
    ler: async (k) => dados.get(k) ?? null,
    gravar: async (k, v) => void dados.set(k, v),
    apagar: async (k) => void dados.delete(k),
  };
};

const resposta = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status });

const usuario = { id: "u1", nome: "Ana", email: "a@x", perfil: "agente", ativo: true, areas: [] };

describe("montarCaminho", () => {
  it("troca os parâmetros e monta a consulta com listas e datas", () => {
    expect(
      montarCaminho(
        "/chamados/:id",
        { id: "a b" },
        { status: ["aguardando", "a_caminho"], de: new Date("2026-01-01T00:00:00Z"), x: undefined },
      ),
    ).toBe("/chamados/a%20b?status=aguardando%2Ca_caminho&de=2026-01-01T00%3A00%3A00.000Z");
  });
});

describe("ClienteApi", () => {
  it("guarda a sessão com o prefixo e manda o token", async () => {
    const arm = memoria();
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        resposta(200, { tokenAcesso: "A", tokenRenovacao: "R", expiraEmSegundos: 900, usuario }),
      )
      .mockResolvedValueOnce(resposta(200, []));
    const c = new ClienteApi({
      armazenamento: arm,
      prefixo: "botoeira.console",
      servidorPadrao: "http://s",
      fetch: f,
    });
    await c.login("a@x", "s");
    expect(arm.dados.has("botoeira.console.sessao")).toBe(true);
    await c.chamar(endpoints.listarChamados, { consulta: { status: "aguardando" } });
    expect(f.mock.calls[1]![0]).toBe("http://s/chamados?status=aguardando");
    expect((f.mock.calls[1]![1]!.headers as Record<string, string>).authorization).toBe("Bearer A");
  });

  it("manda o aparelho junto no login, para aparecer nas sessões", async () => {
    const f = vi.fn().mockResolvedValueOnce(
      resposta(200, {
        tokenAcesso: "A",
        tokenRenovacao: "R".repeat(20),
        expiraEmSegundos: 900,
        usuario: { id: "u", nome: "Ana", email: "a@x", perfil: "agente", ativo: true, areas: [] },
        permissoes: [],
      }),
    );
    const c = new ClienteApi({
      armazenamento: memoria(),
      prefixo: "botoeira",
      servidorPadrao: "http://s",
      fetch: f,
    });
    await c.login("a@x", "s", { plataforma: "android", rotulo: "Moto G", versaoApp: "2.0.0" });
    expect(JSON.parse(f.mock.calls[0]![1]!.body as string)).toEqual({
      email: "a@x",
      senha: "s",
      dispositivo: { plataforma: "android", rotulo: "Moto G", versaoApp: "2.0.0" },
    });
  });

  it("adota a sessão de outra entrada (convite, painel) e avisa quem ouve", async () => {
    const arm = memoria();
    const c = new ClienteApi({
      armazenamento: arm,
      prefixo: "botoeira.console",
      servidorPadrao: "http://s",
      agora: () => 1000,
    });
    const ouvinte = vi.fn();
    c.aoMudarSessao(ouvinte);
    const s = await c.adotar({
      tokenAcesso: "A",
      tokenRenovacao: "R",
      expiraEmSegundos: 60,
      usuario: { ...usuario, perfil: "painel" },
    } as never);
    expect(s.expiraEm).toBe(61_000);
    expect(c.sessaoAtual?.usuario.perfil).toBe("painel");
    expect(JSON.parse(arm.dados.get("botoeira.console.sessao")!).tokenAcesso).toBe("A");
    expect(ouvinte).toHaveBeenCalledWith(s);
  });

  it("renova uma vez só quando várias chamadas pegam o token vencido", async () => {
    const arm = memoria();
    let agora = 0;
    const f = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith("/auth/refresh")
        ? resposta(200, { tokenAcesso: "B", tokenRenovacao: "R2", expiraEmSegundos: 900, usuario })
        : resposta(200, []),
    );
    await arm.gravar(
      "p.sessao",
      JSON.stringify({ tokenAcesso: "A", tokenRenovacao: "R", expiraEm: 30_000, usuario }),
    );
    const c = new ClienteApi({
      armazenamento: arm,
      prefixo: "p",
      servidorPadrao: "http://s",
      fetch: f,
      agora: () => agora,
    });
    await c.carregar();
    agora = 0; // falta menos de 1 min para vencer
    await Promise.all([c.chamar(endpoints.listarAreas), c.chamar(endpoints.listarAreas)]);
    expect(f.mock.calls.filter(([u]) => String(u).endsWith("/auth/refresh"))).toHaveLength(1);
  });

  it("sessão revogada na renovação volta para o login", async () => {
    const arm = memoria();
    const f = vi.fn<typeof fetch>(async () =>
      resposta(401, { codigo: "nao_autenticado", mensagem: "x" }),
    );
    await arm.gravar(
      "p.sessao",
      JSON.stringify({ tokenAcesso: "A", tokenRenovacao: "R", expiraEm: 0, usuario }),
    );
    const c = new ClienteApi({
      armazenamento: arm,
      prefixo: "p",
      servidorPadrao: "http://s",
      fetch: f,
      agora: () => 0,
    });
    await c.carregar();
    await expect(c.chamar(endpoints.listarAreas)).rejects.toBeInstanceOf(ErroRequisicao);
    expect(c.sessaoAtual).toBeNull();
  });
});
