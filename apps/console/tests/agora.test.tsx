import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { agora, chamado } from "./dados";
import { abrir } from "./renderizar";
import { entrarComo, eu, responder } from "./servidor";

describe("Agora", () => {
  it("mostra a emergência, os contadores e o quadro em três colunas", async () => {
    entrarComo(eu("gestor"));
    const emergencia = chamado({
      prioridade: "alta",
      descricao: "Emergência",
      sala: { id: "s5", codigo: "sala-05", nome: "Sala 05", andar: "Térreo", bloco: null },
      areas: [{ id: "a-seg", codigo: "seguranca", nome: "Segurança" }],
      haMin: 1,
    });
    const atrasado = chamado({ haMin: 12 });
    const caminho = chamado({
      status: "a_caminho",
      assumidoEm: new Date().toISOString(),
      assumidoPor: { id: "u1", nome: "Bruno Lima" },
    });
    responder(
      "/operacao/agora",
      agora({
        emergencias: [emergencia],
        aguardando: [emergencia, atrasado],
        aCaminho: [caminho],
        contadores: {
          ...agora().contadores,
          aguardando: 2,
          acimaDaMeta: 1,
          aCaminho: 1,
          dentroDaMetaHojePct: 92.5,
          respostaMedianaHojeSeg: 240,
          emServico: 3,
        },
        equipe: [
          {
            area: { id: "a-seg", codigo: "seguranca", nome: "Segurança" },
            emServico: [
              { id: "x", nome: "X", desde: new Date().toISOString() },
              { id: "y", nome: "Y", desde: new Date().toISOString() },
            ],
            foraDeServico: 1,
          },
          {
            area: { id: "a-lim", codigo: "limpeza", nome: "Limpeza" },
            emServico: [{ id: "z", nome: "Z", desde: new Date().toISOString() }],
            foraDeServico: 2,
          },
        ],
      }),
    );
    await abrir("/agora");

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Emergência na Sala 05 · Térreo");
    expect(alerta).toHaveTextContent("ninguém assumiu · 2 pessoas em serviço receberam o alarme");

    expect(screen.getByText("1 acima da meta")).toBeInTheDocument();
    expect(screen.getByText("93% dentro da meta")).toBeInTheDocument();
    expect(screen.getByText("4 min")).toBeInTheDocument();
    expect(screen.getByText("Limpeza com 1 pessoa")).toBeInTheDocument();

    const aguardando = within(screen.getByRole("region", { name: "Aguardando" }));
    expect(aguardando.getByText("Acima da meta de 10 min")).toBeInTheDocument();
    expect(aguardando.getByText("12 min")).toBeInTheDocument();
    const aCaminho = within(screen.getByRole("region", { name: "A caminho" }));
    expect(aCaminho.getByText("Bruno Lima")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Concluídos hoje" })).getByText(
        "Nenhum concluído ainda",
      ),
    ).toBeInTheDocument();
  });

  it("o filtro de área vai para o servidor", async () => {
    entrarComo(eu("gestor"));
    const pedidos = responder("/operacao/agora", agora());
    await abrir("/agora");
    await userEvent.click(await screen.findByRole("radio", { name: "Limpeza" }));
    await screen.findByRole("radio", { name: "Limpeza", checked: true });
    await vi.waitFor(() => expect(pedidos.at(-1)?.searchParams.get("areaIds")).toBe("a-lim"));
  });
});
