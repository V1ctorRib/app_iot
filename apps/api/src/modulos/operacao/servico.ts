// Operacao (tela Agora, Salas, detalhe da sala, equipe) e o painel de parede. Todo chamado passa
// pelo escopo (regra 1): `areas` nulo e todas; senao, so os chamados que tem alguma dessas areas.
// O painel nunca recebe nome de pessoa: o DTO dele nao tem o campo, e o serializador e lista branca.
import type {
  ChamadoDoPainelDto,
  ChamadoDto,
  EquipeDaAreaDto,
  OperacaoAgoraDto,
  PainelEstadoDto,
  SalaDetalheDto,
  SalaOperacaoDto,
  SituacaoSala,
} from "@botoeira/contrato";
import type { Db } from "../../compartilhado/db.js";
import { naoEncontrado } from "../../compartilhado/erros.js";
import type { Relogio } from "../../compartilhado/relogio.js";
import { SELECT_CHAMADO, paraDto, type Linha } from "../chamados/servico.js";
import { COLUNAS_SALA } from "../salas/servico.js";

/** Filtro SQL de escopo sobre o chamado `c`; o parametro e `uuid[]` ou nulo. */
const NO_ESCOPO = (n: number) =>
  `($${n}::uuid[] IS NULL OR EXISTS (SELECT 1 FROM chamado_areas ca
     WHERE ca.chamado_id = c.id AND ca.area_id = ANY($${n}::uuid[])))`;

const iso = (d: Date | null) => d?.toISOString() ?? null;

type LinhaSala = SalaOperacaoDto["sala"] & {
  status: string | null;
  estado: string | null;
  ultimo_sinal_em: Date | null;
  online_desde: Date | null;
};
const botoeiraDe = (r: LinhaSala) => ({
  status: r.status ?? "desconhecido",
  estado: r.estado,
  ultimoSinalEm: iso(r.ultimo_sinal_em),
  onlineDesde: iso(r.online_desde),
});
const salaDe = (r: LinhaSala) => ({
  id: r.id,
  codigo: r.codigo,
  nome: r.nome,
  ativa: r.ativa,
  andar: r.andar,
  bloco: r.bloco,
  capacidade: r.capacidade,
  cadastrada: r.cadastrada,
});

export class ServicoOperacao {
  constructor(
    private db: Db,
    private relogio: Relogio,
    private fuso: string,
  ) {}

  private async chamados(areas: string[] | null, where: string, extra: unknown[] = []) {
    const { rows } = await this.db.query<Linha>(
      `${SELECT_CHAMADO} WHERE ${NO_ESCOPO(1)} AND ${where}`,
      [areas, ...extra],
    );
    return rows.map(paraDto);
  }

  async equipe(areas: string[] | null): Promise<EquipeDaAreaDto[]> {
    const { rows } = await this.db.query<{
      area: EquipeDaAreaDto["area"];
      em_servico: { id: string; nome: string; desde: string }[];
      fora: number;
    }>(
      `SELECT json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) AS area,
              COALESCE(json_agg(json_build_object('id', u.id, 'nome', u.nome, 'desde', t.inicio)
                                ORDER BY t.inicio) FILTER (WHERE t.id IS NOT NULL), '[]') AS em_servico,
              count(u.id) FILTER (WHERE t.id IS NULL)::int AS fora
         FROM areas a
         LEFT JOIN usuario_areas ua ON ua.area_id = a.id
         LEFT JOIN usuarios u ON u.id = ua.usuario_id AND u.ativo AND u.aprovacao = 'aprovado'
                              AND u.perfil IN ('agente', 'lider', 'gestor')
         LEFT JOIN turnos t ON t.usuario_id = u.id AND t.fim IS NULL
        WHERE a.ativa AND a.codigo <> 'triagem' AND ($1::uuid[] IS NULL OR a.id = ANY($1::uuid[]))
        GROUP BY a.id ORDER BY a.nome`,
      [areas],
    );
    return rows.map((r) => ({
      area: r.area,
      emServico: r.em_servico.map((p) => ({ ...p, desde: new Date(p.desde).toISOString() })),
      foraDeServico: r.fora,
    }));
  }

