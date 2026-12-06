import type { BotoeiraDto } from "@botoeira/contrato";
import type { Db, Executor } from "../../compartilhado/db.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import type { ServicoPush } from "../notificacoes/push.js";

export type { BotoeiraDto } from "@botoeira/contrato";

/** Garante que a sala existe (chamado de sala nao cadastrada nao pode se perder). */
export async function garantirSala(db: Executor, codigo: string, nome?: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO salas (codigo, nome) VALUES ($1, $2)
     ON CONFLICT (codigo) DO UPDATE SET codigo = EXCLUDED.codigo
     RETURNING id`,
    [codigo, nome?.trim() || codigo],
  );
  const id = rows[0]!.id;
  await db.query("INSERT INTO botoeiras (sala_id) VALUES ($1) ON CONFLICT DO NOTHING", [id]);
  return id;
}

const SELECT_BOTOEIRA = `
  SELECT s.id, s.codigo, s.nome, s.ativa, b.status, b.estado, b.ultimo_sinal_em
    FROM salas s LEFT JOIN botoeiras b ON b.sala_id = s.id`;

type Linha = {
  id: string;
  codigo: string;
  nome: string;
  ativa: boolean;
  status: string | null;
  estado: string | null;
  ultimo_sinal_em: Date | null;
};
const paraDto = (r: Linha): BotoeiraDto => ({
  sala: { id: r.id, codigo: r.codigo, nome: r.nome, ativa: r.ativa },
  status: r.status ?? "desconhecido",
  estado: r.estado,
  ultimoSinalEm: r.ultimo_sinal_em?.toISOString() ?? null,
});

export class ServicoBotoeiras {
  constructor(
    private db: Db,
    private hub: HubTempoReal,
    private push: ServicoPush,
    private logErro: (m: string) => void = () => undefined,
  ) {}

  async listar(): Promise<BotoeiraDto[]> {
    const { rows } = await this.db.query<Linha>(`${SELECT_BOTOEIRA} ORDER BY s.nome`);
    return rows.map(paraDto);
  }

  /** Topico <raiz>/<sala>/status: "online" ou "offline" (Last Will). */
  async atualizarStatus(salaCodigo: string, status: "online" | "offline"): Promise<void> {
    const salaId = await garantirSala(this.db, salaCodigo);
    await this.db.query(
      `UPDATE botoeiras SET status = $2,
              ultimo_sinal_em = CASE WHEN $2 = 'online' THEN now() ELSE ultimo_sinal_em END,
              offline_avisado = CASE WHEN $2 = 'online' THEN false ELSE offline_avisado END
        WHERE sala_id = $1`,
      [salaId, status],
    );
    await this.notificar(salaId);
  }

  /** Topico <raiz>/<sala>/estado: ocioso | aguardando | a_caminho | atendido. */
  async atualizarEstado(salaCodigo: string, estado: string): Promise<void> {
    const salaId = await garantirSala(this.db, salaCodigo);
    // estado_desde so muda quando o estado muda (o retido repetido ao reconectar nao conta)
    await this.db.query(
      `UPDATE botoeiras SET estado = $2, ultimo_sinal_em = now(),
              estado_desde = CASE WHEN estado IS DISTINCT FROM $2 THEN now() ELSE COALESCE(estado_desde, now()) END,
              aguardando_avisado = CASE WHEN estado IS DISTINCT FROM $2 THEN false ELSE aguardando_avisado END
        WHERE sala_id = $1`,
      [salaId, estado],
    );
    await this.notificar(salaId);
  }

  /** RF13: avisa a gestao sobre botoeiras offline ha mais de `minutos`. */
  async avisarOfflineProlongado(minutos: number, agora = new Date()): Promise<number> {
    const { rows } = await this.db.query<{ codigo: string; nome: string }>(
      `UPDATE botoeiras b SET offline_avisado = true
         FROM salas s
        WHERE s.id = b.sala_id AND s.ativa AND b.status = 'offline' AND NOT b.offline_avisado
          AND (b.ultimo_sinal_em IS NULL OR b.ultimo_sinal_em < $2::timestamptz - make_interval(mins => $1))
       RETURNING s.codigo, s.nome`,
      [minutos, agora],
    );
    for (const s of rows) {
      this.hub.enviarParaGestao({ tipo: "aviso.botoeira_offline", dados: { sala: s } });
      // Push em segundo plano: uma falha aqui (banco, rede) nunca pode derrubar o processo.
      void this.push
        .paraGestao({
          titulo: "Botoeira offline",
          corpo: `${s.nome} está sem conexão há mais de ${minutos} min`,
        })
        .catch((e) =>
          this.logErro(`falha no push de botoeira offline (${s.codigo}): ${(e as Error).message}`),
        );
    }
    return rows.length;
  }

  /**
   * A botoeira esta "aguardando" ha mais de `minutos`, mas o sistema nao tem nenhum chamado da sala
   * que ela acompanhe: o chamado se perdeu no caminho (ex.: backend fora do ar). Avisa a gestao uma
   * vez por episodio, para alguem ir ate a sala.
   */
  async avisarAguardandoSemChamado(minutos: number, agora = new Date()): Promise<number> {
    const { rows } = await this.db.query<{ codigo: string; nome: string }>(
      `UPDATE botoeiras b SET aguardando_avisado = true
         FROM salas s
        WHERE s.id = b.sala_id AND s.ativa AND b.status <> 'offline' AND b.estado = 'aguardando'
          AND NOT b.aguardando_avisado
          AND b.estado_desde <= $2::timestamptz - make_interval(mins => $1)
          AND NOT EXISTS (SELECT 1 FROM chamados c
                           WHERE c.sala_id = b.sala_id AND c.status IN ('aguardando', 'a_caminho')
                             AND c.botoeira_desvinculada_em IS NULL)
       RETURNING s.codigo, s.nome`,
      [minutos, agora],
    );
    for (const s of rows) {
      this.hub.enviarParaGestao({ tipo: "aviso.sala_sem_chamado", dados: { sala: s, minutos } });
      void this.push
        .paraGestao({
          titulo: "Sala aguardando sem chamado",
          corpo: `${s.nome} mostra "aguardando", mas não há chamado aberto da sala: o pedido não chegou ou a botoeira não soube do fim. Vá até a sala.`,
        })
        .catch((e) =>
          this.logErro(`falha no push de sala sem chamado (${s.codigo}): ${(e as Error).message}`),
        );
    }
    return rows.length;
  }

  private async notificar(salaId: string): Promise<void> {
    const { rows } = await this.db.query<Linha>(`${SELECT_BOTOEIRA} WHERE s.id = $1`, [salaId]);
    if (rows[0])
      this.hub.enviarParaGestao({ tipo: "botoeira.atualizada", dados: paraDto(rows[0]) });
  }
}
