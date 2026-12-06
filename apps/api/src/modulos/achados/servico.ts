// Achados: roda as regras (agendador) e serve a lista e o detalhe no escopo de quem pede. Um achado
// de outra area responde 404 com auditoria (regra 1); os sem area (botoeira) valem para todos.
import type { AchadoDto, ChamadoDto } from "@botoeira/contrato";
import type { Db } from "../../compartilhado/db.js";
import type { UsuarioAtual } from "../../compartilhado/tipos.js";
import { SELECT_CHAMADO, paraDto, type Linha } from "../chamados/servico.js";
import type { ServicoConfiguracoes } from "../configuracoes/servico.js";
import { areasDoEscopo, negarAcesso } from "../permissoes/escopo.js";
import { rodarRegras, type Regra } from "./motor.js";
import { regraBotoeiraInstavel } from "./regras/botoeiraInstavel.js";
import { regraCapacidade } from "./regras/capacidade.js";
import { regraDesistencia } from "./regras/desistencia.js";
import { regraNinguemEmServico } from "./regras/ninguemEmServico.js";
import { regraReincidencia } from "./regras/reincidencia.js";
import { regraRotaFaltando } from "./regras/rotaFaltando.js";
import { regraTransferencia } from "./regras/transferencia.js";

export const REGRAS: readonly Regra[] = [
  regraCapacidade,
  regraReincidencia,
  regraRotaFaltando,
  regraTransferencia,
  regraDesistencia,
  regraNinguemEmServico,
  regraBotoeiraInstavel,
];

const COLUNAS = `a.id, a.tipo, a.texto, a.sugestao, a.area_ids, a.dados, a.chamado_ids, a.relevancia,
  a.criado_em, a.atualizado_em, a.confirmado_em, a.fechado_em,
  CASE WHEN s.id IS NULL THEN NULL
       ELSE json_build_object('id', s.id, 'codigo', s.codigo, 'nome', s.nome) END AS sala`;

interface LinhaAchado {
  id: string;
  tipo: AchadoDto["tipo"];
  texto: string;
  sugestao: string | null;
  area_ids: string[];
  dados: Record<string, unknown>;
  chamado_ids: string[];
  relevancia: string;
  criado_em: Date;
  atualizado_em: Date;
  confirmado_em: Date;
  fechado_em: Date | null;
  sala: AchadoDto["sala"];
}

const paraAchado = (r: LinhaAchado): AchadoDto => ({
  id: r.id,
  tipo: r.tipo,
  texto: r.texto,
  sugestao: r.sugestao,
  areaIds: r.area_ids,
  sala: r.sala,
  dados: r.dados,
  chamadoIds: r.chamado_ids,
  relevancia: Number(r.relevancia),
  criadoEm: r.criado_em.toISOString(),
  atualizadoEm: r.atualizado_em.toISOString(),
  confirmadoEm: r.confirmado_em.toISOString(),
  fechadoEm: r.fechado_em?.toISOString() ?? null,
});

/** Visivel: sem area (vale para todos) ou com alguma area do escopo. `areas` nulo e todas. */
const VISIVEL = (n: number) =>
  `(a.area_ids = '{}' OR $${n}::uuid[] IS NULL OR a.area_ids && $${n}::uuid[])`;

export class ServicoAchados {
  constructor(
    private db: Db,
    private config: ServicoConfiguracoes,
    private fuso: string,
  ) {}

  async rodar(frequencia: "hora" | "completo", agora: Date) {
    const regras = REGRAS.filter((r) => frequencia === "completo" || r.frequencia === "hora");
    return rodarRegras(this.db, regras, {
      db: this.db,
      agora,
      fuso: this.fuso,
      limites: await this.config.obter("achados"),
      metaDaArea: async (areaId) => (await this.config.obter("metas", areaId)).respostaMin * 60,
    });
  }

  async listar(
    areas: string[] | null,
    estado: "abertos" | "fechados" | "todos",
    limite: number,
  ): Promise<AchadoDto[]> {
    const filtroEstado =
      estado === "abertos"
        ? "a.fechado_em IS NULL"
        : estado === "fechados"
          ? "a.fechado_em IS NOT NULL"
          : "true";
    const { rows } = await this.db.query<LinhaAchado>(
      `SELECT ${COLUNAS} FROM achados a LEFT JOIN salas s ON s.id = a.sala_id
        WHERE ${filtroEstado} AND ${VISIVEL(1)}
        ORDER BY a.fechado_em IS NULL DESC, a.relevancia DESC, a.atualizado_em DESC LIMIT $2`,
      [areas, limite],
    );
    return rows.map(paraAchado);
  }

  async detalhar(u: UsuarioAtual, id: string): Promise<AchadoDto & { chamados: ChamadoDto[] }> {
    const areas = areasDoEscopo(u);
    const { rows } = await this.db.query<LinhaAchado & { visivel: boolean }>(
      `SELECT ${COLUNAS}, ${VISIVEL(2)} AS visivel
         FROM achados a LEFT JOIN salas s ON s.id = a.sala_id WHERE a.id = $1`,
      [id, areas],
    );
    const r = rows[0];
    if (!r || !r.visivel)
      return negarAcesso(
        this.db,
        u,
        { acao: "ver", recurso: "achado", recursoId: id },
        "Achado não encontrado",
      );
    // "Ver os chamados": exatamente os que geraram o achado, e so os que a pessoa pode ver
    const chamados = await this.db.query<Linha>(
      `${SELECT_CHAMADO} WHERE c.id = ANY($1::uuid[])
          AND ($2::uuid[] IS NULL OR EXISTS (SELECT 1 FROM chamado_areas ca
                WHERE ca.chamado_id = c.id AND ca.area_id = ANY($2::uuid[])))
        ORDER BY c.recebido_em`,
      [r.chamado_ids, areas],
    );
    return { ...paraAchado(r), chamados: chamados.rows.map(paraDto) };
  }
}