  async agora(areas: string[] | null): Promise<OperacaoAgoraDto> {
    const agora = this.relogio.agora();
    const abertos = await this.chamados(
      areas,
      "c.status IN ('aguardando', 'a_caminho') ORDER BY (c.prioridade = 'alta') DESC, c.recebido_em",
    );
    const concluidosHoje = await this.chamados(
      areas,
      `c.status = 'atendido' AND (c.concluido_em AT TIME ZONE $2)::date = ($3::timestamptz AT TIME ZONE $2)::date
       ORDER BY c.concluido_em DESC LIMIT 50`,
      [this.fuso, agora],
    );
    const { rows } = await this.db.query<{
      hoje: number;
      ontem: number;
      mediana: number | null;
      dentro: number | null;
    }>(
      `WITH base AS (
         -- recebido ou concluido desde ontem: quem chegou ha dias e foi concluido hoje tambem conta
         SELECT c.* FROM chamados c WHERE ${NO_ESCOPO(1)}
            AND (c.recebido_em >= (($3::timestamptz AT TIME ZONE $2)::date - 1) AT TIME ZONE $2
                 OR c.concluido_em >= (($3::timestamptz AT TIME ZONE $2)::date - 1) AT TIME ZONE $2))
       SELECT
         count(*) FILTER (WHERE status = 'atendido'
           AND (concluido_em AT TIME ZONE $2)::date = ($3::timestamptz AT TIME ZONE $2)::date)::int AS hoje,
         count(*) FILTER (WHERE status = 'atendido'
           AND (concluido_em AT TIME ZONE $2)::date = ($3::timestamptz AT TIME ZONE $2)::date - 1
           AND concluido_em <= $3::timestamptz - interval '1 day')::int AS ontem,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM assumido_em - recebido_em))
           FILTER (WHERE assumido_em IS NOT NULL
             AND (recebido_em AT TIME ZONE $2)::date = ($3::timestamptz AT TIME ZONE $2)::date) AS mediana,
         100.0 * avg((situacao_meta(recebido_em, assumido_em, meta_resposta_seg, $3) = 'dentro')::int)
           FILTER (WHERE assumido_em IS NOT NULL AND meta_resposta_seg IS NOT NULL
             AND (recebido_em AT TIME ZONE $2)::date = ($3::timestamptz AT TIME ZONE $2)::date) AS dentro
       FROM base`,
      [areas, this.fuso, agora],
    );
    const k = rows[0]!;
    const aguardando = abertos.filter((c) => c.status === "aguardando");
    const aCaminho = abertos.filter((c) => c.status === "a_caminho");
    const seg = (de: string) => Math.round((agora.getTime() - Date.parse(de)) / 1000);
    const equipe = await this.equipe(areas);
    return {
      aguardando,
      aCaminho,
      concluidosHoje,
      emergencias: abertos.filter((c) => c.prioridade === "alta"),
      contadores: {
        aguardando: aguardando.length,
        acimaDaMeta: aguardando.filter(
          (c) => c.metaRespostaSeg !== null && seg(c.recebidoEm) > c.metaRespostaSeg,
        ).length,
        aCaminho: aCaminho.length,
        maisLongoACaminhoSeg: aCaminho.length
          ? Math.max(...aCaminho.map((c) => seg(c.assumidoEm ?? c.recebidoEm)))
          : null,
        concluidosHoje: k.hoje,
        concluidosOntem: k.ontem,
        respostaMedianaHojeSeg: k.mediana === null ? null : Math.round(Number(k.mediana)),
        dentroDaMetaHojePct: k.dentro === null ? null : Math.round(Number(k.dentro)),
        emServico: new Set(equipe.flatMap((e) => e.emServico.map((p) => p.id))).size,
      },
      equipe,
    };
  }

