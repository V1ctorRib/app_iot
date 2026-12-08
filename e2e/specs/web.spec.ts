// O backend serve os dois builds na mesma origem, e as telas usam os tokens e as fontes da Base Nuvem.
import { cores } from "@botoeira/design-system/nativo";
import { expect, test } from "@playwright/test";

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

test("a raiz leva ao console, e /app e /console servem cada um o seu build", async ({
  request,
}) => {
  const raiz = await request.get("/", { maxRedirects: 0 });
  expect(raiz.status()).toBe(302);
  expect(raiz.headers().location).toBe("/console/");
  // as rotas internas de cada SPA devolvem o index.html do seu build
  expect(await (await request.get("/app/fila")).text()).toContain(
    "<title>Botoeira Hub Goiás</title>",
  );
  expect(await (await request.get("/console/agora")).text()).toContain(
    "<title>Botoeira · Console</title>",
  );
});

test("o console usa a Figtree e as cores dos tokens", async ({ page }) => {
  await page.goto("/console/entrar");
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  const estilo = await page.evaluate(async () => {
    await document.fonts.ready;
    const b = getComputedStyle(document.body);
    return {
      fonte: b.fontFamily,
      fundo: b.backgroundColor,
      carregada: document.fonts.check("16px Figtree"),
    };
  });
  expect(estilo.fonte).toContain("Figtree");
  expect(estilo.carregada).toBe(true);
  expect([rgb(cores.claro.canvas), rgb(cores.claro.surface)]).toContain(estilo.fundo);
});

test("o app carrega as fontes de dentro do node_modules/.pnpm, sem cair no index.html", async ({
  page,
}) => {
  const fontes: { url: string; status: number; tipo: string }[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith(".ttf"))
      fontes.push({ url: r.url(), status: r.status(), tipo: r.headers()["content-type"] ?? "" });
  });
  await page.goto("/app/login");
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  await expect.poll(() => fontes.length).toBeGreaterThan(0);
  for (const f of fontes) {
    expect(f.status, f.url).toBe(200);
    expect(f.tipo, f.url).not.toContain("text/html");
  }
  expect(await page.evaluate(() => document.fonts.check("16px Figtree_500Medium"))).toBe(true);
});
