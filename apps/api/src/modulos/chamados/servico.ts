import type {
  ChamadoDetalheDto,
  ChamadoDto,
  EventoChamadoDto,
  FiltrosChamados as FiltrosDoContrato,
  ResultadoAcaoDto,
} from "@botoeira/contrato";
import type { z } from "zod";
import type pg from "pg";
import { emTransacao, ehViolacaoUnica, type Db, type Executor } from "../../compartilhado/db.js";
import { conflito, invalido, naoEncontrado, proibido } from "../../compartilhado/erros.js";
import { ehUuid } from "../../compartilhado/idDaRota.js";
import {
  STATUS_ABERTOS,
  type StatusChamado,
  type UsuarioAtual,
} from "../../compartilhado/tipos.js";
import {
  alcanca,
  areasDoEscopo,
  negarAcesso,
  resolverFiltroDeAreas,
  tem,
} from "../permissoes/escopo.js";
import { carregarRotas, carregarRotasDaSala, idDaArea, resolverRota } from "../areas/roteamento.js";
import { prazoDaEtapa } from "./metas.js";
import type { ServicoAvisos } from "../avisos/servico.js";
import type { ServicoConfiguracoes } from "../configuracoes/servico.js";
import { dentroDoExpediente } from "../notificacoes/expediente.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import type { PushDeChamado } from "../notificacoes/pushDeChamado.js";
import type { ServicoPush } from "../notificacoes/push.js";
import { garantirSala } from "../salas/servico.js";

// ---------------------------------------------------------------------------
//  Tipos
// ---------------------------------------------------------------------------
export interface MensagemChamado {
  id: string;
  sala: string;
  nome?: string;
  pedido: string;
  descricao: string;
  prioridade: "normal" | "alta";
  hora?: string;
  tentativa: number;
}

export interface MensagemCancelamento {
  id: string;
  sala: string;
}

/** Porta de saida para responder a botoeira (MQTT em producao, fake nos testes). */
export interface PublicadorBotoeira {
  responder(salaCodigo: string, status: "a_caminho" | "concluido"): Promise<boolean>;
}

export type { ChamadoDto } from "@botoeira/contrato";

/** Por que a botoeira deixou de acompanhar o chamado. */
export type MotivoDesvinculo = "reinicio" | "pedido_novo";

export type EventoDto = EventoChamadoDto;

export type FiltrosChamados = Partial<z.infer<typeof FiltrosDoContrato>>;

export type ResultadoAcao = ResultadoAcaoDto;

// ---------------------------------------------------------------------------
//  SQL
// ---------------------------------------------------------------------------
export const SELECT_CHAMADO = `
  SELECT c.id, c.origem_id, c.pedido, c.descricao, c.prioridade, c.status, c.tentativas,
         c.hora_botoeira, c.sem_rota, c.recebido_em, c.assumido_em, c.concluido_em, c.cancelado_em,
         c.botoeira_desvinculada_em, c.meta_resposta_seg, c.meta_atendimento_seg,
         (SELECT max((e.detalhe->>'etapa')::int) FROM chamado_eventos e
           WHERE e.chamado_id = c.id AND e.tipo = 'escalonado') AS escalonamento_etapa,
         c.observacao, c.etiquetas,
         c.sala_id, s.codigo AS sala_codigo, s.nome AS sala_nome, s.andar AS sala_andar,
         s.bloco AS sala_bloco,
         c.assumido_por, u.nome AS assumido_nome,
         COALESCE((SELECT json_agg(json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) ORDER BY a.nome)
                     FROM chamado_areas ca JOIN areas a ON a.id = ca.area_id
                    WHERE ca.chamado_id = c.id), '[]') AS areas
    FROM chamados c
    JOIN salas s ON s.id = c.sala_id
    LEFT JOIN usuarios u ON u.id = c.assumido_por`;

export interface Linha {
  id: string;
  origem_id: string;
  pedido: string;
  descricao: string;
  prioridade: "normal" | "alta";
  status: StatusChamado;
  tentativas: number;
  hora_botoeira: string | null;
  sem_rota: boolean;
  recebido_em: Date;
  assumido_em: Date | null;
  concluido_em: Date | null;
  cancelado_em: Date | null;
  botoeira_desvinculada_em: Date | null;
  meta_resposta_seg: number | null;
  meta_atendimento_seg: number | null;
  escalonamento_etapa: number | null;
  observacao: string | null;
  etiquetas: string[];
  sala_id: string;
  sala_codigo: string;
  sala_nome: string;
  sala_andar: string | null;
  sala_bloco: string | null;
  assumido_por: string | null;
  assumido_nome: string | null;
  areas: { id: string; codigo: string; nome: string }[];
}

const iso = (d: Date | null) => d?.toISOString() ?? null;

export function paraDto(r: Linha): ChamadoDto {
  return {
    id: r.id,
    origemId: r.origem_id,
    sala: {
      id: r.sala_id,
      codigo: r.sala_codigo,
      nome: r.sala_nome,
      andar: r.sala_andar,
      bloco: r.sala_bloco,
    },
    pedido: r.pedido,
    descricao: r.descricao,
    prioridade: r.prioridade,
    status: r.status,
    tentativas: r.tentativas,
    horaBotoeira: r.hora_botoeira,
    semRota: r.sem_rota,
    areas: r.areas,
    recebidoEm: r.recebido_em.toISOString(),
    assumidoPor: r.assumido_por ? { id: r.assumido_por, nome: r.assumido_nome ?? "" } : null,
    assumidoEm: iso(r.assumido_em),
    concluidoEm: iso(r.concluido_em),
    canceladoEm: iso(r.cancelado_em),
    botoeiraDesvinculadaEm: iso(r.botoeira_desvinculada_em),
    metaRespostaSeg: r.meta_resposta_seg,
    metaAtendimentoSeg: r.meta_atendimento_seg,
    escalonamentoEtapa: r.escalonamento_etapa,
    observacao: r.observacao,
    etiquetas: r.etiquetas,
  };
}

