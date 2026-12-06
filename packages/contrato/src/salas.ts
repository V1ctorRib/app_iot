import { z } from "zod";
import { MotivoOpcional } from "./auditoria.js";
import { AreaResumo, DataHora, Prioridade } from "./comum.js";

export const SalaDto = z.object({
  id: z.string(),
  codigo: z.string(),
  nome: z.string(),
  ativa: z.boolean(),
  andar: z.string().nullable(),
  bloco: z.string().nullable(),
  capacidade: z.number().int().nullable(),
  /** Falso: a sala surgiu pela botoeira e o administrador ainda não cadastrou. */
  cadastrada: z.boolean(),
});
export type SalaDto = z.infer<typeof SalaDto>;

export const BotoeiraDto = z.object({
  sala: SalaDto,
  status: z.string(),
  estado: z.string().nullable(),
  ultimoSinalEm: DataHora.nullable(),
  /** Desde quando está online sem cair (nulo quando offline). */
  onlineDesde: DataHora.nullable(),
});
export type BotoeiraDto = z.infer<typeof BotoeiraDto>;

export const NovaSala = z.object({
  codigo: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{2,40}$/, "Igual ao SALA_ID do firmware, ex.: sala-03"),
  nome: z.string().trim().min(1).max(8, "O nome exibido na botoeira tem no máximo 8 caracteres"),
  andar: z.string().trim().max(20).nullable().optional(),
  bloco: z.string().trim().max(20).nullable().optional(),
  capacidade: z.number().int().min(1).max(10_000).nullable().optional(),
  motivo: MotivoOpcional,
});

export const AlteracaoSala = z.object({
  nome: z.string().trim().min(1).max(8).optional(),
  ativa: z.boolean().optional(),
  andar: z.string().trim().max(20).nullable().optional(),
  bloco: z.string().trim().max(20).nullable().optional(),
  capacidade: z.number().int().min(1).max(10_000).nullable().optional(),
  motivo: MotivoOpcional,
});

// ---- Áreas e rotas ----

export const AreaDto = AreaResumo.extend({ ativa: z.boolean() });
export type AreaDto = z.infer<typeof AreaDto>;

export const NovaArea = z.object({
  codigo: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{2,30}$/, "Use letras minúsculas, números, _ ou -"),
  nome: z.string().trim().min(2),
  motivo: MotivoOpcional,
});

export const AlteracaoArea = z.object({
  nome: z.string().trim().min(2).optional(),
  ativa: z.boolean().optional(),
  motivo: MotivoOpcional,
});

export const RotaDto = z.object({
  id: z.string(),
  padrao: z.string(),
  prioridadeMinima: Prioridade.nullable(),
  area: AreaResumo,
});
export type RotaDto = z.infer<typeof RotaDto>;

export const NovaRota = z.object({
  padrao: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]+\*?$/, "Use o código exato (ex.: limpeza) ou prefixo com * (ex.: manut_*)"),
  areaId: z.string().uuid(),
  prioridadeMinima: Prioridade.nullable().default(null),
  motivo: MotivoOpcional,
});

export const AlteracaoRota = z.object({
  areaId: z.string().uuid().optional(),
  prioridadeMinima: Prioridade.nullable().optional(),
  motivo: MotivoOpcional,
});

/** Padrões nas linhas, áreas nas colunas; cada célula é uma rota. */
export const MatrizRotasDto = z.object({
  areas: z.array(AreaResumo),
  linhas: z.array(
    z.object({
      padrao: z.string(),
      celulas: z.array(
        z.object({
          areaId: z.string(),
          rotaId: z.string(),
          prioridadeMinima: Prioridade.nullable(),
        }),
      ),
      /** Salas com exceção para este padrão. */
      excecoes: z.number().int(),
    }),
  ),
});
export type MatrizRotasDto = z.infer<typeof MatrizRotasDto>;

export const ParamsRotaDaSala = z.object({ id: z.string(), rotaId: z.string() });

export const CorpoSimularRota = z.object({
  sala: z.string().uuid(),
  pedido: z.string().trim().toLowerCase().min(1).max(64),
  prioridade: Prioridade.default("normal"),
  /** Quando simular (expediente, turnos e a espera daquela hora). Padrão: agora. */
  em: z.coerce.date().optional(),
});

export const SimulacaoRotaDto = z.object({
  areas: z.array(AreaResumo),
  origem: z.enum(["sala", "geral", "triagem"]),
  /** O padrão que decidiu; nulo quando foi para a Triagem. */
  regra: z.string().nullable(),
  metaRespostaSeg: z.number().int(),
  metaAtendimentoSeg: z.number().int().nullable(),
  dentroDoExpediente: z.array(z.object({ area: AreaResumo, dentro: z.boolean() })),
  escalonamento: z.array(
    z.object({ etapa: z.number().int(), prazoSeg: z.number().int(), avisar: z.string() }),
  ),
  destinatarios: z.object({
    pessoas: z.array(z.object({ id: z.string(), nome: z.string() })),
    /** Áreas sem ninguém em serviço: o push vai pela regra de reserva. */
    ninguemEmServico: z.array(z.string()),
    foraDoExpediente: z.array(z.string()),
  }),
  /** Mediana da espera nessa hora do dia, nos últimos 30 dias, nas mesmas áreas. */
  esperaMedianaNessaHoraSeg: z.number().int().nullable(),
});
export type SimulacaoRotaDto = z.infer<typeof SimulacaoRotaDto>;

export const SaudeDto = z.object({ ok: z.boolean(), banco: z.boolean(), mqtt: z.boolean() });
export type SaudeDto = z.infer<typeof SaudeDto>;
