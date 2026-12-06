import { z } from "zod";
import {
  AreaResumo,
  DataHora,
  PessoaResumo,
  Prioridade,
  StatusChamado,
  listaNaConsulta,
} from "./comum.js";

export const ChamadoDto = z.object({
  id: z.string(),
  origemId: z.string(),
  sala: z.object({ id: z.string(), codigo: z.string(), nome: z.string() }),
  pedido: z.string(),
  descricao: z.string(),
  prioridade: Prioridade,
  status: StatusChamado,
  tentativas: z.number(),
  horaBotoeira: z.string().nullable(),
  semRota: z.boolean(),
  areas: z.array(AreaResumo),
  recebidoEm: DataHora,
  assumidoPor: PessoaResumo.nullable(),
  assumidoEm: DataHora.nullable(),
  concluidoEm: DataHora.nullable(),
  canceladoEm: DataHora.nullable(),
  /** A botoeira deixou de acompanhar o chamado (reiniciou ou a sala fez outro pedido). Ele continua valendo. */
  botoeiraDesvinculadaEm: DataHora.nullable(),
  /** A meta vigente quando o chamado chegou (segundos). */
  metaRespostaSeg: z.number().int().nullable(),
  metaAtendimentoSeg: z.number().int().nullable(),
  /** A última etapa de escalonamento vencida (1, 2...), ou nulo. */
  escalonamentoEtapa: z.number().int().nullable(),
});
export type ChamadoDto = z.infer<typeof ChamadoDto>;

export const EventoChamadoDto = z.object({
  tipo: z.string(),
  criadoEm: DataHora,
  usuario: PessoaResumo.nullable(),
  area: z.object({ codigo: z.string(), nome: z.string() }).nullable(),
  detalhe: z.record(z.string(), z.unknown()).nullable(),
});
export type EventoChamadoDto = z.infer<typeof EventoChamadoDto>;

export const ChamadoDetalheDto = ChamadoDto.extend({ eventos: z.array(EventoChamadoDto) });
export type ChamadoDetalheDto = z.infer<typeof ChamadoDetalheDto>;

export const ResultadoAcaoDto = z.object({
  chamado: ChamadoDto,
  /** A botoeira foi avisada? */
  respostaEnviada: z.boolean(),
});
export type ResultadoAcaoDto = z.infer<typeof ResultadoAcaoDto>;

export const FiltrosChamados = z.object({
  status: listaNaConsulta(StatusChamado).optional(),
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  sala: z.string().optional(),
  area: z.string().optional(),
  ordem: z.enum(["fila", "recentes"]).optional(),
  limite: z.coerce.number().int().optional(),
});

export const CorpoTransferir = z.object({ area: z.string().min(1) });

export const LinhaRelatorioTempos = z.object({
  area: z.string(),
  total: z.number(),
  atendidos: z.number(),
  cancelados: z.number(),
  abertos: z.number(),
  /** recebido → "A caminho" */
  media_resposta_seg: z.number().nullable(),
  /** recebido → "Concluir" */
  media_atendimento_seg: z.number().nullable(),
});
export type LinhaRelatorioTempos = z.infer<typeof LinhaRelatorioTempos>;

export const ConsultaRelatorioTempos = z.object({
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  formato: z.enum(["json", "csv"]).default("json"),
});
