// Analise (ADR-0008): tudo em SQL, no escopo de quem pede. `areas` nulo e todas; senao, so os
// chamados que tem alguma dessas areas (regra 1). Mediana e p90 com percentile_cont, a meta com
// situacao_meta(), dia e hora locais com AT TIME ZONE, e cada consulta com limite de 5 s.
import type {
  ConfiabilidadeDto,
  DesistenciaDto,
  EmergenciasDto,
  EquipeAnaliseDto,
  Indicador,
  OndeDto,
  QuandoDto,
  RoteamentoDto,
  VisaoGeralDto,
} from "@botoeira/contrato";
import type pg from "pg";
import { emTransacao, type Db } from "../../compartilhado/db.js";
import type { Relogio } from "../../compartilhado/relogio.js";
import type { ServicoConfiguracoes } from "../configuracoes/servico.js";
import { perfisCom } from "../permissoes/catalogo.js";

export interface Periodo {
  de: Date;
  ate: Date;
  anteriorDe: Date;
}

const DIA_MS = 86_400_000;

/** Sem datas: os ultimos 7 dias. O anterior tem o mesmo tamanho e termina onde este comeca. */
export function resolverPeriodo(agora: Date, de?: Date, ate?: Date): Periodo {
  const fim = ate ?? agora;
  const inicio = de ?? new Date(fim.getTime() - 7 * DIA_MS);
  return { de: inicio, ate: fim, anteriorDe: new Date(2 * inicio.getTime() - fim.getTime()) };
}

/** Filtro de escopo sobre o chamado `c`; o parametro e `uuid[]` ou nulo. */
const ESCOPO = (n: number, alias = "c") =>
  `($${n}::uuid[] IS NULL OR EXISTS (SELECT 1 FROM chamado_areas ca
     WHERE ca.chamado_id = ${alias}.id AND ca.area_id = ANY($${n}::uuid[])))`;

const seg = (v: number | string | null | undefined) =>
  v === null || v === undefined ? null : Math.round(Number(v));
const pct = (v: number | string | null | undefined) =>
  v === null || v === undefined ? null : Math.round(Number(v) * 10) / 10;
const indicador = (valor: number | null, anterior: number | null): Indicador => ({
  valor,
  anterior,
  delta: valor === null || anterior === null ? null : Math.round((valor - anterior) * 10) / 10,
});
const periodoDto = (p: Periodo) => ({
  de: p.de.toISOString(),
  ate: p.ate.toISOString(),
  anteriorDe: p.anteriorDe.toISOString(),
});

export class ServicoAnalise {
  constructor(
    private db: Db,
    private config: ServicoConfiguracoes,
    private relogio: Relogio,
    private fuso: string,
  ) {}