/**
 * Trava as mensagens e as acoes de UMA sala ate o fim da transacao (trava consultiva do Postgres).
 * Sem ela, um "A caminho" no chamado A e um chamado novo B da mesma sala, ao mesmo tempo, podiam
 * mandar para a botoeira um "a_caminho" que ela entenderia como sendo do B. Sempre tomada antes de
 * qualquer linha de chamado, na mesma ordem em todo lugar, para nao gerar deadlock.
 */
async function travarSala(c: Executor, salaId: string): Promise<void> {
  await c.query(`SELECT pg_advisory_xact_lock(hashtextextended('sala:' || $1::text, 0))`, [salaId]);
}

/** Mesma trava, a partir de um chamado (acoes do app). Id que nao existe nao trava nada. */
async function travarSalaDoChamado(c: Executor, chamadoId: string): Promise<void> {
  if (!ehUuid(chamadoId)) return;
  await c.query(
    `SELECT pg_advisory_xact_lock(hashtextextended('sala:' || sala_id::text, 0)) FROM chamados WHERE id = $1`,
    [chamadoId],
  );
}

// ---------------------------------------------------------------------------
//  Servico
// ---------------------------------------------------------------------------
export class ServicoChamados {
  private fila: Promise<unknown> = Promise.resolve();

  constructor(
    private db: Db,
    private hub: HubTempoReal,
    private push: ServicoPush,
    private publicador: PublicadorBotoeira,
    private log: { info(m: string): void; warn(m: string): void; error(m: string): void },
    private avisos: ServicoAvisos,
    private pushDeChamado: PushDeChamado,
    private config: ServicoConfiguracoes,
  ) {}

  // ========================= ENTRADA (botoeira) ============================

  /** A meta da area principal; a emergencia pode ter uma meta de resposta propria. */
  /** A meta que o chamado guarda ao chegar (o simulador usa a mesma). */
  async metaDoChamado(
    areaId: string,
    prioridade: "normal" | "alta",
  ): Promise<{ resposta: number; atendimento: number | null }> {
    const metas = await this.config.obter("metas", areaId);
    const emergencia = await this.config.obter("emergencia");
    const respostaMin =
      prioridade === "alta" && emergencia.metaRespostaMin !== null
        ? emergencia.metaRespostaMin
        : metas.respostaMin;
    return {
      resposta: respostaMin * 60,
      atendimento: metas.atendimentoMin === null ? null : metas.atendimentoMin * 60,
    };
  }

  /**
   * Chamado vindo da botoeira. Idempotente: reenvio (mesma sala + origem_id, ainda aberto)
   * atualiza a tentativa e NAO cria outro chamado (RF08 / T03). Grava antes de notificar.
   */
  receberChamado(
    msg: MensagemChamado,
    recebidoEm = new Date(),
  ): Promise<{ chamadoId: string | null; novo: boolean }> {
    return this.emSerie(() => this.processarChamado(msg, recebidoEm));
  }

