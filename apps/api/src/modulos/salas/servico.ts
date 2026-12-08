import type { BotoeiraDto, SalaDto } from "@botoeira/contrato";
import type { Db, Executor } from "../../compartilhado/db.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import type { ServicoAvisos } from "../avisos/servico.js";

export type { BotoeiraDto } from "@botoeira/contrato";

/**
 * Garante que a sala existe (chamado de sala nao cadastrada nao pode se perder). A sala criada aqui
 * vem da botoeira: fica sem `cadastrada_em` ate o administrador cadastrar (aviso botoeira_nova).
 */
export async function criarOuObterSala(
  db: Executor,
  codigo: string,
  nome?: string,
): Promise<{ id: string; nova: boolean }> {
  const { rows } = await db.query<{ id: string; nova: boolean }>(
    `INSERT INTO salas (codigo, nome) VALUES ($1, $2)
     ON CONFLICT (codigo) DO UPDATE SET codigo = EXCLUDED.codigo
     RETURNING id, (xmax = 0) AS nova`,
    [codigo, nome?.trim() || codigo],
  );
  const { id, nova } = rows[0]!;
  await db.query("INSERT INTO botoeiras (sala_id) VALUES ($1) ON CONFLICT DO NOTHING", [id]);
  return { id, nova };
}

export async function garantirSala(db: Executor, codigo: string, nome?: string): Promise<string> {
  return (await criarOuObterSala(db, codigo, nome)).id;
}

export const COLUNAS_SALA = `s.id, s.codigo, s.nome, s.ativa, s.andar, s.bloco, s.capacidade,
  s.cadastrada_em IS NOT NULL AS cadastrada`;

const SELECT_BOTOEIRA = `
  SELECT ${COLUNAS_SALA}, b.status, b.estado, b.ultimo_sinal_em, b.online_desde
    FROM salas s LEFT JOIN botoeiras b ON b.sala_id = s.id`;

type Linha = SalaDto & {
  status: string | null;
  estado: string | null;
  ultimo_sinal_em: Date | null;
  online_desde: Date | null;
};
const paraDto = (r: Linha): BotoeiraDto => ({
  sala: {
    id: r.id,
    codigo: r.codigo,
    nome: r.nome,
    ativa: r.ativa,
    andar: r.andar,
    bloco: r.bloco,
    capacidade: r.capacidade,
    cadastrada: r.cadastrada,
  },
  status: r.status ?? "desconhecido",
  estado: r.estado,
  ultimoSinalEm: r.ultimo_sinal_em?.toISOString() ?? null,
  onlineDesde: r.online_desde?.toISOString() ?? null,
});

export class ServicoBotoeiras {
  constructor(
    private db: Db,
    private hub: HubTempoReal,
    private avisos: ServicoAvisos,
  ) {}

  async listar(): Promise<BotoeiraDto[]> {
    const { rows } = await this.db.query<Linha>(`${SELECT_BOTOEIRA} ORDER BY s.nome`);
    return rows.map(paraDto);
  }

  /**
   * Topico <raiz>/<sala>/status: "online" ou "offline" (Last Will). `retido` vem do broker: o
   * "online" retido chega quando o backend reconecta, e nao e uma reconexao da botoeira.
   */
  async atualizarStatus(
    salaCodigo: string,
    status: "online" | "offline",
    retido = false,
  ): Promise<void> {
    const salaId = await this.garantir(salaCodigo);
    const reconexao = status === "online" && !retido;
    const { rows } = await this.db.query<{ anterior: string }>(
      `UPDATE botoeiras b SET status = $2,
              ultimo_sinal_em = CASE WHEN $2 = 'online' THEN now() ELSE b.ultimo_sinal_em END,
              offline_avisado = CASE WHEN $2 = 'online' THEN false ELSE b.offline_avisado END,
              online_desde = CASE WHEN $2 = 'offline' THEN NULL
                                  WHEN $3 OR a.status <> 'online' OR b.online_desde IS NULL THEN now()
                                  ELSE b.online_desde END
         FROM (SELECT status FROM botoeiras WHERE sala_id = $1 FOR UPDATE) a
        WHERE b.sala_id = $1
       RETURNING a.status AS anterior`,
      [salaId, status, reconexao],
    );
    const anterior = rows[0]?.anterior ?? null;
    if (anterior !== status || reconexao)
      await this.db.query(
        "INSERT INTO botoeira_eventos (sala_id, tipo, anterior, retido) VALUES ($1, $2, $3, $4)",
        [salaId, status, anterior, retido],
      );
    if (status === "online") await this.avisos.resolverPorCondicao([`botoeira_offline:${salaId}`]);
    await this.notificar(salaId);
  }

  /** Topico <raiz>/<sala>/estado: ocioso | aguardando | a_caminho | atendido. */
  async atualizarEstado(salaCodigo: string, estado: string, retido = false): Promise<void> {
    const salaId = await this.garantir(salaCodigo);
    // estado_desde so muda quando o estado muda (o retido repetido ao reconectar nao conta)
    const { rows } = await this.db.query<{ anterior: string | null }>(
      `UPDATE botoeiras b SET estado = $2, ultimo_sinal_em = now(),
              estado_desde = CASE WHEN a.estado IS DISTINCT FROM $2 THEN now() ELSE COALESCE(b.estado_desde, now()) END,
              aguardando_avisado = CASE WHEN a.estado IS DISTINCT FROM $2 THEN false ELSE b.aguardando_avisado END
         FROM (SELECT estado FROM botoeiras WHERE sala_id = $1 FOR UPDATE) a
        WHERE b.sala_id = $1
       RETURNING a.estado AS anterior`,
      [salaId, estado],
    );
    const anterior = rows[0]?.anterior ?? null;
    if (anterior !== estado)
      await this.db.query(
        `INSERT INTO botoeira_eventos (sala_id, tipo, estado, anterior, retido)
         VALUES ($1, 'estado', $2, $3, $4)`,
        [salaId, estado, anterior, retido],
      );
    if (estado !== "aguardando")
      await this.avisos.resolverPorCondicao([`sala_sem_chamado:${salaId}`]);
    await this.notificar(salaId);
  }

