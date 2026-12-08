// Avisos da operacao (ADR-0007). Abrir e idempotente pela chave enquanto o aviso esta aberto: o
// mesmo caso soma ocorrencias. Fecha por uma pessoa ou quando a condicao volta ao normal. Quem ve
// cada aviso e decidido aqui, no servidor (regra 1): as areas do aviso, ou so a gestao se nao tem area.
import type { AvisoDto, SeveridadeAviso, TipoAviso } from "@botoeira/contrato";
import type { Db, Executor } from "../../compartilhado/db.js";
import { conflito } from "../../compartilhado/erros.js";
import type { Relogio } from "../../compartilhado/relogio.js";
import type { UsuarioAtual } from "../../compartilhado/tipos.js";
import type { ServicoConfiguracoes } from "../configuracoes/servico.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import type { ServicoPush } from "../notificacoes/push.js";
import { carregarRotas, resolverAreas } from "../areas/roteamento.js";
import { alcanca, areasDoEscopo, negarAcesso } from "../permissoes/escopo.js";

export interface NovoAviso {
  tipo: TipoAviso;
  chave: string;
  severidade: SeveridadeAviso;
  titulo: string;
  texto: string;
  areaIds?: string[];
  salaId?: string | null;
  chamadoId?: string | null;
  usuarioId?: string | null;
  dados?: Record<string, unknown>;
  /** Quem recebe o push, no lugar de avisos.destinos (ex.: a etapa do escalonamento). */
  para?: ("gestao" | "lideres")[];
}

type Log = { error(m: string): void };

const SELECT_AVISO = `
  SELECT v.id, v.tipo, v.severidade, v.titulo, v.texto, v.area_ids, v.chamado_id, v.usuario_id,
         v.dados, v.ocorrencias, v.criado_em, v.atualizado_em, v.resolvido_em, v.resolucao, v.nota,
         CASE WHEN s.id IS NULL THEN NULL
              ELSE json_build_object('id', s.id, 'codigo', s.codigo, 'nome', s.nome) END AS sala,
         CASE WHEN r.id IS NULL THEN NULL
              ELSE json_build_object('id', r.id, 'nome', r.nome) END AS resolvido_por
    FROM avisos v
    LEFT JOIN salas s ON s.id = v.sala_id
    LEFT JOIN usuarios r ON r.id = v.resolvido_por`;

interface Linha {
  id: string;
  tipo: TipoAviso;
  severidade: SeveridadeAviso;
  titulo: string;
  texto: string;
  area_ids: string[];
  chamado_id: string | null;
  usuario_id: string | null;
  dados: Record<string, unknown>;
  ocorrencias: number;
  criado_em: Date;
  atualizado_em: Date;
  resolvido_em: Date | null;
  resolucao: AvisoDto["resolucao"];
  nota: string | null;
  sala: AvisoDto["sala"];
  resolvido_por: AvisoDto["resolvidoPor"];
}

const paraDto = (r: Linha): AvisoDto => ({
  id: r.id,
  tipo: r.tipo,
  severidade: r.severidade,
  titulo: r.titulo,
  texto: r.texto,
  areaIds: r.area_ids,
  sala: r.sala,
  chamadoId: r.chamado_id,
  usuarioId: r.usuario_id,
  dados: r.dados,
  ocorrencias: r.ocorrencias,
  criadoEm: r.criado_em.toISOString(),
  atualizadoEm: r.atualizado_em.toISOString(),
  resolvidoEm: r.resolvido_em?.toISOString() ?? null,
  resolvidoPor: r.resolvido_por,
  resolucao: r.resolucao,
  nota: r.nota,
});

/** Aviso sem area e da operacao toda: so quem ve todas as areas. */
export const veAviso = (u: Pick<UsuarioAtual, "escopo">, areaIds: readonly string[]) =>
  areaIds.length === 0 ? u.escopo.todas : alcanca(u, areaIds);

export class ServicoAvisos {
  constructor(
    private db: Db,
    private hub: HubTempoReal,
    private push: ServicoPush,
    private config: ServicoConfiguracoes,
    private relogio: Relogio,
    private log: Log,
  ) {}