  private async processarChamado(
    msg: MensagemChamado,
    recebidoEm: Date,
    repetindo = false,
  ): Promise<{ chamadoId: string | null; novo: boolean }> {
    try {
      const r = await emTransacao(this.db, async (c) => {
        const salaId = await garantirSala(c, msg.sala, msg.nome);
        await travarSala(c, salaId);

        const aberto = await c.query<{ id: string; desvinculado: boolean }>(
          `SELECT id, botoeira_desvinculada_em IS NOT NULL AS desvinculado
             FROM chamados WHERE sala_id = $1 AND origem_id = $2 AND status = ANY($3) FOR UPDATE`,
          [salaId, msg.id, STATUS_ABERTOS],
        );
        if (aberto.rows[0]) {
          const { id, desvinculado } = aberto.rows[0];
          await c.query(
            `UPDATE chamados SET tentativas = GREATEST(tentativas, $2), botoeira_desvinculada_em = NULL,
                    atualizado_em = now() WHERE id = $1`,
            [id, msg.tentativa],
          );
          await this.evento(c, id, "reenviado", null, null, { tentativa: msg.tentativa });
          // A botoeira voltou a acompanhar este chamado (ex.: reiniciou e retomou da flash).
          // Ela so acompanha um por vez: os outros abertos da sala ficam marcados.
          let desvinculados: string[] = [];
          if (desvinculado) {
            await this.evento(c, id, "botoeira_revinculada", null, null, {
              tentativa: msg.tentativa,
            });
            desvinculados = await this.marcarDesvinculados(c, salaId, "pedido_novo", id);
          }
          return { chamadoId: id, novo: false, semRota: false, desvinculados, responder: null };
        }

        // Reenvio (tentativa > 1) de um chamado que ja foi encerrado: a botoeira nao soube do fim,
        // porque a resposta se perdeu ou ela estava sem energia. Nunca vira chamado novo, e a
        // botoeira recebe o fim de novo, para a tela sair do "Aguardando". Nao ha janela de tempo:
        // com o contador na flash (firmware, D2), o id nao se repete. Ja a tentativa 1 com um id
        // conhecido e um envio novo (firmware antigo zerava o contador ao reiniciar): abre chamado.
        if (msg.tentativa > 1) {
          const encerrado = await c.query<{ id: string; status: StatusChamado }>(
            `SELECT id, status FROM chamados WHERE sala_id = $1 AND origem_id = $2 ORDER BY recebido_em DESC LIMIT 1`,
            [salaId, msg.id],
          );
          const e = encerrado.rows[0];
          if (e) {
            const responder = e.status === "atendido" ? ("concluido" as const) : null;
            await this.evento(c, e.id, "reenvio_ignorado", null, null, {
              tentativa: msg.tentativa,
              respondido: responder,
            });
            return {
              chamadoId: null,
              novo: false,
              semRota: false,
              desvinculados: [] as string[],
              responder,
            };
          }
        }

        let { areaIds } = resolverRota(
          msg.pedido,
          msg.prioridade,
          await carregarRotas(c),
          await carregarRotasDaSala(c, salaId),
        );
        const semRota = areaIds.length === 0;
        if (semRota) areaIds = [await idDaArea(c, "triagem")];

        const meta = await this.metaDoChamado(areaIds[0]!, msg.prioridade);
        const ins = await c.query<{ id: string }>(
          `INSERT INTO chamados (origem_id, sala_id, pedido, descricao, prioridade, area_principal_id, status,
                                 tentativas, hora_botoeira, sem_rota, recebido_em, meta_resposta_seg,
                                 meta_atendimento_seg)
           VALUES ($1, $2, $3, $4, $5, $6, 'aguardando', $7, $8, $9, $10, $11, $12) RETURNING id`,
          [
            msg.id,
            salaId,
            msg.pedido,
            msg.descricao,
            msg.prioridade,
            areaIds[0],
            msg.tentativa,
            msg.hora ?? null,
            semRota,
            recebidoEm,
            meta.resposta,
            meta.atendimento,
          ],
        );
        const id = ins.rows[0]!.id;
        await c.query(
          "INSERT INTO chamado_areas (chamado_id, area_id) SELECT $1, unnest($2::uuid[])",
          [id, areaIds],
        );
        await this.evento(c, id, "criado", null, null, {
          tentativa: msg.tentativa,
          horaBotoeira: msg.hora ?? null,
        });
        if (semRota)
          await this.evento(c, id, "sem_rota", null, areaIds[0]!, { pedido: msg.pedido });
        // Pedido novo com outro aberto na sala: os dois valem (D4), mas a botoeira so acompanha o novo.
        const desvinculados = await this.marcarDesvinculados(c, salaId, "pedido_novo", id);
        return { chamadoId: id, novo: true, semRota, desvinculados, responder: null };
      });

      if (r.responder) await this.responderBotoeira(msg.sala, r.responder);
      if (r.chamadoId) await this.notificarEntrada(r.chamadoId, r.novo, r.semRota);
      await this.avisarDesvinculados(r.desvinculados, "pedido_novo");
      return { chamadoId: r.chamadoId, novo: r.novo };
    } catch (e) {
      // corrida rara com outro processo: o indice unico garante 1 chamado aberto; tenta de novo como reenvio
      if (ehViolacaoUnica(e) && !repetindo) return this.processarChamado(msg, recebidoEm, true);
      throw e;
    }
  }

  /** Cancelamento feito pela sala (RF06 / T04). */
  receberCancelamento(msg: MensagemCancelamento): Promise<string | null> {
    return this.emSerie(async () => {
      const { rows } = await this.db.query<{ id: string }>(
        `UPDATE chamados c SET status = 'cancelado', cancelado_em = now(), atualizado_em = now()
           FROM salas s
          WHERE s.id = c.sala_id AND s.codigo = $1 AND c.origem_id = $2 AND c.status = ANY($3)
         RETURNING c.id`,
        [msg.sala, msg.id, STATUS_ABERTOS],
      );
      const id = rows[0]?.id;
      if (!id) {
        this.log.warn(`cancelamento sem chamado aberto: ${msg.sala}/${msg.id}`);
        return null;
      }
      await this.evento(this.db, id, "cancelado", null, null, { origem: "sala" });
      const dto = await this.buscar(this.db, id);
      if (dto)
        this.hub.enviarParaAreas(
          dto.areas.map((a) => a.id),
          { tipo: "chamado.cancelado", dados: dto },
        );
      await this.avisos.resolverDoChamado(id, ["botoeira_desvinculada", "escalonamento"]);
      return id;
    });
  }

  /**
   * A botoeira avisou que esta ociosa (estado "ocioso"): ela nao acompanha mais nenhum chamado da
   * sala, por exemplo porque reiniciou. Os chamados abertos continuam valendo e ficam MARCADOS, e a
   * gestao e avisada. Nunca cancela: a queda de energia nao resolve o problema da sala.
   * (Substitui a antiga reconciliacao, que cancelava o chamado.)
   */
  desvincularDaSala(salaCodigo: string, motivo: MotivoDesvinculo = "reinicio"): Promise<string[]> {
    return this.emSerie(async () => {
      const ids = await emTransacao(this.db, async (c) => {
        const sala = await c.query<{ id: string }>("SELECT id FROM salas WHERE codigo = $1", [
          salaCodigo,
        ]);
        if (!sala.rows[0]) return [];
        await travarSala(c, sala.rows[0].id);
        return this.marcarDesvinculados(c, sala.rows[0].id, motivo, null);
      });
      if (ids.length)
        this.log.warn(
          `botoeira ${salaCodigo} deixou de acompanhar ${ids.length} chamado(s) (${motivo})`,
        );
      await this.avisarDesvinculados(ids, motivo);
      return ids;
    });
  }

