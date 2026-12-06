// Historico fixo para a analise e os achados: chamados gravados direto no banco, com horarios
// exatos. As horas sao locais (America/Sao_Paulo, UTC-3, sem horario de verao).
import type { Ambiente } from "../ambiente.js";

/** Hora local de novembro de 2026 (2/11 e uma segunda-feira). */
export const local = (dia: number, hora: number, minuto = 0) =>
  new Date(Date.UTC(2026, 10, dia, hora + 3, minuto));

export interface ChamadoHistorico {
  pedido: string;
  /** Padrao: "Pedido <pedido>". */
  descricao?: string;
  areas: string[];
  recebido: Date;
  /** Minutos ate alguem assumir (a caminho). */
  assumidoApos?: number;
  /** Minutos entre assumir e concluir. */
  concluidoApos?: number;
  /** Minutos ate a sala cancelar (sem ninguem assumir). */
  canceladoApos?: number;
  prioridade?: "normal" | "alta";
  metaSeg?: number;
  sala?: string;
  assumidoPor?: string;
  semRota?: boolean;
  tentativas?: number;
}

let seq = 0;
const mais = (d: Date, min: number) => new Date(d.getTime() + min * 60_000);

export async function inserirChamado(a: Ambiente, h: ChamadoHistorico): Promise<string> {
  const assumido = h.assumidoApos === undefined ? null : mais(h.recebido, h.assumidoApos);
  const concluido =
    assumido && h.concluidoApos !== undefined ? mais(assumido, h.concluidoApos) : null;
  const cancelado = h.canceladoApos === undefined ? null : mais(h.recebido, h.canceladoApos);
  const status = cancelado
    ? "cancelado"
    : concluido
      ? "atendido"
      : assumido
        ? "a_caminho"
        : "aguardando";
  const { rows } = await a.db.query<{ id: string }>(
    `INSERT INTO chamados (origem_id, sala_id, pedido, descricao, prioridade, area_principal_id, status,
                           tentativas, sem_rota, recebido_em, assumido_em, assumido_por, concluido_em,
                           cancelado_em, meta_resposta_seg)
     SELECT $1, s.id, $3, COALESCE($15, 'Pedido ' || $3), $4, (SELECT id FROM areas WHERE codigo = $5), $6, $7, $8,
            $9, $10, $11, $12, $13, $14
       FROM salas s WHERE s.codigo = $2
     RETURNING id`,
    [
      `hist-${++seq}`,
      h.sala ?? "sala-03",
      h.pedido,
      h.prioridade ?? "normal",
      h.areas[0],
      status,
      h.tentativas ?? 1,
      h.semRota ?? false,
      h.recebido,
      assumido,
      h.assumidoPor ?? null,
      concluido,
      cancelado,
      h.metaSeg ?? (h.prioridade === "alta" ? 300 : 600),
      h.descricao ?? null,
    ],
  );
  const id = rows[0]!.id;
  await a.db.query(
    "INSERT INTO chamado_areas (chamado_id, area_id) SELECT $1, id FROM areas WHERE codigo = ANY($2)",
    [id, h.areas],
  );
  return id;
}

/** Turno fechado entre dois horarios, com as areas da pessoa. */
export async function inserirTurno(a: Ambiente, usuarioId: string, inicio: Date, fim: Date) {
  const { rows } = await a.db.query<{ id: string }>(
    "INSERT INTO turnos (usuario_id, inicio, fim, encerrado_por) VALUES ($1, $2, $3, 'proprio') RETURNING id",
    [usuarioId, inicio, fim],
  );
  await a.db.query(
    "INSERT INTO turno_areas (turno_id, area_id) SELECT $1, area_id FROM usuario_areas WHERE usuario_id = $2",
    [rows[0]!.id, usuarioId],
  );
}