  /** Toda consulta da analise roda com limite de 5 s, para nunca segurar o banco. */
  private consultar<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    return emTransacao(this.db, async (c) => {
      await c.query("SET LOCAL statement_timeout = '5s'");
      return fn(c);
    });
  }

  private async numeros(c: pg.PoolClient, areas: string[] | null, de: Date, ate: Date) {
    const { rows } = await c.query<{
      chamados: number;
      cancelados: number;
      emergencias: number;
      resp_med: number | null;
      resp_p90: number | null;
      atend_med: number | null;
      atend_p90: number | null;
      dentro: number | null;
      emerg_max: number | null;
    }>(
      `SELECT count(*)::int AS chamados,
              count(*) FILTER (WHERE c.status = 'cancelado')::int AS cancelados,
              count(*) FILTER (WHERE c.prioridade = 'alta')::int AS emergencias,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.assumido_em - c.recebido_em)) AS resp_med,
              percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM c.assumido_em - c.recebido_em)) AS resp_p90,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.concluido_em - c.assumido_em))
                FILTER (WHERE c.status = 'atendido') AS atend_med,
              percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM c.concluido_em - c.assumido_em))
                FILTER (WHERE c.status = 'atendido') AS atend_p90,
              100.0 * count(*) FILTER (WHERE situacao_meta(c.recebido_em, c.assumido_em, c.meta_resposta_seg, $4) = 'dentro')
                / NULLIF(count(*) FILTER (WHERE situacao_meta(c.recebido_em, c.assumido_em, c.meta_resposta_seg, $4)
                                                IN ('dentro', 'fora', 'estourada')), 0) AS dentro,
              max(extract(epoch FROM c.assumido_em - c.recebido_em)) FILTER (WHERE c.prioridade = 'alta') AS emerg_max
         FROM chamados c
        WHERE c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}`,
      [areas, de, ate, this.relogio.agora()],
    );
    const r = rows[0]!;
    const dias = Math.max(1, (ate.getTime() - de.getTime()) / DIA_MS);
    return {
      dentroDaMetaPct: pct(r.dentro),
      respostaMedianaSeg: seg(r.resp_med),
      respostaP90Seg: seg(r.resp_p90),
      atendimentoMedianoSeg: seg(r.atend_med),
      atendimentoP90Seg: seg(r.atend_p90),
      chamados: r.chamados,
      mediaPorDia: Math.round((r.chamados / dias) * 10) / 10,
      desistenciaPct: r.chamados ? pct((100 * r.cancelados) / r.chamados) : null,
      cancelados: r.cancelados,
      emergencias: r.emergencias,
      emergenciaRespostaMaxSeg: seg(r.emerg_max),
    };
  }

  visaoGeral(areas: string[] | null, p: Periodo): Promise<VisaoGeralDto> {
    return this.consultar(async (c) => {
      const atual = await this.numeros(c, areas, p.de, p.ate);
      const anterior = await this.numeros(c, areas, p.anteriorDe, p.de);
      const indicadores = Object.fromEntries(
        Object.entries(atual).map(([k, v]) => [k, indicador(v, anterior[k as keyof typeof atual])]),
      ) as VisaoGeralDto["indicadores"];

      const porDia = await c.query<{
        dia: string;
        total: number;
        por_area: { areaId: string; total: number }[];
      }>(
        `WITH base AS (
           SELECT c.id, (c.recebido_em AT TIME ZONE $4)::date AS dia FROM chamados c
            WHERE c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)})
         SELECT to_char(b.dia, 'YYYY-MM-DD') AS dia, count(DISTINCT b.id)::int AS total,
                (SELECT COALESCE(json_agg(json_build_object('areaId', x.area_id, 'total', x.n) ORDER BY x.n DESC), '[]')
                   FROM (SELECT ca.area_id, count(*)::int AS n FROM base b2
                           JOIN chamado_areas ca ON ca.chamado_id = b2.id
                          WHERE b2.dia = b.dia AND ($1::uuid[] IS NULL OR ca.area_id = ANY($1::uuid[]))
                          GROUP BY ca.area_id) x) AS por_area
           FROM base b GROUP BY b.dia ORDER BY b.dia`,
        [areas, p.de, p.ate, this.fuso],
      );

      const porArea = await c.query<{
        id: string;
        codigo: string;
        nome: string;
        chamados: number;
        cancelados: number;
        dentro: number | null;
        resp_med: number | null;
        resp_p90: number | null;
        atend_med: number | null;
        transferidos: number;
      }>(
        `SELECT a.id, a.codigo, a.nome, count(c.id)::int AS chamados,
                count(c.id) FILTER (WHERE c.status = 'cancelado')::int AS cancelados,
                100.0 * count(c.id) FILTER (WHERE situacao_meta(c.recebido_em, c.assumido_em, c.meta_resposta_seg, $4) = 'dentro')
                  / NULLIF(count(c.id) FILTER (WHERE situacao_meta(c.recebido_em, c.assumido_em, c.meta_resposta_seg, $4)
                                                  IN ('dentro', 'fora', 'estourada')), 0) AS dentro,
                percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.assumido_em - c.recebido_em)) AS resp_med,
                percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM c.assumido_em - c.recebido_em)) AS resp_p90,
                percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.concluido_em - c.assumido_em))
                  FILTER (WHERE c.status = 'atendido') AS atend_med,
                (SELECT count(*) FROM chamado_eventos e
                  WHERE e.tipo = 'transferido' AND e.criado_em >= $2 AND e.criado_em < $3
                    AND e.detalhe->'de' ? a.codigo)::int AS transferidos
           FROM areas a
           JOIN chamado_areas ca ON ca.area_id = a.id
           JOIN chamados c ON c.id = ca.chamado_id AND c.recebido_em >= $2 AND c.recebido_em < $3
          WHERE ($1::uuid[] IS NULL OR a.id = ANY($1::uuid[]))
          GROUP BY a.id ORDER BY chamados DESC, a.nome`,
        [areas, p.de, p.ate, this.relogio.agora()],
      );
      const linhas = [];
      for (const r of porArea.rows)
        linhas.push({
          area: { id: r.id, codigo: r.codigo, nome: r.nome },
          chamados: r.chamados,
          metaRespostaSeg: (await this.config.obter("metas", r.id)).respostaMin * 60,
          dentroDaMetaPct: pct(r.dentro),
          respostaMedianaSeg: seg(r.resp_med),
          respostaP90Seg: seg(r.resp_p90),
          atendimentoMedianoSeg: seg(r.atend_med),
          desistenciaPct: r.chamados ? pct((100 * r.cancelados) / r.chamados) : null,
          transferidos: r.transferidos,
        });

      return {
        periodo: periodoDto(p),
        indicadores,
        porDia: porDia.rows.map((r) => ({ dia: r.dia, total: r.total, porArea: r.por_area })),
        porArea: linhas,
      };
    });
  }

  quando(areas: string[] | null, p: Periodo): Promise<QuandoDto> {
    return this.consultar(async (c) => {
      const mapa = await c.query<{
        dia: number;
        hora: number;
        chamados: number;
        espera: number | null;
      }>(
        `SELECT extract(isodow FROM c.recebido_em AT TIME ZONE $4)::int AS dia,
                extract(hour FROM c.recebido_em AT TIME ZONE $4)::int AS hora,
                count(*)::int AS chamados,
                percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.assumido_em - c.recebido_em)) AS espera
           FROM chamados c
          WHERE c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}
          GROUP BY 1, 2 ORDER BY 1, 2`,
        [areas, p.de, p.ate, this.fuso],
      );

      // Horas cheias do periodo, so as de dias uteis; pessoas pela sobreposicao dos turnos
      const demanda = await c.query<{ hora: number; chamados: number; pessoas: number }>(
        `WITH horas AS (
           SELECT h AS inicio, h + interval '1 hour' AS fim
             FROM generate_series(date_trunc('hour', $2::timestamptz), $3::timestamptz - interval '1 hour',
                                  interval '1 hour') h
            WHERE extract(isodow FROM h AT TIME ZONE $4) BETWEEN 1 AND 5)
         SELECT extract(hour FROM h.inicio AT TIME ZONE $4)::int AS hora,
                avg((SELECT count(*) FROM chamados c
                      WHERE c.recebido_em >= h.inicio AND c.recebido_em < h.fim AND ${ESCOPO(1)}))::float AS chamados,
                avg((SELECT count(DISTINCT t.usuario_id) FROM turnos t
                      WHERE t.periodo && tstzrange(h.inicio, h.fim)
                        AND ($1::uuid[] IS NULL OR EXISTS (SELECT 1 FROM turno_areas ta
                              WHERE ta.turno_id = t.id AND ta.area_id = ANY($1::uuid[])))))::float AS pessoas
           FROM horas h GROUP BY 1 ORDER BY 1`,
        [areas, p.de, p.ate, this.fuso],
      );

      // Fila: +1 quando chega, -1 quando alguem assume (ou a sala cancela)
      const simultaneos = await c.query<{ hora: number; pico: number }>(
        `WITH base AS (
           SELECT c.recebido_em, COALESCE(c.assumido_em, c.cancelado_em, c.concluido_em) AS saida
             FROM chamados c WHERE c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}),
         ev AS (
           SELECT recebido_em AS em, 1 AS d FROM base
           UNION ALL SELECT saida, -1 FROM base WHERE saida IS NOT NULL AND saida < $3),
         corrida AS (SELECT em, sum(d) OVER (ORDER BY em, d ROWS UNBOUNDED PRECEDING) AS abertos FROM ev)
         SELECT extract(hour FROM em AT TIME ZONE $4)::int AS hora, max(abertos)::int AS pico
           FROM corrida GROUP BY 1 ORDER BY 1`,
        [areas, p.de, p.ate, this.fuso],
      );

      const metaRespostaSeg =
        areas?.length === 1 ? (await this.config.obter("metas", areas[0]!)).respostaMin * 60 : null;
      return {
        periodo: periodoDto(p),
        metaRespostaSeg,
        mapaDeCalor: mapa.rows.map((r) => ({
          diaSemana: r.dia,
          hora: r.hora,
          chamados: r.chamados,
          esperaMedianaSeg: seg(r.espera),
        })),
        demandaVsEquipe: demanda.rows.map((r) => ({
          hora: r.hora,
          chamados: Math.round(r.chamados * 100) / 100,
          pessoas: Math.round(r.pessoas * 100) / 100,
        })),
        simultaneos: simultaneos.rows,
      };
    });
  }

  onde(areas: string[] | null, p: Periodo): Promise<OndeDto> {
    return this.consultar(async (c) => {
      const salas = await c.query<{
        id: string;
        codigo: string;
        nome: string;
        chamados: number;
        reincidencias: number;
      }>(
        `SELECT s.id, s.codigo, s.nome, count(*)::int AS chamados,
                count(*) FILTER (WHERE EXISTS (
                  SELECT 1 FROM chamados x WHERE x.sala_id = c.sala_id AND x.pedido = c.pedido AND x.id <> c.id
                     AND x.recebido_em < c.recebido_em AND x.recebido_em >= c.recebido_em - interval '24 hours'
                     AND ${ESCOPO(1, "x")}))::int AS reincidencias
           FROM chamados c JOIN salas s ON s.id = c.sala_id
          WHERE c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}
          GROUP BY s.id ORDER BY chamados DESC, s.nome LIMIT 10`,
        [areas, p.de, p.ate],
      );
      const pedidos = await c.query<{
        pedido: string;
        descricao: string;
        chamados: number;
        espera: number | null;
      }>(
        `SELECT c.pedido, (array_agg(c.descricao ORDER BY c.recebido_em DESC))[1] AS descricao,
                count(*)::int AS chamados,
                percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.assumido_em - c.recebido_em)) AS espera
           FROM chamados c
          WHERE c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}
          GROUP BY c.pedido ORDER BY chamados DESC, c.pedido LIMIT 10`,
        [areas, p.de, p.ate],
      );
      return {
        periodo: periodoDto(p),
        salas: salas.rows.map((r) => ({
          sala: { id: r.id, codigo: r.codigo, nome: r.nome },
          chamados: r.chamados,
          reincidencias: r.reincidencias,
        })),
        pedidos: pedidos.rows.map((r) => ({
          pedido: r.pedido,
          descricao: r.descricao,
          chamados: r.chamados,
          esperaMedianaSeg: seg(r.espera),
        })),
      };
    });
  }

  roteamento(areas: string[] | null, p: Periodo): Promise<RoteamentoDto> {
    return this.consultar(async (c) => {
      type A = { id: string; codigo: string; nome: string };
      const transf = await c.query<{ de: A; para: A; total: number }>(
        `SELECT json_build_object('id', ad.id, 'codigo', ad.codigo, 'nome', ad.nome) AS de,
                json_build_object('id', ap.id, 'codigo', ap.codigo, 'nome', ap.nome) AS para,
                count(*)::int AS total
           FROM chamado_eventos e
           JOIN chamados c ON c.id = e.chamado_id
           CROSS JOIN LATERAL jsonb_array_elements_text(e.detalhe->'de') AS d(codigo)
           JOIN areas ad ON ad.codigo = d.codigo
           JOIN areas ap ON ap.id = e.area_id
          WHERE e.tipo = 'transferido' AND e.criado_em >= $2 AND e.criado_em < $3 AND ${ESCOPO(1)}
          GROUP BY ad.id, ap.id ORDER BY total DESC, ad.nome, ap.nome`,
        [areas, p.de, p.ate],
      );
      const semRota = await c.query<{ pedido: string; total: number; destino: A | null }>(
        `SELECT c.pedido, count(*)::int AS total,
                (SELECT json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome)
                   FROM areas a WHERE a.id = mode() WITHIN GROUP (ORDER BY c.area_principal_id)) AS destino
           FROM chamados c
          WHERE c.sem_rota AND c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}
          GROUP BY c.pedido ORDER BY total DESC, c.pedido`,
        [areas, p.de, p.ate],
      );
      return { periodo: periodoDto(p), transferencias: transf.rows, semRota: semRota.rows };
    });
  }

  desistencia(areas: string[] | null, p: Periodo): Promise<DesistenciaDto> {
    return this.consultar(async (c) => {
      const { rows } = await c.query<{ faixa: string; chamados: number; cancelados: number }>(
        `WITH base AS (
           SELECT extract(epoch FROM COALESCE(c.assumido_em, c.cancelado_em) - c.recebido_em) / 60 AS espera_min,
                  (c.status = 'cancelado' AND c.assumido_em IS NULL) AS desistiu
             FROM chamados c
            WHERE c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}
              AND COALESCE(c.assumido_em, c.cancelado_em) IS NOT NULL)
         SELECT CASE WHEN espera_min < 2 THEN '0-2' WHEN espera_min < 5 THEN '2-5'
                     WHEN espera_min < 10 THEN '5-10' WHEN espera_min < 20 THEN '10-20' ELSE '20+' END AS faixa,
                count(*)::int AS chamados, count(*) FILTER (WHERE desistiu)::int AS cancelados
           FROM base GROUP BY 1`,
        [areas, p.de, p.ate],
      );
      const porFaixa = new Map(rows.map((r) => [r.faixa, r]));
      return {
        periodo: periodoDto(p),
        faixas: (["0-2", "2-5", "5-10", "10-20", "20+"] as const).map((faixa) => {
          const r = porFaixa.get(faixa);
          const chamados = r?.chamados ?? 0;
          const cancelados = r?.cancelados ?? 0;
          return {
            faixa,
            chamados,
            cancelados,
            pct: chamados ? pct((100 * cancelados) / chamados) : null,
          };
        }),
      };
    });
  }

  equipe(areas: string[] | null, p: Periodo): Promise<EquipeAnaliseDto> {
    return this.consultar(async (c) => {
      const fim = new Date(Math.min(p.ate.getTime(), this.relogio.agora().getTime()));
      const { rows } = await c.query<{
        id: string;
        nome: string;
        areas: string[];
        em_servico: number;
        chamados: number;
        atend: number | null;
      }>(
        `SELECT u.id, u.nome,
                array_agg(DISTINCT a.nome ORDER BY a.nome) AS areas,
                COALESCE((SELECT sum(extract(epoch FROM upper(r) - lower(r)))
                            FROM (SELECT t.periodo * tstzrange($2, $5) AS r FROM turnos t
                                   WHERE t.usuario_id = u.id AND t.periodo && tstzrange($2, $5)) x), 0)::int AS em_servico,
                (SELECT count(*) FROM chamados c WHERE c.assumido_por = u.id
                    AND c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)})::int AS chamados,
                (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.concluido_em - c.assumido_em))
                   FROM chamados c WHERE c.assumido_por = u.id AND c.status = 'atendido'
                    AND c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}) AS atend
           FROM usuarios u
           JOIN usuario_areas ua ON ua.usuario_id = u.id
           JOIN areas a ON a.id = ua.area_id
          WHERE u.perfil = ANY($4) AND u.aprovacao = 'aprovado'
            AND ($1::uuid[] IS NULL OR ua.area_id = ANY($1::uuid[]))
          GROUP BY u.id ORDER BY u.nome`,
        [areas, p.de, p.ate, perfisCom("chamados.atender"), fim],
      );
      return {
        periodo: periodoDto(p),
        pessoas: rows.map((r) => ({
          pessoa: { id: r.id, nome: r.nome },
          areas: r.areas,
          emServicoSeg: r.em_servico,
          chamados: r.chamados,
          porHora: r.em_servico ? Math.round((r.chamados / (r.em_servico / 3600)) * 10) / 10 : null,
          atendimentoMedianoSeg: seg(r.atend),
        })),
      };
    });
  }

  confiabilidade(areas: string[] | null, p: Periodo): Promise<ConfiabilidadeDto> {
    return this.consultar(async (c) => {
      const fim = new Date(Math.min(p.ate.getTime(), this.relogio.agora().getTime()));
      const botoeiras = await c.query<{
        id: string;
        codigo: string;
        nome: string;
        offline: number;
        quedas: number;
        reconexoes: number;
      }>(
        `WITH ev AS (
           SELECT sala_id, tipo, retido, criado_em,
                  lead(criado_em) OVER (PARTITION BY sala_id ORDER BY criado_em, id) AS prox
             FROM botoeira_eventos WHERE tipo IN ('online', 'offline')),
         porSala AS (
           SELECT sala_id,
                  COALESCE(sum(extract(epoch FROM least(COALESCE(prox, $2), $2) - greatest(criado_em, $1)))
                    FILTER (WHERE tipo = 'offline' AND criado_em < $2 AND COALESCE(prox, $2) > $1), 0) AS offline,
                  count(*) FILTER (WHERE tipo = 'offline' AND criado_em >= $1 AND criado_em < $2) AS quedas,
                  count(*) FILTER (WHERE tipo = 'online' AND NOT retido AND criado_em >= $1 AND criado_em < $2) AS reconexoes
             FROM ev GROUP BY sala_id)
         SELECT s.id, s.codigo, s.nome, round(p.offline)::int AS offline, p.quedas::int, p.reconexoes::int
           FROM porSala p JOIN salas s ON s.id = p.sala_id
          WHERE p.offline > 0 OR p.quedas > 0 OR p.reconexoes > 0
          ORDER BY p.offline DESC, s.nome`,
        [p.de, fim],
      );
      const chamados = await c.query<{ reenvios: number; falhas: number | null }>(
        `SELECT (SELECT COALESCE(sum(c.tentativas - 1), 0) FROM chamados c
                  WHERE c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)})::int AS reenvios,
                (SELECT 100.0 * sum(pe.falhas + pe.invalidos) / NULLIF(sum(pe.tokens), 0)
                   FROM push_envios pe LEFT JOIN chamados c ON c.id = pe.chamado_id
                  WHERE pe.criado_em >= $2 AND pe.criado_em < $3
                    AND ($1::uuid[] IS NULL OR (c.id IS NOT NULL AND ${ESCOPO(1)}))) AS falhas`,
        [areas, p.de, p.ate],
      );
      return {
        periodo: periodoDto(p),
        offlineTotalSeg: botoeiras.rows.reduce((s, b) => s + b.offline, 0),
        reconexoes: botoeiras.rows.reduce((s, b) => s + b.reconexoes, 0),
        reenvios: chamados.rows[0]!.reenvios,
        pushFalhasPct: pct(chamados.rows[0]!.falhas),
        botoeiras: botoeiras.rows.slice(0, 5).map((b) => ({
          sala: { id: b.id, codigo: b.codigo, nome: b.nome },
          offlineSeg: b.offline,
          quedas: b.quedas,
          reconexoes: b.reconexoes,
        })),
      };
    });
  }

  emergencias(areas: string[] | null, p: Periodo): Promise<EmergenciasDto> {
    return this.consultar(async (c) => {
      const { rows } = await c.query<{
        id: string;
        sala_id: string;
        sala_nome: string;
        pedido: string;
        prioridade: "normal" | "alta";
        status: "aguardando" | "a_caminho" | "atendido" | "cancelado";
        recebido_em: Date;
        resposta: number | null;
        atendimento: number | null;
        dentro: boolean;
      }>(
        `SELECT c.id, s.id AS sala_id, s.nome AS sala_nome, c.pedido, c.prioridade, c.status, c.recebido_em,
                extract(epoch FROM c.assumido_em - c.recebido_em) AS resposta,
                extract(epoch FROM c.concluido_em - c.assumido_em) AS atendimento,
                situacao_meta(c.recebido_em, c.assumido_em, c.meta_resposta_seg, $4) = 'dentro' AS dentro
           FROM chamados c JOIN salas s ON s.id = c.sala_id
          WHERE c.prioridade = 'alta' AND c.recebido_em >= $2 AND c.recebido_em < $3 AND ${ESCOPO(1)}
          ORDER BY c.recebido_em DESC`,
        [areas, p.de, p.ate, this.relogio.agora()],
      );
      const respostas = rows
        .map((r) => (r.resposta === null ? null : Number(r.resposta)))
        .filter((x): x is number => x !== null)
        .sort((a, b) => a - b);
      const mediana = respostas.length
        ? respostas.length % 2
          ? respostas[(respostas.length - 1) / 2]!
          : (respostas[respostas.length / 2 - 1]! + respostas[respostas.length / 2]!) / 2
        : null;
      return {
        periodo: periodoDto(p),
        total: rows.length,
        dentroDaMeta: rows.filter((r) => r.dentro).length,
        respostaMedianaSeg: seg(mediana),
        respostaMaxSeg: respostas.length ? seg(respostas[respostas.length - 1]) : null,
        lista: rows.slice(0, 50).map((r) => ({
          id: r.id,
          sala: { id: r.sala_id, nome: r.sala_nome },
          pedido: r.pedido,
          prioridade: r.prioridade,
          status: r.status,
          recebidoEm: r.recebido_em.toISOString(),
          respostaSeg: seg(r.resposta),
          atendimentoSeg: seg(r.atendimento),
        })),
      };
    });
  }
}