  /**
   * A botoeira diz que esta em "a caminho" (ao conectar, ou ao religar com o chamado retomado da
   * flash), mas o chamado mais recente da sala ja foi concluido: o "concluido" nao chegou a ela.
   * Responde de novo, para a tela nao ficar presa em "A caminho". Em "aguardando" isso nao e
   * preciso: a botoeira reenvia o chamado e o reenvio ja recebe o fim (processarChamado).
   */
  conferirBotoeiraACaminho(salaCodigo: string): Promise<boolean> {
    return this.emSerie(async () => {
      const { rows } = await this.db.query<{ status: StatusChamado }>(
        `SELECT c.status FROM chamados c JOIN salas s ON s.id = c.sala_id
          WHERE s.codigo = $1 ORDER BY c.recebido_em DESC LIMIT 1`,
        [salaCodigo],
      );
      if (rows[0]?.status !== "atendido") return false;
      this.log.warn(
        `botoeira ${salaCodigo} ainda em "a caminho" com o chamado concluido: reenviando o fim`,
      );
      await this.responderBotoeira(salaCodigo, "concluido");
      return true;
    });
  }

  // ========================= ESCALONAMENTO (agendador) =====================

  /**
   * Chamados aguardando ha mais que cada etapa (multiplo da meta de resposta, ou minutos fixos da
   * area principal) ganham o evento `escalonado`, uma vez por etapa, e o aviso para os lideres ou a
   * gestao. Nunca muda o status nem as areas (regra 4). Fora do expediente da area, so emergencia.
   * Olha so as ultimas 24 h: um chamado esquecido ha dias nao gera aviso novo a cada minuto.
   */
  async escalonar(agora: Date, fuso: string): Promise<number> {
    const { rows } = await this.db.query<{
      id: string;
      area_principal_id: string;
      prioridade: "normal" | "alta";
      recebido_em: Date;
      meta_resposta_seg: number | null;
    }>(
      `SELECT id, area_principal_id, prioridade, recebido_em, meta_resposta_seg FROM chamados
        WHERE status = 'aguardando' AND recebido_em <= $1::timestamptz
          AND recebido_em > $1::timestamptz - interval '24 hours'`,
      [agora],
    );
    let escalonados = 0;
    for (const c of rows) {
      const { etapas } = await this.config.obter("escalonamento", c.area_principal_id);
      if (etapas.length === 0) continue;
      if (
        c.prioridade !== "alta" &&
        !dentroDoExpediente(await this.config.obter("expediente", c.area_principal_id), agora, fuso)
      )
        continue;
      const meta = c.meta_resposta_seg ?? 600;
      const espera = (agora.getTime() - c.recebido_em.getTime()) / 1000;
      for (const [i, e] of etapas.entries()) {
        const prazo = prazoDaEtapa(e, meta);
        if (espera < prazo) continue;
        const etapa = i + 1;
        const ins = await this.db.query(
          `INSERT INTO chamado_eventos (chamado_id, tipo, detalhe, criado_em)
           VALUES ($1, 'escalonado', $2, $3)
           ON CONFLICT (chamado_id, ((detalhe->>'etapa')::int)) WHERE tipo = 'escalonado' DO NOTHING
           RETURNING id`,
          [c.id, { etapa, avisar: e.avisar, prazoSeg: prazo }, agora],
        );
        if (!ins.rowCount) continue;
        escalonados++;
        const dto = await this.buscar(this.db, c.id);
        if (!dto) continue;
        const areaIds = dto.areas.map((a) => a.id);
        await this.avisos.abrir({
          tipo: "escalonamento",
          chave: `escalonamento:${dto.id}:${etapa}`,
          severidade: dto.prioridade === "alta" || etapa > 1 ? "critico" : "atencao",
          areaIds,
          salaId: dto.sala.id,
          chamadoId: dto.id,
          titulo: `${dto.sala.nome}: chamado sem resposta`,
          texto: `"${dto.descricao}" espera há ${Math.floor(espera / 60)} min (meta de ${Math.round(meta / 60)} min).`,
          dados: { etapa, prazoSeg: prazo },
          para: [e.avisar],
        });
        this.hub.enviarParaAreas(areaIds, { tipo: "chamado.atualizado", dados: dto });
      }
    }
    return escalonados;
  }

  // ========================= CONSULTAS (app) ===============================

  /** Ate 500 por pagina; a exportacao pede um maximo maior. */
  async listar(u: UsuarioAtual, f: FiltrosChamados = {}, maximo = 500): Promise<ChamadoDto[]> {
    const where: string[] = [];
    const p: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      p.push(v);
      where.push(sql.replace("?", `$${p.length}`));
    };

