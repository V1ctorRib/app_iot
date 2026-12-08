// O tutorial guiado do console (ADR-0010): abre no primeiro acesso, pula, revê, e cada perfil só
// vê os capítulos das telas que pode abrir.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Permissao } from "@botoeira/contrato";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GRUPOS } from "../src/casco/Casco";
import { posicionar } from "../src/tutorial/Tutorial";
import { alvoDoMenu, ROTEIRO, roteiroPara, VERSAO_TUTORIAL_CONSOLE } from "../src/tutorial/roteiro";
import { agora } from "./dados";
import { abrir } from "./renderizar";
import { entrarComo, eu, receber, responder } from "./servidor";

const podeDo = (perfil: Parameters<typeof eu>[0]) => {
  const ps = new Set(eu(perfil).permissoes);
  return (p: Permissao) => ps.has(p);
};
const capitulos = (perfil: Parameters<typeof eu>[0]) =>
  roteiroPara(podeDo(perfil)).map((c) => c.id);

describe("roteiro do tutorial", () => {
  it("cada perfil vê só os capítulos das telas que pode abrir", () => {
    expect(capitulos("lider")).toEqual([
      "boas-vindas",
      "agora",
      "salas",
      "avisos",
      "historico",
      "analise",
      "pessoas",
      "configuracoes",
      "fim",
    ]);
    const gestor = capitulos("gestor");
    expect(gestor).toContain("saude");
    expect(gestor).not.toContain("pessoas");
    expect(gestor).not.toContain("auditoria");
    expect(capitulos("administrador")).toEqual(ROTEIRO.map((c) => c.id));
  });

  it("os passos que pedem uma permissão saem para quem não tem", () => {
    const config = (perfil: Parameters<typeof eu>[0]) =>
      roteiroPara(podeDo(perfil))
        .find((c) => c.id === "configuracoes")!
        .passos.map((p) => p.titulo);
    expect(config("lider")).not.toContain("Toda mudança pede um motivo");
    expect(config("administrador")).toContain("Toda mudança pede um motivo");
    const fim = roteiroPara(podeDo("lider")).find((c) => c.id === "fim")!;
    expect(fim.passos.map((p) => p.alvo)).toEqual(["rever-tutorial"]);
  });

  it("todo alvo do roteiro existe no console", () => {
    const fontes: string[] = [];
    const ler = (pasta: string) => {
      for (const nome of readdirSync(pasta)) {
        const caminho = join(pasta, nome);
        if (statSync(caminho).isDirectory()) ler(caminho);
        else if (caminho.endsWith(".tsx")) fontes.push(readFileSync(caminho, "utf8"));
      }
    };
    ler(join(__dirname, "../src"));
    const marcados = new Set(
      fontes.flatMap((f) => [...f.matchAll(/data-tutorial="([^"]+)"/g)].map((m) => m[1]!)),
    );
    for (const g of GRUPOS) for (const i of g.itens) marcados.add(alvoDoMenu(i.para));
    const faltando = ROTEIRO.flatMap((c) => c.passos)
      .map((p) => p.alvo)
      .filter((a): a is string => !!a && !marcados.has(a));
    expect(faltando).toEqual([]);
  });

  it("todo capítulo com tela aponta para uma tela do menu", () => {
    const telas = new Set(GRUPOS.flatMap((g) => g.itens.map((i) => i.para)));
    for (const c of ROTEIRO) if (c.tela) expect(telas).toContain(c.tela);
  });
});

describe("posição do cartão", () => {
  const tela = { largura: 1440, altura: 900 };
  const cartao = { largura: 340, altura: 200 };

  it("fica do lado pedido quando cabe", () => {
    const p = posicionar({ x: 20, y: 100, largura: 200, altura: 36 }, cartao, tela, "direita");
    expect(p.x).toBe(20 + 200 + 22);
  });

  it("vira para o outro lado quando não cabe", () => {
    const p = posicionar({ x: 1200, y: 100, largura: 200, altura: 36 }, cartao, tela, "direita");
    expect(p.x).toBe(1200 - 22 - 340);
  });

  it("sem alvo, fica no meio da tela", () => {
    expect(posicionar(null, cartao, tela)).toEqual({ x: 550, y: 350 });
  });
});

describe("tutorial no console", () => {
  const dialogo = () => screen.findByRole("dialog");

  it("abre sozinho no primeiro acesso, e pular fica registrado no servidor", async () => {
    entrarComo(eu("gestor", { tutoriais: [] }));
    responder("/operacao/agora", agora());
    const corpos = receber("post", "/eu/tutoriais/console", {
      id: "console",
      versao: VERSAO_TUTORIAL_CONSOLE,
      pulado: true,
      vistoEm: "2026-12-06T12:00:00Z",
    });
    await abrir("/");
    const d = await dialogo();
    expect(
      within(d).getByRole("heading", { name: "Bem-vindo ao console da Botoeira" }),
    ).toBeInTheDocument();
    expect(within(d).getByText(/Parte 1 de \d+ · Boas-vindas/)).toBeInTheDocument();

    fireEvent.click(within(d).getByRole("button", { name: "Próximo" }));
    expect(
      await screen.findByRole("heading", { name: "O menu mostra o que é seu" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(corpos).toEqual([{ versao: VERSAO_TUTORIAL_CONSOLE, pulado: true }]),
    );
  });

  it("quem já viu não vê de novo, mas pode rever pelo menu", async () => {
    entrarComo(eu("gestor"));
    responder("/operacao/agora", agora());
    await abrir("/");
    const rever = await screen.findByRole("button", { name: "Rever tutorial" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(rever);
    expect(
      await screen.findByRole("heading", { name: "Bem-vindo ao console da Botoeira" }),
    ).toBeInTheDocument();
  });

  it("o ? do topo explica só a tela aberta, sem marcar o tutorial", async () => {
    entrarComo(eu("gestor"));
    responder("/operacao/agora", agora());
    const corpos = receber("post", "/eu/tutoriais/console");
    await abrir("/agora");
    fireEvent.click(await screen.findByRole("button", { name: "Como usar a tela Agora" }));
    const d = await dialogo();
    expect(
      within(d).getByRole("heading", { name: "Agora: a operação ao vivo" }),
    ).toBeInTheDocument();
    expect(within(d).queryByText(/Parte/)).toBeNull();
    fireEvent.click(within(d).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(corpos).toEqual([]);
  });

  it("o líder não vê os capítulos da administração", async () => {
    entrarComo(eu("lider", { tutoriais: [] }));
    responder("/operacao/agora", agora());
    await abrir("/");
    const d = await dialogo();
    expect(within(d).getByText("Parte 1 de 9 · Boas-vindas")).toBeInTheDocument();
  });
});
