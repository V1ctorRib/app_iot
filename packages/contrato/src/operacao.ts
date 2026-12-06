import { z } from "zod";
import { ChamadoDto } from "./chamados.js";
import { AreaResumo, DataHora, Prioridade, StatusChamado, listaNaConsulta } from "./comum.js";
import { BotoeiraDto, SalaDto } from "./salas.js";

/** Filtro de áreas da operação: fora do escopo responde 404 (regra 1). */
export const ConsultaOperacao = z.object({
  areaIds: listaNaConsulta(z.string().uuid()).optional(),
});

export const EquipeDaAreaDto = z.object({
  area: AreaResumo,
  emServico: z.array(z.object({ id: z.string(), nome: z.string(), desde: DataHora })),
  /** Pessoas da área fora de serviço. */
  foraDeServico: z.number().int(),
});
export type EquipeDaAreaDto = z.infer<typeof EquipeDaAreaDto>;

/** Tela "Agora": o quadro em três colunas, as emergências e os contadores do topo. */
export const OperacaoAgoraDto = z.object({
  aguardando: z.array(ChamadoDto),
  aCaminho: z.array(ChamadoDto),
  /** Os 50 mais recentes. */
  concluidosHoje: z.array(ChamadoDto),
  emergencias: z.array(ChamadoDto),
  contadores: z.object({
    aguardando: z.number().int(),
    acimaDaMeta: z.number().int(),
    aCaminho: z.number().int(),
    /** O "a caminho" mais longo agora. */
    maisLongoACaminhoSeg: z.number().int().nullable(),
    concluidosHoje: z.number().int(),
    /** Concluídos ontem até a mesma hora. */
    concluidosOntem: z.number().int(),
    respostaMedianaHojeSeg: z.number().int().nullable(),
    dentroDaMetaHojePct: z.number().nullable(),
    emServico: z.number().int(),
  }),
  equipe: z.array(EquipeDaAreaDto),
});
export type OperacaoAgoraDto = z.infer<typeof OperacaoAgoraDto>;

export const SituacaoSala = z.enum(["livre", "aguardando", "a_caminho", "emergencia", "offline"]);
export type SituacaoSala = z.infer<typeof SituacaoSala>;

export const ChamadoDaSalaResumo = z.object({
  id: z.string(),
  pedido: z.string(),
  descricao: z.string(),
  prioridade: Prioridade,
  status: StatusChamado,
  recebidoEm: DataHora,
  metaRespostaSeg: z.number().int().nullable(),
});

export const SalaOperacaoDto = z.object({
  sala: SalaDto,
  botoeira: BotoeiraDto.omit({ sala: true }),
  situacao: SituacaoSala,
  /** O chamado aberto mais urgente da sala, entre os que a pessoa vê. */
  chamado: ChamadoDaSalaResumo.nullable(),
  abertos: z.number().int(),
});
export type SalaOperacaoDto = z.infer<typeof SalaOperacaoDto>;

export const EventoBotoeiraDto = z.object({
  tipo: z.enum(["online", "offline", "estado"]),
  estado: z.string().nullable(),
  anterior: z.string().nullable(),
  retido: z.boolean(),
  criadoEm: DataHora,
});

export const SalaDetalheDto = z.object({
  sala: SalaDto,
  botoeira: BotoeiraDto.omit({ sala: true }),
  abertos: z.array(ChamadoDto),
  /** Últimos 30 dias, até 100. */
  historico: z.array(ChamadoDto),
  recorrentes: z.array(z.object({ pedido: z.string(), total: z.number().int() })),
  linhaDoTempo: z.array(EventoBotoeiraDto),
  semana: z.object({
    reconexoes: z.number().int(),
    quedas: z.number().int(),
    /** Chamados que a botoeira precisou reenviar (sem resposta: rede ruim). */
    reenvios: z.number().int(),
  }),
});
export type SalaDetalheDto = z.infer<typeof SalaDetalheDto>;

// ---- Painel de parede (TV): nunca leva nome de pessoa ----
export const ChamadoDoPainelDto = z.object({
  id: z.string(),
  sala: z.object({ nome: z.string(), andar: z.string().nullable(), bloco: z.string().nullable() }),
  pedido: z.string(),
  descricao: z.string(),
  prioridade: Prioridade,
  status: StatusChamado,
  areas: z.array(z.string()),
  recebidoEm: DataHora,
  assumidoEm: DataHora.nullable(),
  metaRespostaSeg: z.number().int().nullable(),
});
export type ChamadoDoPainelDto = z.infer<typeof ChamadoDoPainelDto>;

export const PainelEstadoDto = z.object({
  agora: DataHora,
  botoeiras: z.object({ online: z.number().int(), total: z.number().int() }),
  aguardando: z.array(ChamadoDoPainelDto),
  aCaminho: z.array(ChamadoDoPainelDto),
  hoje: z.object({
    atendidos: z.number().int(),
    dentroDaMetaPct: z.number().nullable(),
  }),
  emServico: z.array(z.object({ area: z.string(), pessoas: z.number().int() })),
});
export type PainelEstadoDto = z.infer<typeof PainelEstadoDto>;
