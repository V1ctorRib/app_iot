// O tutorial guiado do app (ADR-0010): abre no primeiro acesso, "Pular" fecha e fica lembrado no
// servidor, "Rever tutorial" no Perfil abre de novo, e o agente só vê os passos do agente.
import { expect, test } from "@playwright/test";
import { esquecerTutoriais } from "../apoio/banco.js";
import { entrarNoApp } from "../apoio/contas.js";
import { cartaoDoTutorial, percorrerTutorial } from "../apoio/tutorial.js";

const EMAIL = "limpeza2@demo.local";

test("o tutorial do app abre no primeiro acesso, Pular fecha, e o Perfil abre de novo", async ({
  page,
}) => {
  await esquecerTutoriais(EMAIL);
  await entrarNoApp(page, EMAIL, { comTutorial: true });

  const dialogo = cartaoDoTutorial(page);
  await expect(dialogo).toHaveAttribute("aria-label", "Bem-vindo à Botoeira");
  await dialogo.getByRole("button", { name: "Pular o tutorial" }).click();
  await expect(dialogo).toBeHidden();

  // fica lembrado no servidor: recarregar não abre de novo
  await page.reload();
  await expect(page.getByRole("tab", { name: /Abertos/ })).toBeVisible();
  await expect(dialogo).toBeHidden();

  await page.getByRole("tab", { name: "Perfil" }).click();
  await page.getByRole("button", { name: "Rever tutorial" }).click();
  await expect(dialogo).toHaveAttribute("aria-label", "Bem-vindo à Botoeira");
});

test("o agente aprende a atender e a emergência, sem os passos da gestão", async ({ page }) => {
  await esquecerTutoriais(EMAIL);
  await entrarNoApp(page, EMAIL, { comTutorial: true });

  const titulos = await percorrerTutorial(page);
  expect(titulos[0]).toBe("Bem-vindo à Botoeira");
  expect(titulos).toEqual(
    expect.arrayContaining([
      "Em serviço",
      "Toque em A caminho",
      "Emergência toca até alguém assumir",
      "Som, vibração e testes",
    ]),
  );
  // no navegador, o fim lembra de instalar o app (o teste do alarme é só no APK)
  expect(titulos.at(-1)).toBe("Tudo pronto");
  expect(titulos).not.toContain("A gestão fica no console");
  await expect(page).toHaveURL(/\/app\/perfil/);
});
