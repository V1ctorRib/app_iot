// Agendador (ADR-0007). Cada tarefa:
//  - usa pg_try_advisory_lock: com duas instancias do backend, so uma roda a tarefa;
//  - nunca roda duas vezes ao mesmo tempo no mesmo processo;
//  - grava a execucao em agendador_execucoes;
//  - nunca derruba o processo: o erro vai para o log e para eventos_sistema.
import type { Db } from "../compartilhado/db.js";
import type { Relogio } from "../compartilhado/relogio.js";
import { noFuso } from "../compartilhado/tempo.js";

export interface Tarefa {
  nome: string;
  /** Repete a cada N ms. */
  intervaloMs?: number;
  /** Ou roda uma vez por dia, a partir desta hora local. */
  diariaAs?: number;
  executar(agora: Date): Promise<unknown>;
}

export interface ResultadoExecucao {
  executou: boolean;
  ok?: boolean;
  resultado?: unknown;
  erro?: string;
}

export class Agendador {
  private tarefas = new Map<string, Tarefa>();
  private rodando = new Set<string>();
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private db: Db,
    private relogio: Relogio,
    private fuso: string,
    private log: { error(m: string): void },
  ) {}

  registrar(t: Tarefa): void {
    this.tarefas.set(t.nome, t);
  }

  get nomes(): string[] {
    return [...this.tarefas.keys()];
  }

  async executar(nome: string, agora = this.relogio.agora()): Promise<ResultadoExecucao> {
    const t = this.tarefas.get(nome);
    if (!t) throw new Error(`tarefa desconhecida: ${nome}`);
    if (this.rodando.has(nome)) return { executou: false };
    this.rodando.add(nome);
    const c = await this.db.connect();
    try {
      const trava = await c.query<{ ok: boolean }>(
        "SELECT pg_try_advisory_lock(hashtextextended('agendador:' || $1, 0)) AS ok",
        [nome],
      );
      if (!trava.rows[0]!.ok) return { executou: false };
      try {
        return await this.rodar(t, agora);
      } finally {
        await c.query("SELECT pg_advisory_unlock(hashtextextended('agendador:' || $1, 0))", [nome]);
      }
    } finally {
      c.release();
      this.rodando.delete(nome);
    }
  }

  private async rodar(t: Tarefa, agora: Date): Promise<ResultadoExecucao> {
    const inicio = Date.now();
    await this.db.query(
      `INSERT INTO agendador_execucoes (tarefa, iniciada_em) VALUES ($1, $2)
       ON CONFLICT (tarefa) DO UPDATE SET iniciada_em = EXCLUDED.iniciada_em, terminada_em = NULL,
              ok = NULL, erro = NULL, duracao_ms = NULL, resultado = NULL`,
      [t.nome, agora],
    );
    let ok = true;
    let resultado: unknown = null;
    let erro: string | undefined;
    try {
      resultado = (await t.executar(agora)) ?? null;
    } catch (e) {
      ok = false;
      erro = (e as Error).message ?? String(e);
      this.log.error(`tarefa ${t.nome} falhou: ${erro}`);
    }
    await this.db
      .query(
        `UPDATE agendador_execucoes SET terminada_em = now(), ok = $2, erro = $3, duracao_ms = $4,
                resultado = $5 WHERE tarefa = $1`,
        [t.nome, ok, erro ?? null, Date.now() - inicio, JSON.stringify(resultado)],
      )
      .catch((e: Error) => this.log.error(`agendador: ${e.message}`));
    if (!ok)
      await this.registrarEvento("tarefa_falhou", { tarefa: t.nome, erro }).catch(() => undefined);
    return ok ? { executou: true, ok, resultado } : { executou: true, ok, erro };
  }

  async registrarEvento(tipo: string, dados: unknown = null): Promise<void> {
    await this.db.query("INSERT INTO eventos_sistema (tipo, dados) VALUES ($1, $2)", [
      tipo,
      dados === null ? null : JSON.stringify(dados),
    ]);
  }

  /** A tarefa diaria ainda nao rodou hoje (no fuso) e ja passou da hora? */
  async venceuDiaria(t: Tarefa, agora: Date): Promise<boolean> {
    if (t.diariaAs === undefined) return false;
    const local = noFuso(agora, this.fuso);
    if (local.hora < t.diariaAs) return false;
    const { rows } = await this.db.query<{ iniciada_em: Date }>(
      "SELECT iniciada_em FROM agendador_execucoes WHERE tarefa = $1",
      [t.nome],
    );
    return !rows[0] || noFuso(rows[0].iniciada_em, this.fuso).data !== local.data;
  }

  iniciar(): void {
    for (const t of this.tarefas.values()) {
      if (t.intervaloMs)
        this.timers.push(
          setInterval(() => void this.executar(t.nome).catch(() => undefined), t.intervaloMs),
        );
      if (t.diariaAs !== undefined)
        this.timers.push(
          setInterval(() => {
            const agora = this.relogio.agora();
            void this.venceuDiaria(t, agora)
              .then((v) => (v ? this.executar(t.nome, agora) : undefined))
              .catch(() => undefined);
          }, 60_000),
        );
    }
  }

  parar(): void {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
  }
}
