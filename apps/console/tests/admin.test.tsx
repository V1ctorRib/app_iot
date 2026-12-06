import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { agora } from "./dados";
import { abrir } from "./renderizar";
import { API, entrarComo, eu, receber, responder, servidor } from "./servidor";

const pendente = {
  usuario: { id: "u-novo", nome: "Juliana Santos", email: "juliana@teste.local" },
  areaSolicitada: { id: "a-lim", codigo: "limpeza", nome: "Limpeza" },
  solicitadoEm: new Date().toISOString(),
};

describe("Pessoas", () => {
  it("o líder vê só as aprovações e aprova com a área pedida", async () => {
    entrarComo(eu("lider"));
    responder("/operacao/agora", agora());
    responder("/aprovacoes", [pendente]);
    const lista = responder("/admin/usuarios", []);
    const corpos = receber("post", "/aprovacoes/u-novo/aprovar", {
      id: "u-novo",
      nome: "Juliana Santos",
      email: "juliana@teste.local",
      perfil: "agente",
      ativo: true,
      areas: [],
    });
    await abrir("/pessoas");

    const painel = await screen.findByRole("region", { name: "Aguardando aprovação" });
    expect(within(painel).getByText("Juliana Santos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Convidar pessoa" })).not.toBeInTheDocument();
    await userEvent.click(within(painel).getByRole("button", { name: "Aprovar como agente" }));
    await vi.waitFor(() => expect(corpos).toEqual([{}]));
    expect(lista).toHaveLength(0);
  });

  it("o líder não escolhe o perfil de líder ao ajustar a aprovação", async () => {
    entrarComo(eu("lider"));
    responder("/operacao/agora", agora());
    responder("/aprovacoes", [pendente]);
    await abrir("/pessoas");
    await userEvent.click(await screen.findByRole("button", { name: "Ajustar" }));
    const gaveta = within(screen.getByRole("dialog"));
    // só as áreas do escopo dele
    expect(gaveta.getByRole("checkbox", { name: "Limpeza" })).toBeChecked();
    expect(gaveta.queryByRole("checkbox", { name: "Segurança" })).not.toBeInTheDocument();
    expect(gaveta.queryByRole("combobox", { name: "Perfil" })).not.toBeInTheDocument();
  });

  it("o administrador convida e recebe o link para mandar", async () => {
    entrarComo(eu("administrador"));
    responder("/operacao/agora", agora());
    responder("/admin/usuarios", []);
    const corpos = receber("post", "/admin/usuarios", {
      usuario: {
        id: "u-x",
        nome: "Rafael",
        email: "rafael@teste.local",
        perfil: "agente",
        ativo: true,
        areas: [],
        aprovacao: "aprovado",
        situacao: "convidado",
        areaSolicitada: null,
        ultimoAcessoEm: null,
        criadoEm: new Date().toISOString(),
        bloqueadoAte: null,
      },
      convite: {
        token: "t".repeat(30),
        expiraEm: new Date().toISOString(),
        caminho: "/console/convite?token=abc",
      },
    });
    await abrir("/pessoas");
    await userEvent.click(await screen.findByRole("button", { name: "Convidar pessoa" }));
    const gaveta = within(screen.getByRole("dialog"));
    await userEvent.type(gaveta.getByRole("textbox", { name: "Nome" }), "Rafael");
    await userEvent.type(gaveta.getByRole("textbox", { name: "E-mail" }), "rafael@teste.local");
    await userEvent.click(gaveta.getByRole("checkbox", { name: "Segurança" }));
    await userEvent.click(gaveta.getByRole("button", { name: "Gerar convite" }));

    const link = await gaveta.findByRole("textbox", { name: "Link do convite" });
    expect(link).toHaveValue(`${window.location.origin}/console/convite?token=abc`);
    expect(corpos).toEqual([
      { nome: "Rafael", email: "rafael@teste.local", perfil: "agente", areaIds: ["a-seg"] },
    ]);
  });
});

const entrada = (chave: string, valor: unknown, origem = "global") => ({
  chave,
  valor,
  origem,
  atualizadoEm: null,
  atualizadoPor: null,
});
const configuracoes = {
  globais: [entrada("metas", { respostaMin: 10, atendimentoMin: null })],
  areas: [
    {
      areaId: "a-lim",
      entradas: [entrada("metas", { respostaMin: 10, atendimentoMin: null }, "global")],
    },
  ],
};

