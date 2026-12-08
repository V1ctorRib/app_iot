// O tutorial guiado do console (ADR-0010): abre no primeiro acesso, Esc pula e fica lembrado,
// "Rever tutorial" abre de novo, o "?" explica só a tela, e o líder não vê a administração.
import { expect, test } from "@playwright/test";
import { esquecerTutoriais } from "../apoio/banco.js";
import { entrarNoConsole } from "../apoio/contas.js";
import { percorrerTutorial } from "../apoio/tutorial.js";

const LIDER = "lider.manutencao@demo.local";

test("o tutorial do console abre no primeiro acesso, Esc pula, e o menu abre de novo", async ({
  page,
}) => {
  await esquecerTutoriais(LIDER);
  await entrarNoConsole(page, LIDER, { comTutorial: true });

  const dialogo = page.getByRole("dialog");
  await expect(
    dialogo.getByRole("heading", { name: "Bem-vindo ao console da Botoeira" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();

  await page.reload();
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
  await expect(dialogo).toBeHidden();

  await page.getByRole("button", { name: "Rever tutorial" }).click();
  await expect(
    dialogo.getByRole("heading", { name: "Bem-vindo ao console da Botoeira" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // o "?" do topo explica só a tela aberta
  await page.goto("/console/agora");
  await page.getByRole("button", { name: "Como usar a tela Agora" }).click();
  await expect(dialogo.getByRole("heading", { name: "Agora: a operação ao vivo" })).toBeVisible();
  await expect(dialogo.getByText(/Parte \d+ de/)).toBeHidden();
  await dialogo.getByRole("button", { name: "Fechar" }).click();
  await expect(dialogo).toBeHidden();
});

test("o líder percorre o tutorial das telas dele, sem a administração", async ({ page }) => {
  await esquecerTutoriais(LIDER);
  await entrarNoConsole(page, LIDER, { comTutorial: true });

  const titulos = await percorrerTutorial(page);
  expect(titulos).toEqual(
    expect.arrayContaining([
      "Agora: a operação ao vivo",
      "Avisos: o que precisa de uma pessoa",
      "Pessoas e aprovações",
      "Quando quiser, reveja",
    ]),
  );
  for (const deAdmin of [
    "Auditoria: quem mudou o quê",
    "Rotas: quem recebe cada pedido",
    "Saúde do sistema",
    "Acessos e sessões",
  ])
    expect(titulos).not.toContain(deAdmin);
});
