import { z } from "zod";
import { AreaResumo, DataHora, Prioridade, StatusChamado, listaNaConsulta } from "./comum.js";

const DIA_MS = 86_400_000;

/**
 * Período da análise: até 400 dias, comparado com o período anterior de mesmo tamanho. Sem `de` e
 * `ate`, os últimos 7 dias. Uma área fora do escopo responde 404 (regra 1).
 */
export const ConsultaAnalise = z
  .object({
    de: z.coerce.date().optional(),
    ate: z.coerce.date().optional(),
    areaIds: listaNaConsulta(z.string().uuid()).optional(),
  })
  .refine(
    (q) => !q.de || !q.ate || (q.ate > q.de && q.ate.getTime() - q.de.getTime() <= 400 * DIA_MS),
    { message: "O fim vem depois do início, e o período vai até 400 dias" },
  );
export type ConsultaAnalise = z.infer<typeof ConsultaAnalise>;

export const PeriodoDto = z.object({ de: DataHora, ate: DataHora, anteriorDe: DataHora });

/** Um número do período, o do período anterior e a diferença (valor - anterior). */
export const Indicador = z.object({
  valor: z.number().nullable(),
  anterior: z.number().nullable(),
  delta: z.number().nullable(),
});
export type Indicador = z.infer<typeof Indicador>;

export const VisaoGeralDto = z.object({
  periodo: PeriodoDto,
  indicadores: z.object({
    dentroDaMetaPct: Indicador,
    respostaMedianaSeg: Indicador,
    respostaP90Seg: Indicador,
    atendimentoMedianoSeg: Indicador,
    atendimentoP90Seg: Indicador,
    chamados: Indicador,
    mediaPorDia: Indicador,
    desistenciaPct: Indicador,
    cancelados: Indicador,
    emergencias: Indicador,
    emergenciaRespostaMaxSeg: Indicador,
  }),
  porDia: z.array(
    z.object({
      dia: z.string(),
      total: z.number().int(),
      porArea: z.array(z.object({ areaId: z.string(), total: z.number().int() })),
    }),
  ),
  porArea: z.array(
    z.object({
      area: AreaResumo,
      chamados: z.number().int(),
      metaRespostaSeg: z.number().int(),
      dentroDaMetaPct: z.number().nullable(),
      respostaMedianaSeg: z.number().int().nullable(),
      respostaP90Seg: z.number().int().nullable(),
      atendimentoMedianoSeg: z.number().int().nullable(),
      desistenciaPct: z.number().nullable(),
      transferidos: z.number().int(),
    }),
  ),
});
export type VisaoGeralDto = z.infer<typeof VisaoGeralDto>;

export const QuandoDto = z.object({
  periodo: PeriodoDto,
  /** Meta de resposta para colorir o mapa (a da área, quando o filtro é uma área só). */
  metaRespostaSeg: z.number().int().nullable(),
  /** Dia da semana ISO (1 = segunda) e hora local; só as células com chamados. */
  mapaDeCalor: z.array(
    z.object({
      diaSemana: z.number().int(),
      hora: z.number().int(),
      chamados: z.number().int(),
      esperaMedianaSeg: z.number().int().nullable(),
    }),
  ),
  /** Média por hora nos dias úteis: chamados recebidos e pessoas em serviço (pelos turnos). */
  demandaVsEquipe: z.array(
    z.object({ hora: z.number().int(), chamados: z.number(), pessoas: z.number() }),
  ),
  /** Pico de chamados esperando ao mesmo tempo, por hora do dia. */
  simultaneos: z.array(z.object({ hora: z.number().int(), pico: z.number().int() })),
});
export type QuandoDto = z.infer<typeof QuandoDto>;

export const OndeDto = z.object({
  periodo: PeriodoDto,
  salas: z.array(
    z.object({
      sala: z.object({ id: z.string(), codigo: z.string(), nome: z.string() }),
      chamados: z.number().int(),
      /** Chamados com o mesmo pedido da mesma sala nas 24 h anteriores. */
      reincidencias: z.number().int(),
    }),
  ),
  pedidos: z.array(
    z.object({
      pedido: z.string(),
      descricao: z.string(),
      chamados: z.number().int(),
      esperaMedianaSeg: z.number().int().nullable(),
    }),
  ),
});
export type OndeDto = z.infer<typeof OndeDto>;

