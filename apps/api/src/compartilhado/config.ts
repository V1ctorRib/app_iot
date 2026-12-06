import "dotenv/config";
import { z } from "zod";

const booleano = z
  .string()
  .optional()
  .transform((v) =>
    v === undefined || v === "" ? undefined : ["1", "true", "sim", "yes"].includes(v.toLowerCase()),
  );

/** Valores do .env.example: servem para o PoC e sao recusados fora do APP_ENV=local. */
export const JWT_SEGREDO_EXEMPLO = "troque-este-segredo-por-um-valor-aleatorio-longo";
export const ADMIN_SENHA_EXEMPLO = "TroqueEstaSenha!2026";
export const BROKERS_PUBLICOS = ["broker.hivemq.com", "test.mosquitto.org", "broker.emqx.io"];

const objeto = z.object({
  // local: notebook/demonstracao (aceita tudo, como no PoC). piloto/producao: recusa o inseguro.
  APP_ENV: z.enum(["local", "piloto", "producao"]).default("local"),
  PORTA: z.coerce.number().int().default(3000),
  HOST: z.string().default("0.0.0.0"),
  // Proxy reverso na frente da API: IPs ou faixas (CIDR) separados por virgula. Vazio = sem proxy,
  // e o X-Forwarded-For e ignorado (senao qualquer um forja o IP e escapa do limite de login).
  TRUST_PROXY: z.string().default(""),
  CORS_ORIGENS: z.string().default("*"),
  DATABASE_URL: z.string().min(1),
  JWT_SEGREDO: z.string().min(32, "JWT_SEGREDO precisa ter pelo menos 32 caracteres"),
  ACESSO_MINUTOS: z.coerce.number().int().positive().default(15),
  RENOVACAO_DIAS: z.coerce.number().int().positive().default(30),
  // O painel de parede (TV) fica meses sem ninguem para entrar de novo
  PAINEL_RENOVACAO_DIAS: z.coerce.number().int().positive().default(180),
  // Fuso das contas de dia e hora (analise, expediente, "hoje")
  FUSO_HORARIO: z.string().default("America/Sao_Paulo"),
  ADMIN_EMAIL: z.string().email().optional().or(z.literal("")),
  ADMIN_SENHA: z.string().optional(),
  ADMIN_NOME: z.string().default("Administrador"),
  MQTT_URL: z.string().default(""),
  MQTT_USUARIO: z.string().optional(),
  MQTT_SENHA: z.string().optional(),
  MQTT_CA_ARQUIVO: z.string().optional(),
  MQTT_RAIZ: z.string().default("hubgoias7f3a/botoeira"),
  PUSH_HABILITADO: booleano,
  EXPO_ACCESS_TOKEN: z.string().optional(),
  BOTOEIRA_OFFLINE_MINUTOS: z.coerce.number().int().positive().default(5),
  // Sala "aguardando" sem nenhum chamado no sistema ha mais destes minutos: avisa a gestao
  SALA_SEM_CHAMADO_MINUTOS: z.coerce.number().int().positive().default(2),
  WEB_DIR: z.string().optional(),
  // Autocadastro pelo app (a propria pessoa cria a conta e escolhe a area)
  CADASTRO_ABERTO: booleano,
  // Opcional: so aceita e-mails desses dominios, separados por virgula (ex.: hubgoias.com.br)
  CADASTRO_DOMINIOS: z.string().default(""),
});

/**
 * Tudo o que nao pode ir ao ar. Fora do `local` o backend nao sobe com nenhum destes; no `local`
 * (demonstracao) ele sobe, mas avisa no log (riscosDaConfiguracao, usado no main.ts).
 */
function problemasDeSeguranca(c: z.infer<typeof objeto>): string[] {
  const p: string[] = [];
  if (c.JWT_SEGREDO === JWT_SEGREDO_EXEMPLO)
    p.push("JWT_SEGREDO: ainda e o valor do .env.example. Gere um novo.");
  if (c.ADMIN_SENHA === ADMIN_SENHA_EXEMPLO)
    p.push("ADMIN_SENHA: ainda e o valor do .env.example.");

  const origens = c.CORS_ORIGENS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  if (origens.length === 0 || origens.includes("*"))
    p.push('CORS_ORIGENS: informe as origens do app web (sem "*").');
  else if (origens.some((o) => !o.startsWith("https://")))
    p.push("CORS_ORIGENS: todas as origens precisam comecar com https://.");

  if (!c.MQTT_URL) p.push("MQTT_URL: vazia. Informe o broker privado (mqtts://).");
  else {
    if (!c.MQTT_URL.startsWith("mqtts://")) p.push("MQTT_URL: use TLS (mqtts://).");
    let host = "";
    try {
      host = new URL(c.MQTT_URL).hostname.toLowerCase();
    } catch {
      p.push("MQTT_URL: endereco invalido.");
    }
    if (BROKERS_PUBLICOS.includes(host))
      p.push(`MQTT_URL: ${host} e um broker publico. Use o broker privado.`);
  }

  // O autocadastro vem ligado por padrao (CADASTRO_ABERTO vazio conta como ligado)
  if (c.CADASTRO_ABERTO !== false && !c.CADASTRO_DOMINIOS.trim())
    p.push(
      "CADASTRO_ABERTO: o autocadastro esta aberto para qualquer e-mail. Desligue (false) ou preencha CADASTRO_DOMINIOS.",
    );
  return p;
}

const esquema = objeto.superRefine((c, ctx) => {
  if (c.APP_ENV === "local") return;
  for (const message of problemasDeSeguranca(c))
    ctx.addIssue({ code: "custom", path: ["APP_ENV"], message: `${c.APP_ENV}: ${message}` });
});

export type Config = z.infer<typeof esquema>;

/** O que seria recusado no piloto. No `local` o backend sobe assim mesmo, e o main.ts avisa. */
export function riscosDaConfiguracao(c: Config): string[] {
  return problemasDeSeguranca(c);
}

export function carregarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = esquema.safeParse(env);
  if (!r.success) {
    const msgs = r.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configuracao invalida (veja apps/api/.env.example):\n${msgs}`);
  }
  return r.data;
}
