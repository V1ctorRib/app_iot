// Simulador de rotas: responde "para onde vai este pedido desta sala, agora (ou em tal hora)?" com as
// MESMAS funcoes da producao (resolverRota, metaDoChamado, destinatarios, prazoDaEtapa), para o
// simulador nunca divergir do que acontece de verdade (T34). Nao grava nada.
import type { SimulacaoRotaDto } from "@botoeira/contrato";
import type { Db } from "../../compartilhado/db.js";
import { naoEncontrado } from "../../compartilhado/erros.js";
import type { Relogio } from "../../compartilhado/relogio.js";
import { prazoDaEtapa } from "../chamados/metas.js";
import type { ServicoChamados } from "../chamados/servico.js";
import type { ServicoConfiguracoes } from "../configuracoes/servico.js";
import { dentroDoExpediente } from "../notificacoes/expediente.js";
import type { PushDeChamado } from "../notificacoes/pushDeChamado.js";
import { carregarRotas, carregarRotasDaSala, idDaArea, resolverRota } from "./roteamento.js";

export interface PedidoSimulado {
  sala: string;
  pedido: string;
  prioridade: "normal" | "alta";
  em?: Date;
}

export class SimuladorDeRotas {
  constructor(
    private db: Db,
    private chamados: ServicoChamados,
    private pushDeChamado: PushDeChamado,
    private config: ServicoConfiguracoes,
    private relogio: Relogio,
    private fuso: string,
  ) {}

  async simular(p: PedidoSimulado): Promise<SimulacaoRotaDto> {
    const em = p.em ?? this.relogio.agora();
    const sala = await this.db.query("SELECT 1 FROM salas WHERE id = $1", [p.sala]);
    if (!sala.rowCount) throw naoEncontrado("Sala não encontrada");

    const rota = resolverRota(
      p.pedido,
      p.prioridade,
      await carregarRotas(this.db),
      await carregarRotasDaSala(this.db, p.sala),
    );
    const areaIds = rota.areaIds.length ? rota.areaIds : [await idDaArea(this.db, "triagem")];
    const principal = areaIds[0]!;
    const meta = await this.chamados.metaDoChamado(principal, p.prioridade);

    const { rows: areas } = await this.db.query<{ id: string; codigo: string; nome: string }>(
      `SELECT id, codigo, nome FROM areas WHERE id = ANY($1::uuid[])
        ORDER BY array_position($1::uuid[], id)`,
      [areaIds],
    );
    const dentro = new Map<string, boolean>();
    for (const a of areaIds)
      dentro.set(a, dentroDoExpediente(await this.config.obter("expediente", a), em, this.fuso));

    // Mesmo criterio do escalonar(): fora do expediente so a prioridade alta escala
    const { etapas } = await this.config.obter("escalonamento", principal);
    const escala = p.prioridade === "alta" || dentro.get(principal) === true;
    const escalonamento = escala
      ? etapas.map((e, i) => ({
          etapa: i + 1,
          prazoSeg: Math.round(prazoDaEtapa(e, meta.resposta)),
          avisar: e.avisar,
        }))
      : [];

    const d = await this.pushDeChamado.destinatarios({ prioridade: p.prioridade, areaIds }, em);
    const { rows: pessoas } = await this.db.query<{ id: string; nome: string }>(
      "SELECT id, nome FROM usuarios WHERE id = ANY($1::uuid[]) ORDER BY nome",
      [d.usuarioIds],
    );

    const { rows: espera } = await this.db.query<{ mediana: number | null }>(
      `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.assumido_em - c.recebido_em))
                AS mediana
         FROM chamados c
        WHERE c.assumido_em IS NOT NULL
          AND c.recebido_em >= $2::timestamptz - interval '30 days' AND c.recebido_em < $2::timestamptz
          AND extract(hour FROM c.recebido_em AT TIME ZONE $3) = extract(hour FROM $2::timestamptz AT TIME ZONE $3)
          AND EXISTS (SELECT 1 FROM chamado_areas ca WHERE ca.chamado_id = c.id AND ca.area_id = ANY($1::uuid[]))`,
      [areaIds, em, this.fuso],
    );
    const mediana = espera[0]?.mediana;

    return {
      areas,
      origem: rota.origem,
      regra: rota.regra,
      metaRespostaSeg: meta.resposta,
      metaAtendimentoSeg: meta.atendimento,
      dentroDoExpediente: areas.map((a) => ({ area: a, dentro: dentro.get(a.id) ?? true })),
      escalonamento,
      destinatarios: {
        pessoas,
        ninguemEmServico: d.ninguemEmServico,
        foraDoExpediente: d.foraDoExpediente,
      },
      esperaMedianaNessaHoraSeg:
        mediana === null || mediana === undefined ? null : Math.round(Number(mediana)),
    };
  }
}
