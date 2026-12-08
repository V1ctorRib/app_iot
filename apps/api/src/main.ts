import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { criarApp } from "./app/criarApp.js";
import { carregarConfig, riscosDaConfiguracao } from "./compartilhado/config.js";
import { criarPool } from "./compartilhado/db.js";
import { migrar } from "./compartilhado/migrar.js";
import { IntegracaoMqtt } from "./integracoes/mqtt/cliente.js";
import { gerarHashSenha } from "./modulos/autenticacao/senhas.js";
import { EnviadorDesligado, EnviadorExpo } from "./modulos/notificacoes/push.js";

// Rede de seguranca: uma promessa sem tratamento vira log, e nao derruba o backend inteiro
// (WebSocket, MQTT e chamados em andamento). Cada caso encontrado deve ganhar o seu .catch.
process.on("unhandledRejection", (motivo) => {
  console.error(
    "promessa rejeitada sem tratamento:",
    motivo instanceof Error ? motivo.stack : motivo,
  );
});

const config = carregarConfig();

// APP_ENV=local e a demonstracao: aceita a configuracao do .env.example, mas nao em silencio.
// Quem copiar o exemplo para um servidor ve no log o que seria recusado no piloto.
const riscos = config.APP_ENV === "local" ? riscosDaConfiguracao(config) : [];
if (riscos.length)
  console.warn(
    `ATENCAO: APP_ENV=local aceita ${riscos.length} configuracao(oes) insegura(s). ` +
      `Use so para demonstracao; no piloto (APP_ENV=piloto) o backend nao sobe assim:\n` +
      riscos.map((r) => `  - ${r}`).join("\n"),
  );
const db = criarPool(config.DATABASE_URL);

await migrar(db, (m) => console.log(m));

// Primeiro administrador (so se ainda nao existe nenhum)
if (config.ADMIN_EMAIL && config.ADMIN_SENHA) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM usuarios WHERE perfil = 'administrador' LIMIT 1`,
  );
  if (!rowCount) {
    await db.query(
      `INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, $2, $3, 'administrador')`,
      [
        config.ADMIN_NOME,
        config.ADMIN_EMAIL.toLowerCase(),
        await gerarHashSenha(config.ADMIN_SENHA),
      ],
    );
    console.log(
      "administrador inicial criado a partir de ADMIN_EMAIL (troque a senha no primeiro acesso)",
    );
  }
}

// eslint-disable-next-line prefer-const -- o criarApp recebe uma funcao que le o mqtt, criado depois dele
let mqtt: IntegracaoMqtt | undefined;
const app = await criarApp({
  config,
  db,
  enviadorPush:
    config.PUSH_HABILITADO === false
      ? new EnviadorDesligado()
      : new EnviadorExpo(config.EXPO_ACCESS_TOKEN),
  publicador: () => mqtt!,
  mqttConectado: () => mqtt?.conectado ?? false,
  // build web do app do agente: pnpm --filter @botoeira/agente build
  pastaWeb: config.WEB_DIR
    ? resolve(config.WEB_DIR)
    : resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "agente", "dist"),
  // build do console: pnpm --filter @botoeira/console build
  pastaConsole: config.CONSOLE_WEB_DIR
    ? resolve(config.CONSOLE_WEB_DIR)
    : resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "console", "dist"),
});

const log = {
  info: (m: string) => app.http.log.info(m),
  warn: (m: string) => app.http.log.warn(m),
  error: (m: string) => app.http.log.error(m),
};
mqtt = new IntegracaoMqtt(config, app.chamados, app.botoeiras, app.avisos, log, (tipo) =>
  app.agendador.registrarEvento(tipo),
);

await app.http.listen({ port: config.PORTA, host: config.HOST });
mqtt.conectar();

// Tarefas periodicas (monitor das botoeiras, escalonamento, achados, retencao): ADR-0007
await app.agendador.registrarEvento("backend_iniciado").catch(() => undefined);
app.agendador.iniciar();

async function encerrar(sinal: string) {
  log.info(`recebido ${sinal}, encerrando...`);
  app.agendador.parar();
  await mqtt?.encerrar().catch(() => undefined);
  await app.http.close();
  await db.end();
  process.exit(0);
}
process.on("SIGINT", () => void encerrar("SIGINT"));
process.on("SIGTERM", () => void encerrar("SIGTERM"));
