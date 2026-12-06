// Percorrer o tutorial guiado (app ou console) até o fim, anotando o título de cada passo.
import { expect, type Page } from "@playwright/test";

/**
 * O cartão do tutorial: o diálogo com o título do passo como nome. (No app web, o Modal do
 * react-native-web também cria um role="dialog", sem nome, em volta.)
 */
export const cartaoDoTutorial = (page: Page) => page.locator('[role="dialog"][aria-label]');

/** Avança com "Próximo" até "Concluir" e devolve os títulos que apareceram. */
export async function percorrerTutorial(page: Page, maximo = 30): Promise<string[]> {
  const dialogo = cartaoDoTutorial(page);
  const titulos: string[] = [];
  for (let i = 0; i < maximo; i++) {
    await expect(dialogo).toBeVisible();
    const titulo = (await dialogo.getAttribute("aria-label")) ?? "";
    titulos.push(titulo);
    const concluir = dialogo.getByRole("button", { name: "Concluir", exact: true });
    if (await concluir.isVisible()) {
      await concluir.click();
      await expect(dialogo).toBeHidden();
      return titulos;
    }
    await dialogo.getByRole("button", { name: "Próximo", exact: true }).click();
    // o passo seguinte pode estar esperando a tela abrir
    await expect.poll(() => dialogo.getAttribute("aria-label")).not.toBe(titulo);
  }
  throw new Error(`O tutorial não terminou em ${maximo} passos: ${titulos.join(" → ")}`);
}
