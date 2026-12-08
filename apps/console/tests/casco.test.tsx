import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { agora } from "./dados";
import { abrir } from "./renderizar";
import { entrarComo, eu, responder } from "./servidor";

const menu = async () => within(await screen.findByRole("navigation", { name: "Menu principal" }));

describe("casco do console", () => {
  it("sem sessão, abre a entrada", async () => {
    await abrir("/agora");
    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });

  it("o gestor vê operação, análise e saúde, sem a administração de pessoas", async () => {
    entrarComo(eu("gestor"));
    responder("/operacao/agora", agora());
    await abrir("/");
    const m = await menu();
    for (const item of ["Agora", "Salas", "Avisos", "Histórico", "Visão geral", "Saúde do sistema"])
      expect(m.getByRole("link", { name: new RegExp(item) })).toBeInTheDocument();
    expect(m.queryByRole("link", { name: /Pessoas/ })).toBeNull();
    expect(m.queryByRole("link", { name: /Auditoria/ })).toBeNull();
    expect(m.getByText("Gestor · todas as áreas")).toBeInTheDocument();
  });

  it("o líder vê as áreas dele e a aprovação de cadastros", async () => {
    entrarComo(eu("lider"));
    responder("/operacao/agora", agora());
    await abrir("/");
    const m = await menu();
    expect(m.getByRole("link", { name: /Pessoas/ })).toBeInTheDocument();
    expect(m.queryByRole("link", { name: /Saúde/ })).toBeNull();
    expect(m.getByText("Líder de área · Limpeza")).toBeInTheDocument();
  });

  it("tela sem permissão volta para a inicial", async () => {
    entrarComo(eu("lider"));
    responder("/operacao/agora", agora());
    const { router } = await abrir("/saude");
    await screen.findByRole("heading", { name: "Agora" });
    expect(router.state.location.pathname).toBe("/agora");
  });

  it("o agente é mandado para o app do celular", async () => {
    entrarComo(eu("agente"));
    await abrir("/");
    expect(
      await screen.findByRole("heading", { name: "Use o app do celular" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir o app" })).toHaveAttribute("href", "/app/");
  });
});
