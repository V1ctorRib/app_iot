// Entradas pelo app e pelo console com as contas do seed de demonstração (apps/api/scripts/seed-demo.ts).
import { expect, type APIRequestContext, type Page } from "@playwright/test";

/** Senha padrão do seed de demonstração; só existe no banco de teste. */
export const SENHA = "Demo@2026";

export const CONTA = {
  admin: "admin@demo.local",
  gestor: "gestor@demo.local",
  liderLimpeza: "lider.limpeza@demo.local",
  limpeza: "limpeza@demo.local",
  seguranca: "seguranca@demo.local",
  ti: "ti@demo.local",
  painel: "painel@demo.local",
} as const;

/**
 * Marca os dois tutoriais como vistos pela API, para o tutorial do primeiro acesso não ficar na
 * frente dos fluxos. Só o teste do tutorial entra sem isso.
 */
export async function pularTutoriais(request: APIRequestContext, email: string) {
  const t = await token(request, email);
  for (const id of ["app", "console"])
    expect(
      (
        await request.post(`/eu/tutoriais/${id}`, {
          ...comToken(t),
          data: { versao: 1000, pulado: true },
        })
      ).ok(),
    ).toBeTruthy();
}

interface Opcoes {
  /** Entra como no primeiro acesso, com o tutorial guiado. */
  comTutorial?: boolean;
}

/** Entra no app do agente (build web em /app) pela tela de login. */
export async function entrarNoApp(page: Page, email: string, { comTutorial }: Opcoes = {}) {
  if (!comTutorial) await pularTutoriais(page.request, email);
  await page.goto("/app/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(SENHA);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/fila/);
}

/** Entra no console (/console) pela tela de entrada. */
export async function entrarNoConsole(page: Page, email: string, { comTutorial }: Opcoes = {}) {
  if (!comTutorial) await pularTutoriais(page.request, email);
  await page.goto("/console/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
}

/** Token de acesso pela API, para conferir o que o servidor responde sem passar pela tela. */
export async function token(request: APIRequestContext, email: string): Promise<string> {
  const r = await request.post("/auth/login", { data: { email, senha: SENHA } });
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { tokenAcesso: string }).tokenAcesso;
}

export const comToken = (t: string) => ({ headers: { authorization: `Bearer ${t}` } });

/**
 * Tira a pessoa de serviço pela API. O seed abre o turno de hoje dos agentes quando roda em dia
 * útil, das 8h às 17h de Brasília; fora disso, todo mundo começa fora. Quem depende de começar
 * fora chama isto, para o teste não depender da hora em que roda.
 */
export async function deixarForaDeServico(request: APIRequestContext, email: string) {
  const r = await request.post("/eu/turno", {
    ...comToken(await token(request, email)),
    data: { emServico: false },
  });
  expect(r.ok()).toBeTruthy();
  expect(((await r.json()) as { emServico: boolean }).emServico).toBe(false);
}
