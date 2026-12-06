// O build web do agente (/app) e o do console (/console) servidos pela API, na mesma origem.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { App } from "../../src/app/criarApp.js";
import { criarAmbiente, criarAppDeTeste, type Ambiente } from "../ambiente.js";

const pasta = (conteudo: string) => {
  const p = mkdtempSync(join(tmpdir(), "botoeira-web-"));
  writeFileSync(join(p, "index.html"), conteudo);
  writeFileSync(join(p, "app.js"), `// ${conteudo}`);
  // o Expo exporta os assets de pacotes pelo caminho real, que no pnpm passa por node_modules/.pnpm
  const fonte = join(p, "assets", "__node_modules", ".pnpm", "fonte@1", "node_modules", "fonte");
  mkdirSync(fonte, { recursive: true });
  writeFileSync(join(fonte, "Figtree.ttf"), `ttf ${conteudo}`);
  return p;
};

let a: Ambiente;
let app: App;
beforeAll(async () => {
  a = await criarAmbiente();
  app = await criarAppDeTeste(a.db, a.mqtt, a.push, {}, undefined, undefined, {
    pastaWeb: pasta("agente"),
    pastaConsole: pasta("console"),
  });
});
afterAll(async () => {
  await app.http.close();
  await a.app.http.close();
  await a.db.end();
});

const get = (url: string) => app.http.inject({ method: "GET", url });

describe("app e console servidos pela API", () => {
  it("a raiz leva ao console; /app e /console servem cada um o seu build", async () => {
    expect((await get("/")).headers.location).toBe("/console/");
    expect((await get("/console")).headers.location).toBe("/console/");
    expect((await get("/console/")).body).toBe("console");
    expect((await get("/console/app.js")).body).toBe("// console");
    expect((await get("/app/")).body).toBe("agente");
    expect((await get("/app/app.js")).body).toBe("// agente");
  });

  it("as rotas internas de cada SPA devolvem o index.html certo", async () => {
    expect((await get("/console/salas/123")).body).toBe("console");
    expect((await get("/console/painel")).body).toBe("console");
    expect((await get("/app/fila")).body).toBe("agente");
  });

  it("serve os assets de pacotes do pnpm (fontes), que ficam numa pasta com ponto", async () => {
    const r = await get("/app/assets/__node_modules/.pnpm/fonte@1/node_modules/fonte/Figtree.ttf");
    expect(r.statusCode).toBe(200);
    expect(r.body).toBe("ttf agente");
  });

  it("rota de API inexistente continua 404 em JSON", async () => {
    const r = await get("/nao-existe");
    expect(r.statusCode).toBe(404);
    expect(r.json()).toMatchObject({ codigo: "nao_encontrado" });
  });

  it("sem o build do console, a raiz leva ao app", async () => {
    const soApp = await criarAppDeTeste(a.db, a.mqtt, a.push, {}, undefined, undefined, {
      pastaWeb: pasta("agente"),
    });
    expect((await soApp.http.inject({ method: "GET", url: "/" })).headers.location).toBe("/app/");
    expect((await soApp.http.inject({ method: "GET", url: "/console/x" })).statusCode).toBe(404);
    await soApp.http.close();
  });
});