  async salas(areas: string[] | null): Promise<SalaOperacaoDto[]> {
    const { rows } = await this.db.query<
      LinhaSala & { chamado: SalaOperacaoDto["chamado"]; abertos: number }
    >(
      `SELECT ${COLUNAS_SALA}, b.status, b.estado, b.ultimo_sinal_em, b.online_desde,
              (SELECT json_build_object('id', c.id, 'pedido', c.pedido, 'descricao', c.descricao,
                        'prioridade', c.prioridade, 'status', c.status, 'recebidoEm', c.recebido_em,
                        'metaRespostaSeg', c.meta_resposta_seg)
                 FROM chamados c WHERE c.sala_id = s.id AND c.status IN ('aguardando', 'a_caminho')
                  AND ${NO_ESCOPO(1)}
                ORDER BY (c.prioridade = 'alta') DESC, c.recebido_em LIMIT 1) AS chamado,
              (SELECT count(*) FROM chamados c WHERE c.sala_id = s.id
                  AND c.status IN ('aguardando', 'a_caminho') AND ${NO_ESCOPO(1)})::int AS abertos
         FROM salas s LEFT JOIN botoeiras b ON b.sala_id = s.id
        WHERE s.ativa ORDER BY s.andar NULLS LAST, s.bloco NULLS LAST, s.nome`,
      [areas],
    );
    return rows.map((r) => {
      const c = r.chamado;
      const situacao: SituacaoSala =
        c?.prioridade === "alta"
          ? "emergencia"
          : r.status === "offline"
            ? "offline"
            : c?.status === "a_caminho"
              ? "a_caminho"
              : c
                ? "aguardando"
                : "livre";
      return {
        sala: salaDe(r),
        botoeira: botoeiraDe(r),
        situacao,
        chamado: c ? { ...c, recebidoEm: new Date(c.recebidoEm).toISOString() } : null,
        abertos: r.abertos,
      };
    });
  }

  async sala(areas: string[] | null, id: string): Promise<SalaDetalheDto> {
    const { rows } = await this.db.query<LinhaSala>(
      `SELECT ${COLUNAS_SALA}, b.status, b.estado, b.ultimo_sinal_em, b.online_desde
         FROM salas s LEFT JOIN botoeiras b ON b.sala_id = s.id WHERE s.id = $1`,
      [id],
    );
    const r = rows[0];
    if (!r) throw naoEncontrado("Sala não encontrada");
    const agora = this.relogio.agora();
    const abertos = await this.chamados(
      areas,
      `c.sala_id = $2 AND c.status IN ('aguardando', 'a_caminho')
       ORDER BY (c.prioridade = 'alta') DESC, c.recebido_em`,
      [id],
    );
    const historico = await this.chamados(
      areas,
      `c.sala_id = $2 AND c.recebido_em >= $3::timestamptz - interval '30 days'
       ORDER BY c.recebido_em DESC LIMIT 100`,
      [id, agora],
    );
    const recorrentes = await this.db.query<{ pedido: string; total: number }>(
      `SELECT c.pedido, count(*)::int AS total FROM chamados c
        WHERE c.sala_id = $2 AND c.recebido_em >= $3::timestamptz - interval '30 days' AND ${NO_ESCOPO(1)}
        GROUP BY c.pedido ORDER BY total DESC, c.pedido LIMIT 5`,
      [areas, id, agora],
    );
    const linha = await this.db.query<{
      tipo: "online" | "offline" | "estado";
      estado: string | null;
      anterior: string | null;
      retido: boolean;
      criado_em: Date;
    }>(
      `SELECT tipo, estado, anterior, retido, criado_em FROM botoeira_eventos
        WHERE sala_id = $1 ORDER BY id DESC LIMIT 50`,
      [id],
    );
    const semana = await this.db.query<{ reconexoes: number; quedas: number; reenvios: number }>(
      `SELECT
         (SELECT count(*) FROM botoeira_eventos WHERE sala_id = $1 AND tipo = 'online' AND NOT retido
             AND criado_em >= $2::timestamptz - interval '7 days')::int AS reconexoes,
         (SELECT count(*) FROM botoeira_eventos WHERE sala_id = $1 AND tipo = 'offline'
             AND criado_em >= $2::timestamptz - interval '7 days')::int AS quedas,
         (SELECT count(*) FROM chamados c WHERE c.sala_id = $1 AND c.tentativas > 1
             AND c.recebido_em >= $2::timestamptz - interval '7 days' AND ${NO_ESCOPO(3)})::int AS reenvios`,
      [id, agora, areas],
    );
    return {
      sala: salaDe(r),
      botoeira: botoeiraDe(r),
      abertos,
      historico,
      recorrentes: recorrentes.rows,
      linhaDoTempo: linha.rows.map((e) => ({
        tipo: e.tipo,
        estado: e.estado,
        anterior: e.anterior,
        retido: e.retido,
        criadoEm: e.criado_em.toISOString(),
      })),
      semana: semana.rows[0]!,
    };
  }