describe("Configurações", () => {
  it("guarda a mudança no rascunho e salva com a área e o motivo", async () => {
    entrarComo(eu("administrador"));
    responder("/operacao/agora", agora());
    responder("/configuracoes", configuracoes);
    const corpos = receber("put", "/admin/configuracoes/metas", entrada("metas", {}, "area"));
    await abrir("/configuracoes");

    const campo = await screen.findByRole("spinbutton", { name: "Meta de resposta: Limpeza" });
    await userEvent.clear(campo);
    await userEvent.type(campo, "7");
    const barra = within(screen.getByRole("region", { name: "Mudanças não salvas" }));
    expect(barra.getByText(/1 mudança não salva: metas da Limpeza/)).toBeInTheDocument();
    await userEvent.type(barra.getByRole("textbox", { name: "Motivo da mudança" }), "Piloto");
    await userEvent.click(barra.getByRole("button", { name: "Salvar" }));

    await vi.waitFor(() =>
      expect(corpos).toEqual([
        { areaId: "a-lim", valor: { respostaMin: 7, atendimentoMin: null }, motivo: "Piloto" },
      ]),
    );
    expect(screen.queryByRole("region", { name: "Mudanças não salvas" })).not.toBeInTheDocument();
  });

  it("o líder vê as configurações sem poder mudar", async () => {
    entrarComo(eu("lider"));
    responder("/operacao/agora", agora());
    responder("/configuracoes", configuracoes);
    await abrir("/configuracoes");
    expect(
      await screen.findByRole("spinbutton", { name: "Meta de resposta: Limpeza" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Você vê as configurações. Só o administrador muda."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Áreas" })).not.toBeInTheDocument();
  });
});

describe("Auditoria", () => {
  it("desfaz com o motivo, criando uma entrada nova", async () => {
    entrarComo(eu("administrador"));
    responder("/operacao/agora", agora());
    responder("/admin/usuarios", []);
    const registro = {
      id: "41",
      criadoEm: new Date().toISOString(),
      ator: { id: "u-a", nome: "Gabriela Pires", perfil: "administrador" },
      acao: "config.alterar",
      recurso: "configuracao",
      recursoId: "metas:a-lim",
      antes: { respostaMin: 10, atendimentoMin: null },
      depois: { respostaMin: 8, atendimentoMin: null },
      motivo: "Teste",
      ip: null,
      loteId: null,
      desfazId: null,
      desfeitaPor: null,
      reversivel: true,
    };
    responder("/admin/auditoria", [registro]);
    const corpos = receber("post", "/admin/auditoria/41/desfazer", {
      ...registro,
      id: "42",
      desfazId: "41",
      reversivel: false,
    });
    await abrir("/auditoria");

    await userEvent.click(
      await screen.findByRole("button", { name: /Gabriela Pires mudou metas da Limpeza/ }),
    );
    const detalhe = within(screen.getByRole("complementary", { name: "Detalhe da mudança" }));
    expect(detalhe.getByText("respostaMin: 10")).toBeInTheDocument();
    expect(detalhe.getByText("respostaMin: 8")).toBeInTheDocument();
    await userEvent.type(detalhe.getByRole("textbox", { name: "Por que desfazer" }), "Errado");
    await userEvent.click(detalhe.getByRole("button", { name: "Desfazer com nova mudança" }));
    expect(await detalhe.findByText("Desfeita. A entrada nova é a #42.")).toBeInTheDocument();
    expect(corpos).toEqual([{ motivo: "Errado" }]);
  });
});

describe("Painel de parede", () => {
  it("pareia com o código e mostra os chamados sem nome de pessoa", async () => {
    const painel = eu("painel");
    servidor.use(
      http.post(`${API}/auth/painel`, async ({ request }) => {
        expect(await request.json()).toEqual({ codigo: "ABC123" });
        return HttpResponse.json({
          tokenAcesso: "A",
          tokenRenovacao: "R",
          expiraEmSegundos: 3600,
          usuario: painel,
          permissoes: ["painel.ver"],
        });
      }),
      http.get(`${API}/auth/eu`, () => HttpResponse.json(painel)),
    );
    responder("/painel/estado", {
      agora: new Date().toISOString(),
      botoeiras: { online: 11, total: 12 },
      aguardando: [
        {
          id: "c1",
          sala: { nome: "Sala 03", andar: "Térreo", bloco: null },
          pedido: "limpeza",
          descricao: "Limpeza da sala",
          prioridade: "normal",
          status: "aguardando",
          areas: ["Limpeza"],
          recebidoEm: new Date(Date.now() - 14 * 60_000).toISOString(),
          assumidoEm: null,
          metaRespostaSeg: 600,
        },
      ],
      aCaminho: [],
      hoje: { atendidos: 38, dentroDaMetaPct: 87 },
      emServico: [{ area: "Limpeza", pessoas: 2 }],
    });
    await abrir("/painel");

    await userEvent.type(await screen.findByRole("textbox", { name: "Código" }), "ABC123");
    await userEvent.click(screen.getByRole("button", { name: "Parear esta tela" }));

    const aguardando = within(await screen.findByRole("region", { name: "Aguardando" }));
    expect(aguardando.getByText("Sala 03")).toBeInTheDocument();
    expect(aguardando.getByText("14 min")).toBeInTheDocument();
    expect(screen.getByText("11 de 12 botoeiras online")).toBeInTheDocument();
    expect(screen.getByText("87%")).toBeInTheDocument();
    expect(localStorage.getItem("botoeira.console.sessao")).toContain('"tokenAcesso":"A"');
  });
});