    // ISOLAMENTO: fora da gestao, so os chamados das areas do escopo (regra 1)
    const escopo = areasDoEscopo(u);
    if (escopo)
      add(
        "EXISTS (SELECT 1 FROM chamado_areas ca WHERE ca.chamado_id = c.id AND ca.area_id = ANY(?::uuid[]))",
        escopo,
      );
    if (f.ids?.length) add("c.id = ANY(?::uuid[])", f.ids);
    if (f.areaIds?.length) {
      const areas = await resolverFiltroDeAreas(this.db, u, f.areaIds, "listar", "chamado");
      add(
        "EXISTS (SELECT 1 FROM chamado_areas ca WHERE ca.chamado_id = c.id AND ca.area_id = ANY(?::uuid[]))",
        areas,
      );
    }
    if (f.status?.length) add("c.status = ANY(?)", f.status);
    if (f.prioridade) add("c.prioridade = ?", f.prioridade);
    if (f.pedido) add("c.pedido = ?", f.pedido);
    if (f.assumidoPor) add("c.assumido_por = ?", f.assumidoPor);
    if (f.antes) add("c.recebido_em < ?", f.antes);
    if (f.q) {
      const termo = `%${f.q.replace(/[!%_]/g, (x) => "!" + x)}%`;
      add(
        `concat_ws(' ', c.pedido, c.descricao, s.nome, s.codigo, c.observacao) ILIKE ? ESCAPE '!'`,
        termo,
      );
    }
    if (f.de) add("c.recebido_em >= ?", f.de);
    if (f.ate) add("c.recebido_em <= ?", f.ate);
    if (f.sala) add("s.codigo = ?", f.sala);
    if (f.area)
      add(
        "EXISTS (SELECT 1 FROM chamado_areas ca JOIN areas a ON a.id = ca.area_id WHERE ca.chamado_id = c.id AND a.codigo = ?)",
        f.area,
      );

