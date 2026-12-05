import 'dotenv/config';
import { z } from 'zod';

const booleano = z
  .string()
  .optional()
  .transform((v) => v === undefined || v === '' ? undefined : ['1', 'true', 'sim', 'yes'].includes(v.toLowerCase()));

const esquema = z.object({
  PORTA: z.coerce.number().int().default(3000),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGENS: z.string().default('*'),
  DATABASE_URL: z.string().min(1),
  JWT_SEGREDO: z.string().min(32, 'JWT_SEGREDO precisa ter pelo menos 32 caracteres'),
  ACESSO_MINUTOS: z.coerce.number().int().positive().default(15),
  RENOVACAO_DIAS: z.coerce.number().int().positive().default(30),
  ADMIN_EMAIL: z.string().email().optional().or(z.literal('')),
  ADMIN_SENHA: z.string().optional(),
  ADMIN_NOME: z.string().default('Administrador'),
  MQTT_URL: z.string().default(''),
  MQTT_USUARIO: z.string().optional(),
  MQTT_SENHA: z.string().optional(),
  MQTT_CA_ARQUIVO: z.string().optional(),
  MQTT_RAIZ: z.string().default('hubgoias7f3a/botoeira'),
  PUSH_HABILITADO: booleano,
  EXPO_ACCESS_TOKEN: z.string().optional(),
  BOTOEIRA_OFFLINE_MINUTOS: z.coerce.number().int().positive().default(5),
  WEB_DIR: z.string().optional(),
  // Autocadastro pelo app (a propria pessoa cria a conta e escolhe a area)
  CADASTRO_ABERTO: booleano,
  // Opcional: so aceita e-mails desses dominios, separados por virgula (ex.: hubgoias.com.br)
  CADASTRO_DOMINIOS: z.string().default(''),
});

export type Config = z.infer<typeof esquema>;

export function carregarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = esquema.safeParse(env);
  if (!r.success) {
    const msgs = r.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuracao invalida (veja backend/.env.example):\n${msgs}`);
  }
  return r.data;
}
