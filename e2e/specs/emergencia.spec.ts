// Emergência: a tela de alarme abre sozinha para a Segurança e só sai quando alguém assume.
import { expect, test } from "@playwright/test";
import { Botoeira } from "../apoio/botoeira.js";
import { CONTA, entrarNoApp } from "../apoio/contas.js";

test("a emergência abre o alarme na Segurança, e 'Estou indo' assume e responde à botoeira", async ({
  page,
}) => {
  const botoeira = await Botoeira.ligar("sala-06");
  await entrarNoApp(page, CONTA.seguranca);

  await botoeira.chamar("emergencia", "EMERGENCIA", "alta");

  const estouIndo = page.getByRole("button", { name: "Estou indo" });
  await expect(estouIndo).toBeVisible();
  await expect(page.getByText(/Sala 06 · Térreo · bloco B/).first()).toBeVisible();
  await expect(page.getByText(/O alarme toca e vibra até alguém/)).toBeVisible();

  await estouIndo.click();
  await botoeira.esperarResposta("a_caminho");
  await expect(estouIndo).toBeHidden();

  await botoeira.desligar();
});