  /** Estado da TV: so o que a sala, o pedido e a area dizem. Nenhum nome de pessoa. */
  async painel(areas: string[] | null): Promise<PainelEstadoDto> {
    const agora = this.relogio.agora();
    const abertos = await this.chamados(
      areas,
      "c.status IN ('aguardando', 'a_caminho') ORDER BY (c.prioridade = 'alta') DESC, c.recebido_em",
    );
    const semNome = (c: ChamadoDto): ChamadoDoPainelDto => ({
      id: c.id,
      sala: { nome: c.sala.nome, andar: c.sala.andar, bloco: c.sala.bloco },
      pedido: c.pedido,
      descricao: c.descricao,
      prioridade: c.prioridade,
      status: c.status,
      areas: c.areas.map((a) => a.nome),
      recebidoEm: c.recebidoEm,
      assumidoEm: c.assumidoEm,
      metaRespostaSeg: c.metaRespostaSeg,
    });
    const { rows } = await this.db.query<{ atendidos: number; dentro: number | null }>(
      `SELECT count(*) FILTER (WHERE c.status = 'atendido')::int AS atendidos,
              100.0 * avg((situacao_meta(c.recebido_em, c.assumido_em, c.meta_resposta_seg, $3) = 'dentro')::int)
                FILTER (WHERE c.assumido_em IS NOT NULL AND c.meta_resposta_seg IS NOT NULL) AS dentro
         FROM chamados c
        WHERE ${NO_ESCOPO(1)}
          AND (c.recebido_em AT TIME ZONE $2)::date = ($3::timestamptz AT TIME ZONE $2)::date`,
      [areas, this.fuso, agora],
    );
    const botoeiras = await this.db.query<{ online: number; total: number }>(
      `SELECT count(*) FILTER (WHERE b.status = 'online')::int AS online, count(*)::int AS total
         FROM salas s JOIN botoeiras b ON b.sala_id = s.id WHERE s.ativa`,
    );
    const equipe = await this.equipe(areas);
    return {
      agora: agora.toISOString(),
      botoeiras: botoeiras.rows[0]!,
      aguardando: abertos.filter((c) => c.status === "aguardando").map(semNome),
      aCaminho: abertos.filter((c) => c.status === "a_caminho").map(semNome),
      hoje: {
        atendidos: rows[0]!.atendidos,
        dentroDaMetaPct: rows[0]!.dentro === null ? null : Math.round(Number(rows[0]!.dentro)),
      },
      emServico: equipe.map((e) => ({ area: e.area.nome, pessoas: e.emServico.length })),
    };
  }
}
