// Rota faltando: um pedido chegou sem rota (foi para a Triagem) varias vezes e sempre terminou na
// mesma area. Some sozinho quando a rota e criada (a regra confere a tabela de rotas atual).
import type { Redacao, Regra } from "../motor.js";
import { carregarRotas, resolverAreas } from "../../areas/roteamento.js";
import { vezes } from "../portugues.js";

export interface DadosRotaFaltando {
  pedido: string;
  ocorrencias: number;
  destinoId: string;
  destino: string;
}

export function redigirRotaFaltando(d: DadosRotaFaltando): Redacao {
  return {
    texto:
      `O pedido "${d.pedido}" chegou sem rota ${vezes(d.ocorrencias)} e sempre foi transferido ` +
      `para ${d.destino}: falta a rota de ${d.pedido}.`,
    sugestao: `Criar a rota "${d.pedido}" para ${d.destino}.`,
  };
}

export const regraRotaFaltando: Regra = {
  tipo: "rota_faltando",
  frequencia: "hora",
  async consultar(ctx) {
    const { minOcorrencias } = ctx.limites.rotaFaltando;
    const { rows } = await ctx.db.query<{
      pedido: string;
      n: number;
      ids: string[];
      destinos: string[];
    }>(
      `SELECT c.pedido, count(*)::int AS n, array_agg(c.id ORDER BY c.recebido_em) AS ids,
              array_agg(DISTINCT c.area_principal_id) AS destinos
         FROM chamados c
        WHERE c.sem_rota AND c.recebido_em >= $1::timestamptz - interval '28 days' AND c.recebido_em < $1
        GROUP BY c.pedido`,
      [ctx.agora],
    );
    const areas = new Map(
      (
        await ctx.db.query<{ id: string; codigo: string; nome: string }>(
          "SELECT id, codigo, nome FROM areas",
        )
      ).rows.map((a) => [a.id, a]),
    );
    const rotas = await carregarRotas(ctx.db);
    return rows
      .filter((r) => {
        const destino = areas.get(r.destinos[0]!);
        return (
          r.n >= minOcorrencias &&
          r.destinos.length === 1 &&
          destino !== undefined &&
          destino.codigo !== "triagem" &&
          resolverAreas(r.pedido, "normal", rotas).length === 0
        );
      })
      .map((r) => {
        const destino = areas.get(r.destinos[0]!)!;
        const dados: DadosRotaFaltando = {
          pedido: r.pedido,
          ocorrencias: r.n,
          destinoId: destino.id,
          destino: destino.nome,
        };
        return {
          chave: `rota_faltando:${r.pedido}`,
          areaIds: [destino.id],
          dados: dados as unknown as Record<string, unknown>,
          chamadoIds: r.ids,
          relevancia: r.n,
        };
      });
  },
  redigir: (c) => redigirRotaFaltando(c.dados as unknown as DadosRotaFaltando),
};
