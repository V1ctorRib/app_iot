import { defineConfig, devices } from "@playwright/test";

const porta = Number(process.env.E2E_PORTA ?? 3100);
const URL_BASE = `http://127.0.0.1:${porta}`;

export default defineConfig({
  testDir: "./specs",
  // Um banco e um broker para todos: os testes rodam um de cada vez, cada um na sua sala.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: URL_BASE,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    // o rastro só é gravado na segunda tentativa, a que interessa para entender a falha
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "app do agente",
      testMatch: /agente|emergencia/,
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "console",
      testMatch: /console|cadastro|web/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: "tsx servidor.ts",
    url: `${URL_BASE}/saude`,
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "pipe",
  },
});