  /**
   * Abre o aviso, ou soma uma ocorrencia no aberto com a mesma chave. Avisa pelo WebSocket e, so na
   * abertura, por push conforme as Configuracoes (avisos.destinos). Nunca lanca: um aviso que falha
   * nao pode derrubar o fluxo que o originou (o chamado, a botoeira).
   */
  async abrir(a: NovoAviso): Promise<AvisoDto | null> {
    try {
      const agora = this.relogio.agora();
      const { rows } = await this.db.query<{ id: string; novo: boolean }>(
        `INSERT INTO avisos (tipo, chave, severidade, titulo, texto, area_ids, sala_id, chamado_id,
                             usuario_id, dados, criado_em, atualizado_em)
         VALUES ($1, $2, $3, $4, $5, $6::uuid[], $7, $8, $9, $10, $11, $11)
         ON CONFLICT (chave) WHERE resolvido_em IS NULL DO UPDATE
            SET ocorrencias = avisos.ocorrencias + 1, atualizado_em = EXCLUDED.atualizado_em,
                texto = EXCLUDED.texto, dados = EXCLUDED.dados, severidade = EXCLUDED.severidade,
                chamado_id = COALESCE(EXCLUDED.chamado_id, avisos.chamado_id)
         RETURNING id, (xmax = 0) AS novo`,
        [
          a.tipo,
          a.chave,
          a.severidade,
          a.titulo,
          a.texto,
          a.areaIds ?? [],
          a.salaId ?? null,
          a.chamadoId ?? null,
          a.usuarioId ?? null,
          a.dados ?? {},
          agora,
        ],
      );
      const { id, novo } = rows[0]!;
      const dto = (await this.buscar(this.db, id))!;
      this.hub.enviarAviso(dto.areaIds, {
        tipo: novo ? "aviso.novo" : "aviso.atualizado",
        dados: dto,
      });
      if (novo) await this.pushDaAbertura(dto, a.para);
      return dto;
    } catch (e) {
      this.log.error(`falha ao abrir o aviso ${a.chave}: ${(e as Error).message}`);
      return null;
    }
  }

  /** A condicao voltou ao normal: fecha os avisos abertos com estas chaves. Nunca lanca. */
  async resolverPorCondicao(chaves: string[]): Promise<number> {
    if (chaves.length === 0) return 0;
    return this.fechar("chave = ANY($2)", [chaves]);
  }

  /** O chamado andou (assumido, concluido, cancelado): fecha os avisos dele que dependiam disso. */
  async resolverDoChamado(chamadoId: string, tipos: TipoAviso[]): Promise<number> {
    return this.fechar("chamado_id = $2 AND tipo = ANY($3)", [chamadoId, tipos]);
  }

  /**
   * O chamado foi transferido: os avisos abertos dele passam para as areas que o chamado tem agora
   * (regra 1: a area que saiu deixa de ver a descricao, e a que entrou passa a ver). Roda dentro
   * da transacao da transferencia; avisos sem area (so da gestao) ficam como estao.
   */
  async acompanharChamado(c: Executor, chamadoId: string): Promise<string[]> {
    const { rows } = await c.query<{ id: string }>(
      `UPDATE avisos SET atualizado_em = $2,
              area_ids = ARRAY(SELECT area_id FROM chamado_areas WHERE chamado_id = $1 ORDER BY area_id)
        WHERE chamado_id = $1 AND resolvido_em IS NULL AND cardinality(area_ids) > 0
        RETURNING id`,
      [chamadoId, this.relogio.agora()],
    );
    return rows.map((r) => r.id);
  }

  /** Depois da transferencia: as areas de agora recebem o aviso pelo tempo real. Nunca lanca. */
  async avisarMudancaDeAreas(ids: string[]): Promise<void> {
    for (const id of ids) {
      const dto = await this.buscar(this.db, id).catch(() => null);
      if (dto) this.hub.enviarAviso(dto.areaIds, { tipo: "aviso.atualizado", dados: dto });
    }
  }

  /** Depois de mudar as rotas: fecha os avisos "sem rota" cujo pedido agora tem area. */
  async reavaliarSemRota(): Promise<number> {
    const { rows } = await this.db.query<{ chave: string; pedido: string; prioridade: string }>(
      `SELECT chave, dados->>'pedido' AS pedido, COALESCE(dados->>'prioridade', 'normal') AS prioridade
         FROM avisos WHERE tipo = 'sem_rota' AND resolvido_em IS NULL`,
    );
    if (rows.length === 0) return 0;
    const rotas = await carregarRotas(this.db);
    const resolvidas = rows.filter(
      (r) => resolverAreas(r.pedido, r.prioridade === "alta" ? "alta" : "normal", rotas).length > 0,
    );
    return this.resolverPorCondicao(resolvidas.map((r) => r.chave));
  }