    const ordem =
      f.ordem === "fila"
        ? `(c.prioridade = 'alta') DESC, c.recebido_em ASC` // emergencia no topo, depois mais antigo
        : "c.recebido_em DESC";
    const limite = Math.min(Math.max(f.limite ?? 200, 1), maximo);
    const { rows } = await this.db.query<Linha>(
      `${SELECT_CHAMADO} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY ${ordem} LIMIT ${limite}`,
      p,
    );
    return rows.map(paraDto);
  }

  /** Os chamados da sala hoje (no fuso), so das areas que a pessoa ve (regra 1). */
  private async mesmaSala(u: UsuarioAtual, dto: ChamadoDto, fuso: string) {
    const escopo = areasDoEscopo(u);
    const { rows } = await this.db.query<{
      id: string;
      pedido: string;
      descricao: string;
      status: StatusChamado;
      recebido_em: Date;
      observacao: string | null;
      hoje: boolean;
    }>(
      `SELECT c.id, c.pedido, c.descricao, c.status, c.recebido_em, c.observacao,
              (c.recebido_em AT TIME ZONE $3)::date = (now() AT TIME ZONE $3)::date AS hoje
         FROM chamados c
        WHERE c.sala_id = $1
          AND (c.id = $2 OR $4::uuid[] IS NULL OR EXISTS (SELECT 1 FROM chamado_areas ca
                WHERE ca.chamado_id = c.id AND ca.area_id = ANY($4::uuid[])))
        ORDER BY c.recebido_em DESC LIMIT 51`,
      [dto.sala.id, dto.id, fuso, escopo],
    );
    // o proprio chamado so conta em "hoje" se foi recebido hoje
    const hoje = rows.filter((r) => r.hoje);
    return {
      hojeTotal: hoje.length,
      hojeMesmoPedido: hoje.filter((r) => r.pedido === dto.pedido).length,
      ultimos: rows
        .filter((r) => r.id !== dto.id)
        .slice(0, 5)
        .map((r) => ({
          id: r.id,
          pedido: r.pedido,
          descricao: r.descricao,
          status: r.status,
          recebidoEm: r.recebido_em.toISOString(),
          observacao: r.observacao,
        })),
    };
  }

  /** O que a pessoa esta atendendo e o que ela concluiu hoje (no fuso da operacao). */
  async meus(
    u: UsuarioAtual,
    fuso: string,
  ): Promise<{ emAndamento: ChamadoDto[]; concluidosHoje: ChamadoDto[] }> {
    const { rows } = await this.db.query<Linha>(
      `${SELECT_CHAMADO}
        WHERE c.assumido_por = $1
          AND (c.status = 'a_caminho'
               OR (c.status = 'atendido'
                   AND (c.concluido_em AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date))
        ORDER BY c.status = 'a_caminho' DESC, COALESCE(c.concluido_em, c.assumido_em) DESC`,
      [u.id, fuso],
    );
    const todos = rows.map(paraDto);
    return {
      emAndamento: todos.filter((c) => c.status === "a_caminho"),
      concluidosHoje: todos.filter((c) => c.status === "atendido"),
    };
  }

  async detalhar(
    u: UsuarioAtual,
    id: string,
    fuso = "America/Sao_Paulo",
  ): Promise<ChamadoDetalheDto> {
    const dto = await this.buscarVisivel(this.db, u, id, "ver");
    const { rows } = await this.db.query<{
      tipo: string;
      criado_em: Date;
      usuario_id: string | null;
      usuario_nome: string | null;
      area_codigo: string | null;
      area_nome: string | null;
      detalhe: Record<string, unknown> | null;
    }>(
      `SELECT e.tipo, e.criado_em, e.usuario_id, u.nome AS usuario_nome, a.codigo AS area_codigo, a.nome AS area_nome, e.detalhe
         FROM chamado_eventos e
         LEFT JOIN usuarios u ON u.id = e.usuario_id
         LEFT JOIN areas a ON a.id = e.area_id
        WHERE e.chamado_id = $1 ORDER BY e.criado_em, e.id`,
      [id],
    );
    return {
      ...dto,
      mesmaSala: await this.mesmaSala(u, dto, fuso),
      eventos: rows.map((e) => ({
        tipo: e.tipo,
        criadoEm: e.criado_em.toISOString(),
        usuario: e.usuario_id ? { id: e.usuario_id, nome: e.usuario_nome ?? "" } : null,
        area: e.area_codigo ? { codigo: e.area_codigo, nome: e.area_nome ?? "" } : null,
        detalhe: e.detalhe,
      })),
    };
  }

  // ========================= ACOES (app) ===================================

  /** "A caminho": o primeiro assume; os outros recebem 409 com quem assumiu (RF04, RF09, T11). */
  async aCaminho(u: UsuarioAtual, id: string): Promise<ResultadoAcao> {
    const { dto, avisarBotoeira } = await emTransacao(this.db, async (c) => {
      await travarSalaDoChamado(c, id);
      const atual = await this.buscarVisivel(c, u, id, "a_caminho", true); // FOR UPDATE serializa os agentes
      if (atual.status === "a_caminho")
        throw conflito(
          "ja_assumido",
          `Em atendimento por ${atual.assumidoPor?.nome ?? "outra pessoa"}`,
          {
            assumidoPor: atual.assumidoPor,
          },
        );
      if (atual.status !== "aguardando")
        throw conflito("encerrado", "Este chamado já foi encerrado");

      const avisar = await this.ehOChamadoAtivoDaSala(c, id);
      await c.query(
        `UPDATE chamados SET status = 'a_caminho', assumido_por = $2, assumido_em = now(), atualizado_em = now() WHERE id = $1`,
        [id, u.id],
      );
      await this.evento(c, id, "a_caminho", u.id, this.areaDoUsuario(u, atual), null);
      return { dto: (await this.buscar(c, id))!, avisarBotoeira: avisar };
    });
    return this.posAcao(dto, avisarBotoeira, "a_caminho");
  }

  /** "Concluir": so quem assumiu, ou gestor/administrador (RF05). */
  async concluir(
    u: UsuarioAtual,
    id: string,
    nota: { observacao?: string; etiquetas?: string[] } = {},
  ): Promise<ResultadoAcao> {
    const { dto, avisarBotoeira } = await emTransacao(this.db, async (c) => {
      await travarSalaDoChamado(c, id);
      const atual = await this.buscarVisivel(c, u, id, "concluir", true);
      if (atual.status === "aguardando")
        throw conflito("nao_assumido", 'Toque em "A caminho" antes de concluir');
      if (atual.status !== "a_caminho")
        throw conflito("encerrado", "Este chamado já foi encerrado");
      if (atual.assumidoPor?.id !== u.id && !tem(u, "chamados.concluir_de_outros"))
        throw proibido(
          `Somente ${atual.assumidoPor?.nome ?? "quem assumiu"} ou a gestão pode concluir`,
        );

      const avisar = await this.ehOChamadoAtivoDaSala(c, id);
      const etiquetas = [...new Set((nota.etiquetas ?? []).map((e) => e.toLowerCase()))];
      await c.query(
        `UPDATE chamados SET status = 'atendido', concluido_em = now(), atualizado_em = now(),
                observacao = $2, etiquetas = $3 WHERE id = $1`,
        [id, nota.observacao || null, etiquetas],
      );
      await this.evento(
        c,
        id,
        "concluido",
        u.id,
        this.areaDoUsuario(u, atual),
        nota.observacao || etiquetas.length
          ? { observacao: nota.observacao || null, etiquetas }
          : null,
      );
      return { dto: (await this.buscar(c, id))!, avisarBotoeira: avisar };
    });
    return this.posAcao(dto, avisarBotoeira, "concluido");
  }

  /**
   * Transferencia entre areas (RF14 e D6). O agente tira so as areas dele; gestor e administrador
   * tiram todas, menos a Gestao. A Gestao nunca sai: numa emergencia, ela continua acompanhando.
   */
  async transferir(
    u: UsuarioAtual,
    id: string,
    areaCodigo: string,
    motivo?: string,
  ): Promise<ChamadoDto> {
    const { antes, depois, destino, avisos } = await emTransacao(this.db, async (c) => {
      await travarSalaDoChamado(c, id);
      const atual = await this.buscarVisivel(c, u, id, "transferir", true);
      if (atual.status !== "aguardando")
        throw conflito(
          "nao_transferivel",
          "Só é possível transferir chamados que ainda não foram assumidos",
        );
      const area = await c.query<{ id: string }>(
        "SELECT id FROM areas WHERE codigo = $1 AND ativa",
        [areaCodigo],
      );
      const destino = area.rows[0]?.id;
      if (!destino) throw invalido("Área de destino inexistente ou inativa");

      const gestao = await idDaArea(c, "gestao");
      const atuais = atual.areas.map((a) => a.id);
      // A Gestao nunca sai, nem quando quem transfere tambem e da Gestao.
      const saem = atuais.filter((a) => a !== destino && a !== gestao && alcanca(u, [a]));
      const ficam = atuais.filter((a) => !saem.includes(a));
      if (saem.length === 0 && ficam.includes(destino))
        throw invalido("O chamado já está nessa área");

      if (saem.length)
        await c.query(
          "DELETE FROM chamado_areas WHERE chamado_id = $1 AND area_id = ANY($2::uuid[])",
          [id, saem],
        );
      await c.query(
        "INSERT INTO chamado_areas (chamado_id, area_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [id, destino],
      );
      await c.query(
        "UPDATE chamados SET area_principal_id = $2, atualizado_em = now() WHERE id = $1",
        [id, destino],
      );
      await this.evento(c, id, "transferido", u.id, destino, {
        de: atual.areas.filter((a) => saem.includes(a.id)).map((a) => a.codigo),
        para: areaCodigo,
        mantidas: atual.areas.filter((a) => ficam.includes(a.id)).map((a) => a.codigo),
        ...(motivo ? { motivo } : {}),
      });
      const avisos = await this.avisos.acompanharChamado(c, id);
      return { antes: atual, depois: (await this.buscar(c, id))!, destino, avisos };
    });

    const antesIds = antes.areas.map((a) => a.id);
    const depoisIds = depois.areas.map((a) => a.id);
    const sairam = antesIds.filter((a) => !depoisIds.includes(a));
    const ficaram = depoisIds.filter((a) => antesIds.includes(a));
    // quem saiu recebe chamado.removido, que tambem faz o console buscar os avisos de novo
    this.hub.enviarParaAreas(sairam, { tipo: "chamado.removido", dados: { id } });
    this.hub.enviarParaAreas(ficaram, { tipo: "chamado.atualizado", dados: depois });
    await this.avisos.avisarMudancaDeAreas(avisos);
    if (!antesIds.includes(destino)) {
      this.hub.enviarParaAreas([destino], { tipo: "chamado.novo", dados: depois });
      void this.push
        .paraAreas([destino], {
          titulo: depois.sala.nome,
          corpo: depois.descricao,
          dados: { chamadoId: id },
          emergencia: depois.prioridade === "alta",
          registro: { motivo: "transferencia", chamadoId: id },
        })
        .catch((e) => this.log.error(`push: ${(e as Error).message}`));
    }
    return depois;
  }

  // ========================= INTERNOS ======================================

  /** Processa mensagens da botoeira uma de cada vez (ordem de chegada preservada). */
  private emSerie<T>(fn: () => Promise<T>): Promise<T> {
    const r = this.fila.then(fn, fn);
    this.fila = r.catch(() => undefined);
    return r;
  }

  private async buscar(
    db: Executor,
    id: string,
    paraAtualizar = false,
  ): Promise<ChamadoDto | null> {
    const { rows } = await db.query<Linha>(
      `${SELECT_CHAMADO} WHERE c.id = $1 ${paraAtualizar ? "FOR UPDATE OF c" : ""}`,
      [id],
    );
    return rows[0] ? paraDto(rows[0]) : null;
  }

  /**
   * Busca respeitando o isolamento: chamado de outra area responde 404, como se nao existisse,
   * e a tentativa vai para a auditoria (T08 / T10).
   */
  private async buscarVisivel(
    db: Executor,
    u: UsuarioAtual,
    id: string,
    acao: string,
    paraAtualizar = false,
  ): Promise<ChamadoDto> {
    if (!ehUuid(id)) throw naoEncontrado("Chamado não encontrado");
    const dto = await this.buscar(db, id, paraAtualizar);
    if (!dto) throw naoEncontrado("Chamado não encontrado");
    if (
      !alcanca(
        u,
        dto.areas.map((a) => a.id),
      )
    ) {
      this.log.warn(`acesso negado por area: usuario=${u.id} acao=${acao} chamado=${id}`);
      // fora da transacao (this.db): o registro de auditoria nao pode sumir no ROLLBACK
      await negarAcesso(
        this.db,
        u,
        { acao, recurso: "chamado", recursoId: id },
        "Chamado não encontrado",
      );
    }
    return dto;
  }

  /**
   * A botoeira so acompanha 1 chamado: so responde se este for o aberto mais recente da sala que
   * ela ainda acompanha. Um chamado desvinculado nunca recebe resposta (a tela da botoeira
   * mostraria "A caminho" para outro pedido, ou para nenhum).
   */
  private async ehOChamadoAtivoDaSala(c: pg.PoolClient, id: string): Promise<boolean> {
    const { rows } = await c.query<{ id: string }>(
      `SELECT c2.id FROM chamados c1
         JOIN chamados c2 ON c2.sala_id = c1.sala_id AND c2.status = ANY($2) AND c2.botoeira_desvinculada_em IS NULL
        WHERE c1.id = $1 ORDER BY c2.recebido_em DESC LIMIT 1`,
      [id, STATUS_ABERTOS],
    );
    return rows[0]?.id === id;
  }

  /** Marca os chamados abertos da sala que a botoeira deixou de acompanhar (na transacao). */
  private async marcarDesvinculados(
    c: Executor,
    salaId: string,
    motivo: MotivoDesvinculo,
    excetoId: string | null,
  ): Promise<string[]> {
    const { rows } = await c.query<{ id: string }>(
      `UPDATE chamados SET botoeira_desvinculada_em = now(), atualizado_em = now()
        WHERE sala_id = $1 AND status = ANY($2) AND botoeira_desvinculada_em IS NULL
          AND ($3::uuid IS NULL OR id <> $3)
       RETURNING id`,
      [salaId, STATUS_ABERTOS, excetoId],
    );
    for (const { id } of rows)
      await this.evento(c, id, "botoeira_desvinculada", null, null, { motivo });
    return rows.map((r) => r.id);
  }

  /**
   * Depois do commit: atualiza as filas e avisa a gestao. Em emergencia, tambem por push, para as
   * areas do chamado e a gestao (quem esta indo precisa saber que a sala nao ve mais a resposta).
   */
  private async avisarDesvinculados(ids: string[], motivo: MotivoDesvinculo): Promise<void> {
    for (const id of ids) {
      const dto = await this.buscar(this.db, id);
      if (!dto) continue;
      const areaIds = dto.areas.map((a) => a.id);
      this.hub.enviarParaAreas(areaIds, { tipo: "chamado.atualizado", dados: dto });
      await this.avisos.abrir({
        tipo: "botoeira_desvinculada",
        chave: `botoeira_desvinculada:${dto.id}`,
        severidade: dto.prioridade === "alta" ? "critico" : "atencao",
        areaIds,
        salaId: dto.sala.id,
        chamadoId: dto.id,
        titulo: `${dto.sala.nome}: a botoeira não acompanha mais o chamado`,
        texto:
          motivo === "reinicio"
            ? `A botoeira voltou à tela inicial. O chamado "${dto.descricao}" continua aberto: alguém precisa ir até a sala.`
            : `A sala fez outro pedido. O chamado "${dto.descricao}" continua aberto.`,
        dados: { motivo, prioridade: dto.prioridade, descricao: dto.descricao },
      });
      if (dto.prioridade === "alta")
        void this.push
          .paraAreasEGestao(areaIds, {
            titulo: `EMERGÊNCIA - ${dto.sala.nome}`,
            corpo:
              motivo === "reinicio"
                ? "A botoeira voltou à tela inicial e não acompanha mais o chamado. Ele continua aberto."
                : "A sala fez outro pedido. A emergência continua aberta.",
            dados: { chamadoId: dto.id, prioridade: dto.prioridade },
            emergencia: true,
            registro: { motivo: "emergencia", chamadoId: dto.id },
          })
          .catch((e) => this.log.error(`push: ${(e as Error).message}`));
    }
  }

  /** Resposta para a botoeira fora de uma acao do app (reenvio de encerrado, estado desatualizado). */
  private async responderBotoeira(
    salaCodigo: string,
    status: "a_caminho" | "concluido",
  ): Promise<void> {
    const ok = await this.publicador.responder(salaCodigo, status).catch(() => false);
    if (!ok) this.log.error(`nao foi possivel avisar a botoeira ${salaCodigo} (${status})`);
  }

  private areaDoUsuario(u: UsuarioAtual, ch: ChamadoDto): string | null {
    return ch.areas.find((a) => u.areaIds.includes(a.id))?.id ?? ch.areas[0]?.id ?? null;
  }

  private async posAcao(
    dto: ChamadoDto,
    avisarBotoeira: boolean,
    status: "a_caminho" | "concluido",
  ): Promise<ResultadoAcao> {
    let respostaEnviada = false;
    if (avisarBotoeira) {
      respostaEnviada = await this.publicador.responder(dto.sala.codigo, status).catch(() => false);
      if (!respostaEnviada) {
        this.log.error(`nao foi possivel avisar a botoeira ${dto.sala.codigo} (${status})`);
        await this.evento(this.db, dto.id, "resposta_nao_enviada", null, null, { status });
      }
    }
    this.hub.enviarParaAreas(
      dto.areas.map((a) => a.id),
      { tipo: "chamado.atualizado", dados: dto },
    );
    await this.avisos.resolverDoChamado(
      dto.id,
      status === "concluido" ? ["botoeira_desvinculada", "escalonamento"] : ["escalonamento"],
    );
    return { chamado: dto, respostaEnviada };
  }

  private async notificarEntrada(id: string, novo: boolean, semRota: boolean): Promise<void> {
    const dto = await this.buscar(this.db, id);
    if (!dto) return;
    const areaIds = dto.areas.map((a) => a.id);
    if (!novo) {
      this.hub.enviarParaAreas(areaIds, { tipo: "chamado.atualizado", dados: dto });
      return;
    }
    this.hub.enviarParaAreas(areaIds, { tipo: "chamado.novo", dados: dto });
    await this.avisos.resolverPorCondicao([`sala_sem_chamado:${dto.sala.id}`]);
    // o push segue o turno e o expediente de cada area (notificacoes/destinatarios.ts)
    const pushes: Promise<unknown>[] = [
      this.pushDeChamado.enviar(dto, {
        titulo: dto.prioridade === "alta" ? `EMERGÊNCIA - ${dto.sala.nome}` : dto.sala.nome,
        corpo: dto.descricao,
        dados: { chamadoId: dto.id, prioridade: dto.prioridade },
        emergencia: dto.prioridade === "alta",
        registro: {
          motivo: dto.prioridade === "alta" ? "emergencia" : "chamado",
          chamadoId: dto.id,
          desde: new Date(dto.recebidoEm),
        },
      }),
    ];
    if (semRota) {
      // T09: a Gestao e avisada de que falta cadastrar a rota (um aviso por pedido; repete, soma)
      await this.avisos.abrir({
        tipo: "sem_rota",
        chave: `sem_rota:${dto.pedido}`,
        severidade: "atencao",
        chamadoId: dto.id,
        salaId: dto.sala.id,
        titulo: "Rota não cadastrada",
        texto: `Pedido "${dto.pedido}" de ${dto.sala.nome} foi para a Triagem`,
        dados: { pedido: dto.pedido, prioridade: dto.prioridade },
      });
    }
    void Promise.all(pushes).catch((e) => this.log.error(`push: ${(e as Error).message}`));
  }

  private async evento(
    db: Executor,
    chamadoId: string,
    tipo: string,
    usuarioId: string | null,
    areaId: string | null,
    detalhe: Record<string, unknown> | null,
  ): Promise<void> {
    await db.query(
      "INSERT INTO chamado_eventos (chamado_id, tipo, usuario_id, area_id, detalhe) VALUES ($1, $2, $3, $4, $5)",
      [chamadoId, tipo, usuarioId, areaId, detalhe],
    );
  }
}
