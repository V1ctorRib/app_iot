// Sobe a API para os testes de ponta a ponta (o Playwright chama este arquivo no webServer):
//  1. recria do zero o banco E2E_DATABASE_URL, que precisa terminar em _teste;
//  2. roda o seed de demonstração (as contas de demo.local, salas, rotas e histórico);
//  3. sobe a API compilada (apps/api/dist) na porta E2E_PORTA, servindo /app e /console, ligada
//     ao broker do teste. Quem publica como botoeira é o teste; o app nunca fala MQTT.
import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const aqui = dirname(fileURLToPath(import.meta.url));
const URL_BANCO =
  process.env.E2E_DATABASE_URL ?? "postgres://botoeira:botoeira@localhost:5433/botoeira_e2e_teste";

const url = new URL(URL_BANCO);
const banco = decodeURIComponent(url.pathname.slice(1));
// A mesma trava dos testes de integração: o banco é apagado, então só um banco de teste.
if (!/^[a-z0-9_]+_teste$/.test(banco)) {
  console.error(
    `E2E_DATABASE_URL precisa apontar para um banco terminado em _teste (veio "${banco}").`,
  );
  process.exit(1);
}

const admin = new URL(url);
admin.pathname = "/postgres";
const cliente = new pg.Client({ connectionString: admin.toString() });
await cliente.connect();
await cliente.query(`DROP DATABASE IF EXISTS ${banco} WITH (FORCE)`);
await cliente.query(`CREATE DATABASE ${banco}`);
await cliente.end();

Object.assign(process.env, {
  APP_ENV: "local",
  DATABASE_URL: URL_BANCO,
  JWT_SEGREDO: randomBytes(32).toString("hex"),
  PORTA: process.env.E2E_PORTA ?? "3100",
  HOST: "127.0.0.1",
  CORS_ORIGENS: "*",
  MQTT_URL: process.env.E2E_MQTT_URL ?? "mqtt://127.0.0.1:18830",
  MQTT_RAIZ: "e2e/botoeira",
  PUSH_HABILITADO: "false",
  CADASTRO_ABERTO: "true",
  CADASTRO_DOMINIOS: "",
  ADMIN_EMAIL: "",
  ADMIN_SENHA: "",
});

// O seed é um script com await no topo: o import só termina quando ele termina.
await import(resolve(aqui, "../apps/api/scripts/seed-demo.ts"));
await import(resolve(aqui, "../apps/api/dist/main.js"));
