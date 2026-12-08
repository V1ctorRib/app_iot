// Configuracoes da operacao: valor da area > valor global > padrao do contrato. Com cache em
// memoria, limpo a cada alteracao (os testes limpam pelo limpar()).
import {
  CONFIG_POR_AREA,
  PADROES_DE_CONFIGURACAO,
  SCHEMAS_DE_CONFIGURACAO,
  type ChaveConfiguracao,
  type Configuracoes,
  type EntradaConfiguracaoDto,
} from "@botoeira/contrato";
import type { Db, Executor } from "../../compartilhado/db.js";
import { invalido } from "../../compartilhado/erros.js";

interface Linha {
  chave: ChaveConfiguracao;
  area_id: string | null;
  valor: unknown;
  atualizado_em: Date;
  atualizado_por: string | null;
  atualizado_por_nome: string | null;
}

export const porArea = (chave: ChaveConfiguracao) => CONFIG_POR_AREA.includes(chave);

/** Valida o valor de uma chave pelo schema do contrato (400 com os campos, se nao servir). */
export function validarValor<K extends ChaveConfiguracao>(
  chave: K,
  valor: unknown,
): Configuracoes[K] {
  const r = SCHEMAS_DE_CONFIGURACAO[chave].safeParse(valor);
  if (!r.success)
    throw invalido(r.error.issues[0]?.message ?? "Valor inválido", {
      campos: r.error.issues.map((i) => ({ campo: i.path.join("."), mensagem: i.message })),
    });
  return r.data as Configuracoes[K];
}

export class ServicoConfiguracoes {
  private cache: Promise<Map<string, Linha>> | null = null;

  constructor(private db: Db) {}

  limparCache(): void {
    this.cache = null;
  }

  private linhas(): Promise<Map<string, Linha>> {
    this.cache ??= this.db
      .query<Linha>(
        `SELECT c.chave, c.area_id, c.valor, c.atualizado_em, c.atualizado_por,
                u.nome AS atualizado_por_nome
           FROM configuracoes c LEFT JOIN usuarios u ON u.id = c.atualizado_por`,
      )
      .then(({ rows }) => new Map(rows.map((r) => [`${r.chave}:${r.area_id ?? ""}`, r])))
      .catch((e: unknown) => {
        this.cache = null;
        throw e;
      });
    return this.cache;
  }

  /** O valor que vale para a area (ou o global, sem area). */
  async obter<K extends ChaveConfiguracao>(
    chave: K,
    areaId?: string | null,
  ): Promise<Configuracoes[K]> {
    return (await this.entrada(chave, areaId)).valor as Configuracoes[K];
  }

  async entrada(chave: ChaveConfiguracao, areaId?: string | null): Promise<EntradaConfiguracaoDto> {
    const m = await this.linhas();
    const daArea = areaId && porArea(chave) ? m.get(`${chave}:${areaId}`) : undefined;
    const global = m.get(`${chave}:`);
    const linha = daArea ?? global;
    return {
      chave,
      valor: linha ? linha.valor : PADROES_DE_CONFIGURACAO[chave],
      origem: daArea ? "area" : global ? "global" : "padrao",
      atualizadoEm: linha?.atualizado_em.toISOString() ?? null,
      atualizadoPor: linha?.atualizado_por
        ? { id: linha.atualizado_por, nome: linha.atualizado_por_nome ?? "" }
        : null,
    };
  }

  /** O valor gravado exatamente nessa chave e area (sem herdar), para a auditoria. */
  async gravado(c: Executor, chave: ChaveConfiguracao, areaId: string | null): Promise<unknown> {
    const { rows } = await c.query<{ valor: unknown }>(
      `SELECT valor FROM configuracoes WHERE chave = $1 AND area_id IS NOT DISTINCT FROM $2 FOR UPDATE`,
      [chave, areaId],
    );
    return rows[0]?.valor ?? null;
  }

  async gravar(
    c: Executor,
    chave: ChaveConfiguracao,
    areaId: string | null,
    valor: unknown,
    por: string | null,
  ): Promise<void> {
    if (valor === null) {
      await c.query(
        "DELETE FROM configuracoes WHERE chave = $1 AND area_id IS NOT DISTINCT FROM $2",
        [chave, areaId],
      );
      return;
    }
    await c.query(
      `INSERT INTO configuracoes (chave, area_id, valor, atualizado_por) VALUES ($1, $2, $3, $4)
       ON CONFLICT (chave, area_id) DO UPDATE
         SET valor = EXCLUDED.valor, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por`,
      [chave, areaId, JSON.stringify(valor), por],
    );
  }
}
