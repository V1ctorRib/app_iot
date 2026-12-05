// Auditoria administrativa (ADR-0005). Toda escrita administrativa passa por mudar(): a entrada e
// gravada na MESMA transacao da mudanca, e uma mudanca sem entrada e recusada.
import { randomUUID } from "node:crypto";
import type { AuditoriaDto } from "@botoeira/contrato";
import type pg from "pg";
import type { Origem } from "../../compartilhado/contexto.js";
import { emTransacao, ehViolacaoUnica, type Db, type Executor } from "../../compartilhado/db.js";
import { conflito, naoEncontrado } from "../../compartilhado/erros.js";
import type { UsuarioAtual } from "../../compartilhado/tipos.js";

export interface ContextoAuditoria {
  /** Quem fez. Nulo: o proprio sistema (ex.: retencao). */
  ator: Pick<UsuarioAtual, "id" | "nome" | "perfil"> | null;
  origem: Origem;
  motivo?: string | null;
  loteId?: string | null;
}

export interface Registro {
  acao: string;
  recurso: string;
  recursoId: string | null;
  /** Retrato antes e depois, tirado dos DTOs: nunca senha, hash ou token. */
  antes: unknown;
  depois: unknown;
}

export type Auditar = (r: Registro) => Promise<string>;

/**
 * Como desfazer uma acao. `atual` le o estado de agora (com FOR UPDATE); se nao for igual ao
 * `depois` da entrada, alguem mudou depois e o desfazer e recusado (409 mudou_depois).
 */
export interface Desfazedor {
  atual(c: pg.PoolClient, recursoId: string): Promise<unknown>;
  restaurar(c: pg.PoolClient, recursoId: string, antes: unknown): Promise<void>;
  /** Efeito depois do commit (ex.: derrubar o WebSocket de quem mudou de area). */
  depois?(recursoId: string): void;
}

/** Compara dois retratos sem depender da ordem das chaves. */
export function mesmoRetrato(a: unknown, b: unknown): boolean {
  const normal = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(normal)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v as object)
              .sort()
              .map((k) => [k, normal((v as Record<string, unknown>)[k])]),
          )
        : (v ?? null);
  return JSON.stringify(normal(a)) === JSON.stringify(normal(b));
}

interface LinhaAuditoria {
  id: string;
  criado_em: Date;
  ator_id: string | null;
  ator_nome: string;
  ator_perfil: string | null;
  acao: string;
  recurso: string;
  recurso_id: string | null;
  antes: unknown;
  depois: unknown;
  motivo: string | null;
  ip: string | null;
  lote_id: string | null;
  desfaz_id: string | null;
  desfeita_por: string | null;
}

export interface FiltrosAuditoria {
  acao?: string;
  recurso?: string;
  recursoId?: string;
  atorId?: string;
  de?: Date;
  ate?: Date;
  antes?: string;
  limite?: number;
}

export class ServicoAuditoria {
  private desfazedores = new Map<string, Desfazedor>();

  constructor(private db: Db) {}

  registrarDesfazedor(acao: string, d: Desfazedor): void {
    this.desfazedores.set(acao, d);
  }

  /** Abre a transacao; `fn` faz a mudanca e chama `auditar` no mesmo cliente. */
  async mudar<T>(
    ctx: ContextoAuditoria,
    fn: (c: pg.PoolClient, auditar: Auditar) => Promise<T>,
  ): Promise<T> {
    return emTransacao(this.db, async (c) => {
      let registros = 0;
      const auditar: Auditar = async (r) => {
        registros++;
        return this.gravar(c, ctx, r, null);
      };
      const resultado = await fn(c, auditar);
      if (registros === 0) throw new Error("mudança administrativa sem registro de auditoria");
      return resultado;
    });
  }

  /** Um lote (acoes em massa) compartilha o mesmo lote_id. */
  novoLote(): string {
    return randomUUID();
  }

