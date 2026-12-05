import { z } from "zod";
import { DataHora } from "./comum.js";

export const AuditoriaDto = z.object({
  id: z.string(),
  criadoEm: DataHora,
  /** Nulo quando foi o próprio sistema. */
  ator: z.object({ id: z.string(), nome: z.string(), perfil: z.string().nullable() }).nullable(),
  acao: z.string(),
  recurso: z.string(),
  recursoId: z.string().nullable(),
  antes: z.unknown(),
  depois: z.unknown(),
  motivo: z.string().nullable(),
  ip: z.string().nullable(),
  loteId: z.string().nullable(),
  /** Esta entrada desfaz outra. */
  desfazId: z.string().nullable(),
  /** A entrada que desfez esta, se houver. */
  desfeitaPor: z.string().nullable(),
  /** Pode ser desfeita (a ação tem desfazer e ninguém desfez ainda). */
  reversivel: z.boolean(),
});
export type AuditoriaDto = z.infer<typeof AuditoriaDto>;

export const FiltrosAuditoria = z.object({
  acao: z.string().optional(),
  recurso: z.string().optional(),
  recursoId: z.string().optional(),
  atorId: z.string().uuid().optional(),
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  /** Paginação: entradas com id menor que este. */
  antes: z.string().regex(/^\d+$/).optional(),
  limite: z.coerce.number().int().min(1).max(500).default(100),
});

export const CorpoMotivo = z.object({
  motivo: z.string().trim().min(3, "Diga o motivo").max(300),
});

/** Motivo opcional de uma mudança administrativa (vai para a auditoria). */
export const MotivoOpcional = z.string().trim().max(300).optional();
