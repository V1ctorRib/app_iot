// App do agente (web em /app, no tamanho de um celular): a botoeira chama, a área vê na hora,
// vai, conclui com observação, e a botoeira recebe as respostas. E quem é de outra área não vê.
import { expect, test } from "@playwright/test";
import { Botoeira } from "../apoio/botoeira.js";
import { CONTA, comToken, deixarForaDeServico, entrarNoApp, token } from "../apoio/contas.js";

test("a Limpeza vê o chamado na hora, vai, conclui com observação e a botoeira recebe as respostas", async ({
  page,
}) => {
  const botoeira = await Botoeira.ligar("sala-05");
  // Começa fora de serviço em qualquer horário: no expediente, o seed deixa o turno de hoje aberto
  await deixarForaDeServico(page.request, CONTA.limpeza);
  await entrarNoApp(page, CONTA.limpeza);

  // Em serviço: a faixa da fila liga o turno
  await page.getByRole("link", { name: "Entrar em serviço" }).click();
  await expect(page.getByRole("button", { name: /^Em serviço/ })).toBeVisible();

  await botoeira.chamar("limpeza", "Limpeza da sala");

  // Chega pelo WebSocket, sem recarregar a página
  const cartao = page.getByRole("button", { name: /^Sala 05 · Térreo · bloco A, Limpeza da sala/ });
  await expect(cartao).toBeVisible();
  await cartao.getByRole("button", { name: "A caminho" }).click();

  await expect(page).toHaveURL(/\/app\/chamado\//);
  await expect(page.getByText(/Você está a caminho/)).toBeVisible();
  await botoeira.esperarResposta("a_caminho");

  await page.getByRole("button", { name: "Precisa de peça" }).click();
  await page.getByLabel("Observação (opcional)").fill("Faltou papel toalha no suporte");
  await page.getByRole("button", { name: "Concluir", exact: true }).click();

  await expect(page.getByText(/Atendido às/)).toBeVisible();
  await expect(page.getByText("Como foi resolvido")).toBeVisible();
  await expect(page.getByText("precisa de peça")).toBeVisible();
  await expect(page.getByText("Faltou papel toalha no suporte")).toBeVisible();
  await botoeira.esperarResposta("concluido");

  // Meus chamados: entra nos concluídos de hoje
  await page.getByRole("button", { name: "Voltar para a fila" }).click();
  await page.getByRole("tab", { name: "Meus", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /^Sala 05, Limpeza da sala, atendido/ }),
  ).toBeVisible();

  await botoeira.desligar();
});

test("quem é de outra área não vê o chamado: nem na fila, nem pelo endereço, nem pela API", async ({
  page,
  request,
}) => {
  const botoeira = await Botoeira.ligar("sala-07");
  await botoeira.chamar("limpeza", "Limpeza da sala");

  // Pela API, como a Limpeza: o chamado existe
  const daLimpeza = await token(request, CONTA.limpeza);
  let id = "";
  await expect
    .poll(async () => {
      const r = await request.get("/chamados", comToken(daLimpeza));
      const lista = (await r.json()) as { id: string; status: string; sala: { codigo: string } }[];
      id = lista.find((c) => c.sala.codigo === "sala-07" && c.status === "aguardando")?.id ?? "";
      return id;
    })
    .not.toBe("");

  // Como a TI: 404, como se não existisse (o isolamento é do servidor, não da tela)
  const daTi = await token(request, CONTA.ti);
  expect((await request.get(`/chamados/${id}`, comToken(daTi))).status()).toBe(404);

  await entrarNoApp(page, CONTA.ti);
  // A fila da TI carregou (o seed deixa um chamado de TI aberto na Sala 08), e a Sala 07 não está nela
  await expect(
    page.getByRole("button", { name: /^Sala 08 · 1º andar · bloco B, Suporte de TI/ }),
  ).toBeVisible();
  await expect(page.getByText(/^Sala 07/)).toHaveCount(0);

  await page.goto(`/app/chamado/${id}`);
  await expect(page.getByText("Chamado não encontrado")).toBeVisible();

  await botoeira.desligar();
});

test("transferir com motivo: o chamado sai da Limpeza e aparece na Manutenção", async ({
  page,
  request,
}) => {
  const botoeira = await Botoeira.ligar("sala-12");
  await entrarNoApp(page, CONTA.limpeza);
  await botoeira.chamar("limpeza", "Limpeza da sala");

  const cartao = page.getByRole("button", {
    name: /^Sala 12 · 1º andar · bloco B, Limpeza da sala/,
  });
  await cartao.click();
  await expect(page).toHaveURL(/\/app\/chamado\//);
  const id = page.url().split("/").pop()!;

  await page.getByRole("button", { name: "Transferir", exact: true }).click();
  await page.getByRole("button", { name: "Manutenção", exact: true }).click();
  await page.getByLabel("Motivo (opcional)").fill("vazamento na pia, não é limpeza");
  await page.getByRole("button", { name: "Transferir para Manutenção" }).click();

  // A Limpeza perde o acesso na hora; a Manutenção passa a ver
  const daManutencao = await token(request, "manutencao@demo.local");
  await expect
    .poll(async () => (await request.get(`/chamados/${id}`, comToken(daManutencao))).status())
    .toBe(200);
  const daLimpeza = await token(request, CONTA.limpeza);
  expect((await request.get(`/chamados/${id}`, comToken(daLimpeza))).status()).toBe(404);

  await botoeira.desligar();
});
