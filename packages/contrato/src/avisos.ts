import { z } from "zod";
import { DataHora } from "./comum.js";
import { TipoAviso } from "./configuracoes.js";

export const SeveridadeAviso = z.enum(["info", "atencao", "critico"]);
export type SeveridadeAviso = z.infer<typeof SeveridadeAviso>;

/**
 * Aviso da operação: fica aberto até alguém resolver ou até a condição voltar ao normal. Um caso que
 * se repete (o mesmo pedido sem rota, a mesma botoeira caindo) soma `ocorrencias` no mesmo aviso.
 */
export const AvisoDto = z.object({
  id: z.string(),
  tipo: TipoAviso,
  severidade: SeveridadeAviso,
  titulo: z.string(),
  texto: z.string(),
  /** Vazio: aviso da operação toda, só para quem vê todas as áreas. */
  areaIds: z.array(z.string()),
  sala: z.object({ id: z.string(), codigo: z.string(), nome: z.string() }).nullable(),
  chamadoId: z.string().nullable(),
  usuarioId: z.string().nullable(),
  dados: z.record(z.string(), z.unknown()),
  ocorrencias: z.number().int(),
  criadoEm: DataHora,
  atualizadoEm: DataHora,
  resolvidoEm: DataHora.nullable(),
  resolvidoPor: z.object({ id: z.string(), nome: z.string() }).nullable(),
  resolucao: z.enum(["pessoa", "condicao_normalizada"]).nullable(),
  nota: z.string().nullable(),
});
export type AvisoDto = z.infer<typeof AvisoDto>;

export const ConsultaAvisos = z.object({
  estado: z.enum(["abertos", "resolvidos_hoje", "todos"]).default("abertos"),
  limite: z.coerce.number().int().min(1).max(500).default(200),
});

export const CorpoResolverAviso = z.object({
  nota: z.string().trim().max(500).optional(),
});
