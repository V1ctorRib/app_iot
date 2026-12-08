// Console (/console): operação em tempo real, mudança de configuração desfeita pela auditoria
// e o painel de parede, que nunca mostra o nome de ninguém.
import { expect, test } from "@playwright/test";
import { Botoeira } from "../apoio/botoeira.js";
import { CONTA, comToken, entrarNoConsole, token } from "../apoio/contas.js";

test("o Agora mostra o chamado da botoeira na hora, sem recarregar", async ({ page }) => {
  const botoeira = await Botoeira.ligar("sala-09");
  await entrarNoConsole(page, CONTA.gestor);
  await page.goto("/console/agora");
  await expect(page.getByRole("heading", { name: "Agora" })).toBeVisible();

  await botoeira.chamar("manut_luz", "Manut.: iluminacao");
  await expect(page.getByText(/Sala 09 · 1º andar · Bloco A/).first()).toBeVisible();
  await expect(page.getByText("Manut.: iluminacao").first()).toBeVisible();

  await botoeira.desligar();
});

test("mudar a meta da Limpeza e desfazer pela auditoria, com o motivo registrado", async ({
  page,
}) => {
  await entrarNoConsole(page, CONTA.admin);
  await page.goto("/console/configuracoes");

  const meta = page.getByLabel("Meta de resposta: Limpeza");
  await expect(meta).toHaveValue("10");
  await meta.fill("7");
  await page.getByLabel("Motivo da mudança").fill("teste e2e da meta");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Próprio da área").first()).toBeVisible();

  await page.goto("/console/auditoria");
  await page.getByLabel("Buscar").fill("teste e2e da meta");
  await page
    .getByRole("button", { name: /Alberto Administrador/ })
    .first()
    .click();
  await expect(page.getByText("“teste e2e da meta”")).toBeVisible();
  await page.getByLabel("Por que desfazer").fill("voltar ao valor geral");
  await page.getByRole("button", { name: "Desfazer com nova mudança" }).click();
  await expect(page.getByText(/Desfeita\. A entrada nova é a #/)).toBeVisible();

  await page.goto("/console/configuracoes");
  await expect(page.getByLabel("Meta de resposta: Limpeza")).toHaveValue("10");
});

test("o painel de parede entra por código e não mostra o nome de ninguém", async ({
  page,
  request,
}) => {
  // O administrador gera o código de pareamento (no console, na ficha do painel)
  const doAdmin = await token(request, CONTA.admin);
  const pessoas = (await (await request.get("/admin/usuarios", comToken(doAdmin))).json()) as {
    id: string;
    email: string;
    nome: string;
  }[];
  const painel = pessoas.find((p) => p.email === CONTA.painel)!;
  const r = await request.post(`/admin/usuarios/${painel.id}/codigo-painel`, comToken(doAdmin));
  const { codigo } = (await r.json()) as { codigo: string };

  await page.goto("/console/painel");
  await page.getByLabel("Código").fill(codigo);
  await page.getByRole("button", { name: "Parear esta tela" }).click();
  // Os chamados abertos dos testes anteriores e do seed aparecem, com sala e pedido
  await expect(page.getByRole("region", { name: "Aguardando" })).toBeVisible();
  await expect(page.getByText(/botoeiras online/)).toBeVisible();

  const texto = await page.locator("body").innerText();
  for (const p of pessoas.filter((x) => x.email !== CONTA.painel)) {
    expect(texto, `o painel mostrou "${p.nome}"`).not.toContain(p.nome);
    expect(texto).not.toContain(p.nome.split(" ")[0]!);
  }
});

test("pedido sem rota vira aviso para a Gestão, que resolve pelo console", async ({ page }) => {
  const botoeira = await Botoeira.ligar("sala-02");
  await botoeira.chamar("e2e_sem_rota", "Pedido sem rota");

  await entrarNoConsole(page, CONTA.gestor);
  await page.goto("/console/avisos");
  const aviso = page.locator(".card", { hasText: 'Pedido "e2e_sem_rota" de Sala 02' });
  await expect(aviso.getByText("Rota não cadastrada")).toBeVisible();

  await aviso.getByRole("button", { name: "Resolvido", exact: true }).click();
  await page.getByLabel("O que foi feito (opcional)").fill("rota cadastrada no teste e2e");
  await page.locator("form").getByRole("button", { name: "Resolvido" }).click();
  await expect(aviso).toBeHidden();

  await botoeira.desligar();
});

test("a análise mostra os achados do histórico, e o histórico exporta CSV", async ({ page }) => {
  await entrarNoConsole(page, CONTA.gestor);
  await page.goto("/console/analise");
  const achados = page.getByRole("region", { name: "Achados automáticos" });
  await expect(achados).toBeVisible();
  await expect(achados.locator(".card, article, a, div").first()).toBeVisible();

  await page.goto("/console/historico");
  const baixando = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  const arquivo = await baixando;
  expect(arquivo.suggestedFilename()).toMatch(/^chamados-.*\.csv$/);
});