  async listar(
    u: UsuarioAtual,
    estado: "abertos" | "resolvidos_hoje" | "todos",
    limite: number,
    fuso: string,
  ) {
    const filtro = {
      abertos: "v.resolvido_em IS NULL",
      resolvidos_hoje: `v.resolvido_em IS NOT NULL
        AND (v.resolvido_em AT TIME ZONE $3)::date = ($4::timestamptz AT TIME ZONE $3)::date`,
      todos: "true",
    }[estado];
    const { rows } = await this.db.query<Linha>(
      `${SELECT_AVISO}
        WHERE ${filtro}
          AND (CASE WHEN cardinality(v.area_ids) = 0 THEN $1::uuid[] IS NULL
                    ELSE $1::uuid[] IS NULL OR v.area_ids && $1::uuid[] END)
        ORDER BY (v.resolvido_em IS NULL) DESC,
                 CASE v.severidade WHEN 'critico' THEN 0 WHEN 'atencao' THEN 1 ELSE 2 END,
                 v.atualizado_em DESC
        LIMIT $2`,
      [
        areasDoEscopo(u),
        limite,
        ...(estado === "resolvidos_hoje" ? [fuso, this.relogio.agora()] : []),
      ],
    );
    return rows.map(paraDto);
  }

  /** Uma pessoa resolve. Fora do escopo: 404 com auditoria. Ja resolvido: 409. */
  async resolver(u: UsuarioAtual, id: string, nota: string | undefined): Promise<AvisoDto> {
    const atual = await this.buscar(this.db, id);
    if (!atual || !veAviso(u, atual.areaIds))
      return negarAcesso(
        this.db,
        u,
        { acao: "resolver", recurso: "aviso", recursoId: id },
        "Aviso não encontrado",
      );
    const { rows } = await this.db.query<{ id: string }>(
      `UPDATE avisos SET resolvido_em = $2, resolvido_por = $3, resolucao = 'pessoa', nota = $4
        WHERE id = $1 AND resolvido_em IS NULL RETURNING id`,
      [id, this.relogio.agora(), u.id, nota || null],
    );
    if (!rows[0]) throw conflito("ja_resolvido", "Este aviso já foi resolvido");
    const dto = (await this.buscar(this.db, id))!;
    this.hub.enviarAviso(dto.areaIds, { tipo: "aviso.resolvido", dados: dto });
    return dto;
  }

  async buscar(db: Executor, id: string): Promise<AvisoDto | null> {
    const { rows } = await db.query<Linha>(`${SELECT_AVISO} WHERE v.id = $1`, [id]);
    return rows[0] ? paraDto(rows[0]) : null;
  }

  private async fechar(condicao: string, params: unknown[]): Promise<number> {
    try {
      const { rows } = await this.db.query<{ id: string }>(
        `UPDATE avisos SET resolvido_em = $1, resolucao = 'condicao_normalizada'
          WHERE resolvido_em IS NULL AND ${condicao} RETURNING id`,
        [this.relogio.agora(), ...params],
      );
      for (const { id } of rows) {
        const dto = await this.buscar(this.db, id);
        if (dto) this.hub.enviarAviso(dto.areaIds, { tipo: "aviso.resolvido", dados: dto });
      }
      return rows.length;
    } catch (e) {
      this.log.error(`falha ao fechar avisos: ${(e as Error).message}`);
      return 0;
    }
  }

  private async pushDaAbertura(dto: AvisoDto, para?: ("gestao" | "lideres")[]): Promise<void> {
    const destino = (await this.config.obter("avisos")).destinos[dto.tipo];
    const quem = para ?? destino?.para ?? [];
    if (!destino?.push || quem.length === 0) return;
    void this.push
      .paraAviso(dto.areaIds, quem, {
        titulo: dto.titulo,
        corpo: dto.texto,
        dados: { avisoId: dto.id, ...(dto.chamadoId ? { chamadoId: dto.chamadoId } : {}) },
        registro: {
          motivo: dto.tipo === "escalonamento" ? "escalonamento" : "aviso",
          avisoId: dto.id,
          ...(dto.chamadoId ? { chamadoId: dto.chamadoId } : {}),
        },
      })
      .catch((e) =>
        this.log.error(
          `push do aviso ${dto.tipo} (${dto.sala?.codigo ?? dto.id}): ${(e as Error).message}`,
        ),
      );
  }
}
