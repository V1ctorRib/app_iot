import { z } from "zod";
import { DataHora } from "./comum.js";

/** Tela de Saúde do sistema (gestão e administração). */
export const SaudeSistemaDto = z.object({
  geradoEm: DataHora,
  broker: z.object({
    conectado: z.boolean(),
    ultimaMudancaEm: DataHora.nullable(),
    quedas24h: z.number().int(),
  }),
  banco: z.object({
    ok: z.boolean(),
    latenciaMs: z.number().int(),
    tamanhoBytes: z.number(),
  }),
  tempoReal: z.object({ conexoes: z.number().int(), pessoas: z.number().int() }),
  push: z.object({
    envios24h: z.number().int(),
    aparelhos24h: z.number().int(),
    falhas24h: z.number().int(),
    invalidos24h: z.number().int(),
    /** Do chamado recebido até o Expo aceitar o envio. */
    latenciaMedianaMs: z.number().int().nullable(),
    ultimoErro: z.object({ em: DataHora, erro: z.string() }).nullable(),
  }),
  botoeiras: z.object({
    online: z.number().int(),
    offline: z.number().int(),
    total: z.number().int(),
    offlineAgora: z.array(
      z.object({
        sala: z.object({ id: z.string(), codigo: z.string(), nome: z.string() }),
        ultimoSinalEm: DataHora.nullable(),
      }),
    ),
  }),
  tarefas: z.array(
    z.object({
      tarefa: z.string(),
      iniciadaEm: DataHora,
      terminadaEm: DataHora.nullable(),
      ok: z.boolean().nullable(),
      erro: z.string().nullable(),
      duracaoMs: z.number().int().nullable(),
    }),
  ),
  /** Os 20 eventos do sistema mais recentes (backend subiu, broker caiu, tarefa falhou). */
  incidentes: z.array(
    z.object({
      tipo: z.string(),
      criadoEm: DataHora,
      dados: z.record(z.string(), z.unknown()).nullable(),
    }),
  ),
});
export type SaudeSistemaDto = z.infer<typeof SaudeSistemaDto>;