export const RoteamentoDto = z.object({
  periodo: PeriodoDto,
  transferencias: z.array(z.object({ de: AreaResumo, para: AreaResumo, total: z.number().int() })),
  semRota: z.array(
    z.object({
      pedido: z.string(),
      total: z.number().int(),
      /** A área em que esses chamados mais terminaram. */
      destino: AreaResumo.nullable(),
    }),
  ),
});
export type RoteamentoDto = z.infer<typeof RoteamentoDto>;

export const FaixaEspera = z.enum(["0-2", "2-5", "5-10", "10-20", "20+"]);
export const DesistenciaDto = z.object({
  periodo: PeriodoDto,
  faixas: z.array(
    z.object({
      faixa: FaixaEspera,
      chamados: z.number().int(),
      cancelados: z.number().int(),
      pct: z.number().nullable(),
    }),
  ),
});
export type DesistenciaDto = z.infer<typeof DesistenciaDto>;

/** Carga da equipe: para equilibrar, não para comparar pessoas. Pede analise.ver_pessoas. */
export const EquipeAnaliseDto = z.object({
  periodo: PeriodoDto,
  pessoas: z.array(
    z.object({
      pessoa: z.object({ id: z.string(), nome: z.string() }),
      areas: z.array(z.string()),
      emServicoSeg: z.number().int(),
      chamados: z.number().int(),
      porHora: z.number().nullable(),
      atendimentoMedianoSeg: z.number().int().nullable(),
    }),
  ),
});
export type EquipeAnaliseDto = z.infer<typeof EquipeAnaliseDto>;

export const ConfiabilidadeDto = z.object({
  periodo: PeriodoDto,
  offlineTotalSeg: z.number().int(),
  /** A botoeira voltou a se conectar (reinício ou queda de rede). */
  reconexoes: z.number().int(),
  /** Vezes que a botoeira precisou reenviar até o servidor responder. */
  reenvios: z.number().int(),
  pushFalhasPct: z.number().nullable(),
  botoeiras: z.array(
    z.object({
      sala: z.object({ id: z.string(), codigo: z.string(), nome: z.string() }),
      offlineSeg: z.number().int(),
      quedas: z.number().int(),
      reconexoes: z.number().int(),
    }),
  ),
});
export type ConfiabilidadeDto = z.infer<typeof ConfiabilidadeDto>;

export const EmergenciasDto = z.object({
  periodo: PeriodoDto,
  total: z.number().int(),
  dentroDaMeta: z.number().int(),
  respostaMedianaSeg: z.number().int().nullable(),
  respostaMaxSeg: z.number().int().nullable(),
  lista: z.array(
    z.object({
      id: z.string(),
      sala: z.object({ id: z.string(), nome: z.string() }),
      pedido: z.string(),
      prioridade: Prioridade,
      status: StatusChamado,
      recebidoEm: DataHora,
      respostaSeg: z.number().int().nullable(),
      atendimentoSeg: z.number().int().nullable(),
    }),
  ),
});
export type EmergenciasDto = z.infer<typeof EmergenciasDto>;

// ---- Achados automáticos (regras em SQL, sem IA) ----
export const TipoAchado = z.enum([
  "capacidade",
  "reincidencia",
  "rota_faltando",
  "transferencia",
  "desistencia",
  "ninguem_em_servico",
  "botoeira_instavel",
]);
export type TipoAchado = z.infer<typeof TipoAchado>;

export const AchadoDto = z.object({
  id: z.string(),
  tipo: TipoAchado,
  texto: z.string(),
  sugestao: z.string().nullable(),
  areaIds: z.array(z.string()),
  sala: z.object({ id: z.string(), codigo: z.string(), nome: z.string() }).nullable(),
  /** Os números que sustentam a frase. */
  dados: z.record(z.string(), z.unknown()),
  /** Os chamados que geraram o achado ("Ver os chamados"). */
  chamadoIds: z.array(z.string()),
  relevancia: z.number(),
  criadoEm: DataHora,
  atualizadoEm: DataHora,
  confirmadoEm: DataHora,
  fechadoEm: DataHora.nullable(),
});
export type AchadoDto = z.infer<typeof AchadoDto>;

export const ConsultaAchados = z.object({
  estado: z.enum(["abertos", "fechados", "todos"]).default("abertos"),
  areaIds: listaNaConsulta(z.string().uuid()).optional(),
  limite: z.coerce.number().int().min(1).max(200).default(50),
});
