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

export const SaudeDto = z.object({ ok: z.boolean(), banco: z.boolean(), mqtt: z.boolean() });
export type SaudeDto = z.infer<typeof SaudeDto>;