  /**
   * Botoeira de uma sala que ninguem cadastrou (o SALA_ID do firmware nao existe): um aviso por
   * sala, ate o administrador cadastrar. Quem resolve o aviso sem cadastrar nao e avisado de novo.
   */
  async avisarSalasNovas(): Promise<number> {
    const { rows } = await this.db.query<{ id: string; codigo: string }>(
      `SELECT s.id, s.codigo FROM salas s
        WHERE s.cadastrada_em IS NULL AND s.ativa
          AND NOT EXISTS (SELECT 1 FROM avisos v WHERE v.chave = 'botoeira_nova:' || s.id)`,
    );
    for (const s of rows) await this.abrirSalaNova(s.id, s.codigo);
    return rows.length;
  }

  private async garantir(salaCodigo: string): Promise<string> {
    const { id, nova } = await criarOuObterSala(this.db, salaCodigo);
    if (nova) await this.abrirSalaNova(id, salaCodigo);
    return id;
  }

  private async abrirSalaNova(salaId: string, codigo: string): Promise<void> {
    await this.avisos.abrir({
      tipo: "botoeira_nova",
      chave: `botoeira_nova:${salaId}`,
      severidade: "info",
      salaId,
      titulo: "Botoeira de sala não cadastrada",
      texto: `Uma botoeira com o código ${codigo} se conectou. Cadastre a sala para dar nome, andar e bloco.`,
      dados: { codigo },
    });
  }

  /** RF13: avisa a gestao sobre botoeiras offline ha mais de `minutos`. */
  async avisarOfflineProlongado(minutos: number, agora = new Date()): Promise<number> {
    const { rows } = await this.db.query<{ id: string; codigo: string; nome: string }>(
      `UPDATE botoeiras b SET offline_avisado = true
         FROM salas s
        WHERE s.id = b.sala_id AND s.ativa AND b.status = 'offline' AND NOT b.offline_avisado
          AND (b.ultimo_sinal_em IS NULL OR b.ultimo_sinal_em < $2::timestamptz - make_interval(mins => $1))
       RETURNING s.id, s.codigo, s.nome`,
      [minutos, agora],
    );
    for (const s of rows)
      await this.avisos.abrir({
        tipo: "botoeira_offline",
        chave: `botoeira_offline:${s.id}`,
        severidade: "critico",
        salaId: s.id,
        titulo: "Botoeira offline",
        texto: `${s.nome} está sem conexão há mais de ${minutos} min`,
        dados: { minutos },
      });
    return rows.length;
  }

  /**
   * A botoeira esta "aguardando" ha mais de `minutos`, mas o sistema nao tem nenhum chamado da sala
   * que ela acompanhe: o chamado se perdeu no caminho (ex.: backend fora do ar). Avisa a gestao uma
   * vez por episodio, para alguem ir ate a sala.
   */
  /**
   * Sem `agora`, compara com o relogio do proprio banco: o estado_desde vem do now() do Postgres
   * (microssegundos), e um new Date() do Node (milissegundos) pode ficar "antes" dele.
   */
  async avisarAguardandoSemChamado(minutos: number, agora?: Date): Promise<number> {
    const { rows } = await this.db.query<{ id: string; codigo: string; nome: string }>(
      `UPDATE botoeiras b SET aguardando_avisado = true
         FROM salas s
        WHERE s.id = b.sala_id AND s.ativa AND b.status <> 'offline' AND b.estado = 'aguardando'
          AND NOT b.aguardando_avisado
          AND b.estado_desde <= COALESCE($2::timestamptz, now()) - make_interval(mins => $1)
          AND NOT EXISTS (SELECT 1 FROM chamados c
                           WHERE c.sala_id = b.sala_id AND c.status IN ('aguardando', 'a_caminho')
                             AND c.botoeira_desvinculada_em IS NULL)
       RETURNING s.id, s.codigo, s.nome`,
      [minutos, agora ?? null],
    );
    for (const s of rows)
      await this.avisos.abrir({
        tipo: "sala_sem_chamado",
        chave: `sala_sem_chamado:${s.id}`,
        severidade: "critico",
        salaId: s.id,
        titulo: "Sala aguardando sem chamado",
        texto: `${s.nome} mostra "aguardando", mas não há chamado aberto da sala: o pedido não chegou ou a botoeira não soube do fim. Vá até a sala.`,
        dados: { minutos },
      });
    return rows.length;
  }

  private async notificar(salaId: string): Promise<void> {
    const { rows } = await this.db.query<Linha>(`${SELECT_BOTOEIRA} WHERE s.id = $1`, [salaId]);
    if (rows[0])
      this.hub.enviarParaGestao({ tipo: "botoeira.atualizada", dados: paraDto(rows[0]) });
  }
}
