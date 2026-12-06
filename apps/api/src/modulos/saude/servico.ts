// Saude do sistema: broker, banco, tempo real, push, botoeiras, tarefas do agendador e os ultimos
// incidentes. So numeros e estados: nenhum dado de chamado nem nome de pessoa.
import type { SaudeSistemaDto } from "@botoeira/contrato";
import type { Db } from "../../compartilhado/db.js";
import type { Relogio } from "../../compartilhado/relogio.js";
import type { HubTempoReal } from "../notificacoes/hub.js";

const iso = (d: Date | null) => d?.toISOString() ?? null;

export class ServicoSaude {
  constructor(
    private db: Db,
    private hub: HubTempoReal,
    private mqttConectado: () => boolean,
    private relogio: Relogio,
  ) {}

  async estado(): Promise<SaudeSistemaDto> {
    const agora = this.relogio.agora();
    const t0 = performance.now();
    const banco = await this.db
      .query<{ tamanho: string }>("SELECT pg_database_size(current_database()) AS tamanho")
      .then(
        (r) => ({ ok: true, tamanho: Number(r.rows[0]!.tamanho) }),
        () => ({ ok: false, tamanho: 0 }),
      );
    const latenciaMs = Math.round(performance.now() - t0);

    const broker = await this.db.query<{ ultima: Date | null; quedas: number }>(
      `SELECT (SELECT max(criado_em) FROM eventos_sistema
                WHERE tipo IN ('broker_conectado', 'broker_desconectado')) AS ultima,
              (SELECT count(*) FROM eventos_sistema WHERE tipo = 'broker_desconectado'
                  AND criado_em > $1::timestamptz - interval '24 hours')::int AS quedas`,
      [agora],
    );
    const push = await this.db.query<{
      envios: number;
      aparelhos: number;
      falhas: number;
      invalidos: number;
      mediana: number | null;
    }>(
      `SELECT count(*)::int AS envios, COALESCE(sum(tokens), 0)::int AS aparelhos,
              COALESCE(sum(falhas), 0)::int AS falhas, COALESCE(sum(invalidos), 0)::int AS invalidos,
              percentile_cont(0.5) WITHIN GROUP (ORDER BY latencia_ms) AS mediana
         FROM push_envios WHERE criado_em > $1::timestamptz - interval '24 hours'`,
      [agora],
    );
    const ultimoErro = await this.db.query<{ criado_em: Date; erro: string }>(
      "SELECT criado_em, erro FROM push_envios WHERE erro IS NOT NULL ORDER BY id DESC LIMIT 1",
    );
    const botoeiras = await this.db.query<{
      id: string;
      codigo: string;
      nome: string;
      status: string | null;
      ultimo_sinal_em: Date | null;
    }>(
      `SELECT s.id, s.codigo, s.nome, b.status, b.ultimo_sinal_em
         FROM salas s JOIN botoeiras b ON b.sala_id = s.id WHERE s.ativa ORDER BY s.nome`,
    );
    const tarefas = await this.db.query<{
      tarefa: string;
      iniciada_em: Date;
      terminada_em: Date | null;
      ok: boolean | null;
      erro: string | null;
      duracao_ms: number | null;
    }>(
      `SELECT tarefa, iniciada_em, terminada_em, ok, erro, duracao_ms
         FROM agendador_execucoes ORDER BY tarefa`,
    );
    const incidentes = await this.db.query<{
      tipo: string;
      criado_em: Date;
      dados: Record<string, unknown> | null;
    }>("SELECT tipo, criado_em, dados FROM eventos_sistema ORDER BY id DESC LIMIT 20");

    const p = push.rows[0]!;
    const offline = botoeiras.rows.filter((b) => b.status === "offline");
    return {
      geradoEm: agora.toISOString(),
      broker: {
        conectado: this.mqttConectado(),
        ultimaMudancaEm: iso(broker.rows[0]!.ultima),
        quedas24h: broker.rows[0]!.quedas,
      },
      banco: { ok: banco.ok, latenciaMs, tamanhoBytes: banco.tamanho },
      tempoReal: this.hub.estatisticas(),
      push: {
        envios24h: p.envios,
        aparelhos24h: p.aparelhos,
        falhas24h: p.falhas,
        invalidos24h: p.invalidos,
        latenciaMedianaMs: p.mediana === null ? null : Math.round(Number(p.mediana)),
        ultimoErro: ultimoErro.rows[0]
          ? { em: ultimoErro.rows[0].criado_em.toISOString(), erro: ultimoErro.rows[0].erro }
          : null,
      },
      botoeiras: {
        online: botoeiras.rows.filter((b) => b.status === "online").length,
        offline: offline.length,
        total: botoeiras.rows.length,
        offlineAgora: offline.map((b) => ({
          sala: { id: b.id, codigo: b.codigo, nome: b.nome },
          ultimoSinalEm: iso(b.ultimo_sinal_em),
        })),
      },
      tarefas: tarefas.rows.map((t) => ({
        tarefa: t.tarefa,
        iniciadaEm: t.iniciada_em.toISOString(),
        terminadaEm: iso(t.terminada_em),
        ok: t.ok,
        erro: t.erro,
        duracaoMs: t.duracao_ms,
      })),
      incidentes: incidentes.rows.map((i) => ({
        tipo: i.tipo,
        criadoEm: i.criado_em.toISOString(),
        dados: i.dados,
      })),
    };
  }
}
