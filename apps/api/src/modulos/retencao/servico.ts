// Retencao (Configuracoes > retencao): apaga, em lotes, o que passou do prazo de cada tabela.
// - Chamados so com prazo configurado (nulo: ficam para sempre, sao a base da analise), e nunca um
//   chamado aberto: o sistema nunca encerra nem some com um chamado sozinho (regra 4).
// - A auditoria administrativa so com prazo configurado, e so com a chave da retencao ligada na
//   propria transacao (o gatilho recusa qualquer outro DELETE).
import type { Configuracoes } from "@botoeira/contrato";
import { emTransacao, type Db } from "../../compartilhado/db.js";
import type { ServicoConfiguracoes } from "../configuracoes/servico.js";

const DIA_MS = 86_400_000;

interface Alvo {
  tabela: string;
  /** Condicao com $1 = limite (timestamptz). */
  condicao: string;
  limite: (r: Configuracoes["retencao"], agora: Date) => Date | null;
  auditoria?: boolean;
}

const dias = (agora: Date, n: number) => new Date(agora.getTime() - n * DIA_MS);
const meses = (agora: Date, n: number) => {
  const d = new Date(agora);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d;
};

const ALVOS: Alvo[] = [
  {
    tabela: "chamados",
    condicao: "status IN ('atendido', 'cancelado') AND recebido_em < $1",
    limite: (r, agora) => (r.chamadosMeses === null ? null : meses(agora, r.chamadosMeses)),
  },
  {
    tabela: "auditoria_admin",
    // uma entrada que desfaz outra mais nova que o limite segura a desfeita
    condicao: `criado_em < $1 AND NOT EXISTS (SELECT 1 FROM auditoria_admin x
                 WHERE x.desfaz_id = auditoria_admin.id AND x.criado_em >= $1)`,
    limite: (r, agora) =>
      r.auditoriaAdminMeses === null ? null : meses(agora, r.auditoriaAdminMeses),
    auditoria: true,
  },
  {
    tabela: "auditoria_acessos",
    condicao: "criado_em < $1",
    limite: (r, agora) => dias(agora, r.auditoriaAcessosDias),
  },
  {
    tabela: "tentativas_login",
    condicao: "criado_em < $1",
    limite: (r, agora) => dias(agora, r.tentativasLoginDias),
  },
  {
    tabela: "sessoes",
    condicao: "COALESCE(revogada_em, expira_em) < $1",
    limite: (r, agora) => dias(agora, r.sessoesDias),
  },
  {
    tabela: "tokens_uso_unico",
    condicao: "COALESCE(usado_em, expira_em) < $1",
    limite: (r, agora) => dias(agora, r.sessoesDias),
  },
  {
    tabela: "botoeira_eventos",
    condicao: "criado_em < $1",
    limite: (r, agora) => dias(agora, r.botoeiraEventosDias),
  },
  {
    tabela: "push_envios",
    condicao: "criado_em < $1",
    limite: (r, agora) => dias(agora, r.pushEnviosDias),
  },
  {
    tabela: "eventos_sistema",
    condicao: "criado_em < $1",
    limite: (r, agora) => dias(agora, r.eventosSistemaDias),
  },
];

export class ServicoRetencao {
  constructor(
    private db: Db,
    private config: ServicoConfiguracoes,
    private lote = 5000,
  ) {}

  /** Devolve quantas linhas saíram de cada tabela (as sem prazo não aparecem). */
  async executar(agora: Date): Promise<Record<string, number>> {
    const r = await this.config.obter("retencao");
    const apagadas: Record<string, number> = {};
    for (const alvo of ALVOS) {
      const limite = alvo.limite(r, agora);
      if (!limite) continue;
      let total = 0;
      for (;;) {
        // cada lote numa transacao curta, para nao segurar a tabela
        const n = await emTransacao(this.db, async (c) => {
          if (alvo.auditoria) await c.query("SET LOCAL botoeira.retencao = 'on'");
          const res = await c.query(
            `DELETE FROM ${alvo.tabela} WHERE ctid IN (
               SELECT ctid FROM ${alvo.tabela} WHERE ${alvo.condicao} LIMIT ${this.lote})`,
            [limite],
          );
          return res.rowCount ?? 0;
        });
        total += n;
        if (n < this.lote) break;
      }
      apagadas[alvo.tabela] = total;
    }
    return apagadas;
  }
}
