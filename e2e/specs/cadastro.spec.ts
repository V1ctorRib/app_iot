// Autocadastro: a pessoa cria a conta no app, escolhe a área e espera; a líder da área aprova no
// console; o app passa sozinho para a fila.
import { devices, expect, test } from "@playwright/test";
import { CONTA, SENHA, entrarNoConsole } from "../apoio/contas.js";

test("criar a conta no app, a líder aprova no console e a pessoa chega na fila", async ({
  browser,
  page,
}) => {
  const email = `nova.${Date.now()}@demo.local`;
  const celular = await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR" });
  const app = await celular.newPage();

  await app.goto("/app/login");
  await app.getByRole("button", { name: "Criar uma conta" }).click();
  await app.getByLabel("Nome completo").fill("Nina Nova");
  await app.getByLabel("E-mail").fill(email);
  await app.getByLabel("Senha", { exact: true }).fill(SENHA);
  await app.getByLabel("Confirmar a senha").fill(SENHA);
  await app.getByRole("button", { name: "Criar conta" }).click();

  await expect(app).toHaveURL(/\/app\/boas-vindas/);
  await app.getByLabel("Seu nome").fill("Nina Nova");
  await app.getByRole("radio", { name: /^Limpeza\./ }).click();
  await app.getByRole("button", { name: "Enviar" }).click();
  await expect(app.getByText("Aguardando aprovação")).toBeVisible();

  // A líder da Limpeza vê o pedido em Pessoas e aprova
  await entrarNoConsole(page, CONTA.liderLimpeza);
  await page.goto("/console/pessoas");
  const pedido = page.locator(".card", { hasText: email });
  await expect(pedido).toBeVisible();
  await pedido.getByRole("button", { name: "Aprovar como agente" }).click();
  await expect(pedido).toBeHidden();

  await app.getByRole("button", { name: "Ver de novo agora" }).click();
  await expect(app).toHaveURL(/\/app\/fila/);
  await expect(app.getByText(/Nina/).first()).toBeVisible();

  await celular.close();
});