  async listar(f: FiltrosAuditoria): Promise<AuditoriaDto[]> {
    const where: string[] = [];
    const p: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      p.push(v);
      where.push(sql.replace("?", `$${p.length}`));
    };
    if (f.acao) add("a.acao = ?", f.acao);
    if (f.recurso) add("a.recurso = ?", f.recurso);
    if (f.recursoId) add("a.recurso_id = ?", f.recursoId);
    if (f.atorId) add("a.ator_id = ?", f.atorId);
    if (f.de) add("a.criado_em >= ?", f.de);
    if (f.ate) add("a.criado_em <= ?", f.ate);
    if (f.antes) add("a.id < ?", f.antes);
    const limite = Math.min(Math.max(f.limite ?? 100, 1), 5000);
    const { rows } = await this.db.query<LinhaAuditoria>(
      `SELECT a.id::text, a.criado_em, a.ator_id, a.ator_nome, a.ator_perfil, a.acao, a.recurso,
              a.recurso_id, a.antes, a.depois, a.motivo, host(a.ip) AS ip, a.lote_id,
              a.desfaz_id::text, d.id::text AS desfeita_por
         FROM auditoria_admin a
         LEFT JOIN auditoria_admin d ON d.desfaz_id = a.id
        ${where.length ? "WHERE " + where.join(" AND ") : ""}
        ORDER BY a.id DESC LIMIT ${limite}`,
      p,
    );
    return rows.map((r) => this.paraDto(r));
  }

  /** Desfaz uma entrada: cria uma entrada nova, com o antes e o depois trocados. */
  async desfazer(ctx: ContextoAuditoria, id: string): Promise<AuditoriaDto> {
    const { rows } = await this.db.query<LinhaAuditoria>(
      `SELECT a.*, a.id::text, a.desfaz_id::text, d.id::text AS desfeita_por
         FROM auditoria_admin a LEFT JOIN auditoria_admin d ON d.desfaz_id = a.id
        WHERE a.id = $1`,
      [id],
    );
    const r = rows[0];
    if (!r) throw naoEncontrado("Registro de auditoria não encontrado");
    if (r.desfeita_por) throw conflito("ja_desfeita", "Esta mudança já foi desfeita");
    const d = this.desfazedores.get(r.acao);
    if (!d || r.desfaz_id || !r.recurso_id)
      throw conflito("nao_reversivel", "Esta mudança não pode ser desfeita por aqui");

    let novoId: string;
    try {
      novoId = await emTransacao(this.db, async (c) => {
        const atual = await d.atual(c, r.recurso_id!);
        if (!mesmoRetrato(atual, r.depois))
          throw conflito(
            "mudou_depois",
            "O item mudou depois desta alteração. Desfaça as mudanças mais novas primeiro.",
          );
        await d.restaurar(c, r.recurso_id!, r.antes);
        return this.gravar(
          c,
          ctx,
          {
            acao: r.acao,
            recurso: r.recurso,
            recursoId: r.recurso_id,
            antes: r.depois,
            depois: r.antes,
          },
          r.id,
        );
      });
    } catch (e) {
      // dois desfazer ao mesmo tempo: o indice unico deixa so um passar
      if (ehViolacaoUnica(e)) throw conflito("ja_desfeita", "Esta mudança já foi desfeita");
      throw e;
    }
    d.depois?.(r.recurso_id);
    return (await this.listar({ recurso: r.recurso, recursoId: r.recurso_id, limite: 500 })).find(
      (x) => x.id === novoId,
    )!;
  }

  private async gravar(
    c: Executor,
    ctx: ContextoAuditoria,
    r: Registro,
    desfazId: string | null,
  ): Promise<string> {
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO auditoria_admin (ator_id, ator_nome, ator_perfil, acao, recurso, recurso_id, antes,
                                    depois, motivo, ip, agente_usuario, lote_id, desfaz_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id::text`,
      [
        ctx.ator?.id ?? null,
        ctx.ator?.nome ?? "Sistema",
        ctx.ator?.perfil ?? null,
        r.acao,
        r.recurso,
        r.recursoId,
        r.antes === undefined ? null : JSON.stringify(r.antes),
        r.depois === undefined ? null : JSON.stringify(r.depois),
        ctx.motivo ?? null,
        ctx.origem.ip,
        ctx.origem.agenteUsuario,
        ctx.loteId ?? null,
        desfazId,
      ],
    );
    return rows[0]!.id;
  }

  private paraDto(r: LinhaAuditoria): AuditoriaDto {
    return {
      id: r.id,
      criadoEm: r.criado_em.toISOString(),
      ator:
        r.ator_id || r.ator_nome !== "Sistema"
          ? { id: r.ator_id ?? "", nome: r.ator_nome, perfil: r.ator_perfil }
          : null,
      acao: r.acao,
      recurso: r.recurso,
      recursoId: r.recurso_id,
      antes: r.antes,
      depois: r.depois,
      motivo: r.motivo,
      ip: r.ip,
      loteId: r.lote_id,
      desfazId: r.desfaz_id,
      desfeitaPor: r.desfeita_por,
      reversivel: !r.desfeita_por && !r.desfaz_id && this.desfazedores.has(r.acao),
    };
  }
}
