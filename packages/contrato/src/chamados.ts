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
  sala: z.object({
    id: z.string(),
    codigo: z.string(),
    nome: z.string(),
    andar: z.string().nullable(),
    bloco: z.string().nullable(),
  }),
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
  /** O que quem concluiu anotou. */
  observacao: z.string().nullable(),
  etiquetas: z.array(z.string()),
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

/** A sala hoje: ajuda quem vai atender a ver se o problema se repete. */
export const MesmaSalaDto = z.object({
  hojeTotal: z.number().int(),
  hojeMesmoPedido: z.number().int(),
  ultimos: z.array(
    z.object({
      id: z.string(),
      pedido: z.string(),
      descricao: z.string(),
      status: StatusChamado,
      recebidoEm: DataHora,
      observacao: z.string().nullable(),
    }),
  ),
});

export const ChamadoDetalheDto = ChamadoDto.extend({
  eventos: z.array(EventoChamadoDto),
  mesmaSala: MesmaSalaDto,
});
export type ChamadoDetalheDto = z.infer<typeof ChamadoDetalheDto>;

export const ResultadoAcaoDto = z.object({
  chamado: ChamadoDto,
  /** A botoeira foi avisada? */
  respostaEnviada: z.boolean(),
});
export type ResultadoAcaoDto = z.infer<typeof ResultadoAcaoDto>;

export const FiltrosChamados = z.object({
  ids: listaNaConsulta(z.string().uuid()).optional(),
  /** Áreas pedidas; uma fora do escopo responde 404 (regra 1). */
  areaIds: listaNaConsulta(z.string().uuid()).optional(),
  status: listaNaConsulta(StatusChamado).optional(),
  prioridade: Prioridade.optional(),
  pedido: z.string().optional(),
  assumidoPor: z.string().uuid().optional(),
  /** Busca no pedido, na descrição, na sala e na observação. */
  q: z.string().trim().max(100).optional(),
  /** Paginação: recebidos antes deste instante. */
  antes: z.coerce.date().optional(),
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  sala: z.string().optional(),
  area: z.string().optional(),
  ordem: z.enum(["fila", "recentes"]).optional(),
  limite: z.coerce.number().int().optional(),
});

export const CorpoTransferir = z.object({
  area: z.string().min(1),
  motivo: z.string().trim().max(200).optional(),
});

export const CorpoConcluir = z
  .object({
    observacao: z.string().trim().max(500).optional(),
    etiquetas: z.array(z.string().trim().min(1).max(30)).max(5).optional(),
  })
  .default({});

export const MeusChamadosDto = z.object({
  emAndamento: z.array(ChamadoDto),
  concluidosHoje: z.array(ChamadoDto),
});

export const ConsultaExportarChamados = z
  .object({
    de: z.coerce.date(),
    ate: z.coerce.date(),
    area: z.string().optional(),
    status: listaNaConsulta(StatusChamado).optional(),
  })
  .refine((c) => c.ate >= c.de, { message: "O fim vem depois do início" })
  .refine((c) => c.ate.getTime() - c.de.getTime() <= 366 * 86_400_000, {
    message: "O período vai até 366 dias",
  });

// ---- Filtros salvos ----
export const TelaFiltro = z.enum(["historico", "analise", "auditoria"]);
export const FiltroSalvoDto = z.object({
  id: z.string(),
  tela: TelaFiltro,
  nome: z.string(),
  filtros: z.record(z.string(), z.unknown()),
  criadoEm: DataHora,
});
export type FiltroSalvoDto = z.infer<typeof FiltroSalvoDto>;
export const NovoFiltroSalvo = z.object({
  tela: TelaFiltro,
  nome: z.string().trim().min(1).max(60),
  filtros: z.record(z.string(), z.unknown()),
});
export const ConsultaFiltros = z.object({ tela: TelaFiltro });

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
