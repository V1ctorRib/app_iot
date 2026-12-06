// Turnos em SQL, para serem usados dentro das transacoes de quem muda sessoes e areas.
import type { Executor } from "../../compartilhado/db.js";

export type MotivoFimTurno =
  "proprio" | "logout" | "sessoes_encerradas" | "desativacao" | "areas_alteradas" | "expirado";

export interface EstadoTurno {
  emServico: boolean;
  desde: Date | null;
  areas: { id: string; codigo: string; nome: string }[];
}

export async function estadoDoTurno(c: Executor, usuarioId: string): Promise<EstadoTurno> {
  const { rows } = await c.query<{ inicio: Date; areas: EstadoTurno["areas"] }>(
    `SELECT t.inicio,
            COALESCE((SELECT json_agg(json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome)
                                      ORDER BY a.nome)
                        FROM turno_areas ta JOIN areas a ON a.id = ta.area_id
                       WHERE ta.turno_id = t.id), '[]') AS areas
       FROM turnos t WHERE t.usuario_id = $1 AND t.fim IS NULL`,
    [usuarioId],
  );
  const t = rows[0];
  return t
    ? { emServico: true, desde: t.inicio, areas: t.areas }
    : { emServico: false, desde: null, areas: [] };
}

/** Abre o turno com o retrato das areas da pessoa. Idempotente: com um aberto, nao faz nada. */
export async function abrirTurno(c: Executor, usuarioId: string, agora?: Date): Promise<boolean> {
  const { rows } = await c.query<{ id: string }>(
    `INSERT INTO turnos (usuario_id, inicio) VALUES ($1, COALESCE($2, now()))
     ON CONFLICT (usuario_id) WHERE fim IS NULL DO NOTHING RETURNING id`,
    [usuarioId, agora ?? null],
  );
  if (!rows[0]) return false;
  await c.query(
    "INSERT INTO turno_areas (turno_id, area_id) SELECT $1, area_id FROM usuario_areas WHERE usuario_id = $2",
    [rows[0].id, usuarioId],
  );
  return true;
}

export async function fecharTurno(
  c: Executor,
  usuarioId: string,
  motivo: MotivoFimTurno,
  agora?: Date,
): Promise<boolean> {
  const { rowCount } = await c.query(
    `UPDATE turnos SET fim = GREATEST(inicio, COALESCE($3, now())), encerrado_por = $2
      WHERE usuario_id = $1 AND fim IS NULL`,
    [usuarioId, motivo, agora ?? null],
  );
  return (rowCount ?? 0) > 0;
}

/** Fecha o turno de quem ficou sem nenhuma sessao aberta (saiu do ultimo aparelho). */
export async function fecharTurnosSemSessao(
  c: Executor,
  usuarioIds: string[],
  motivo: MotivoFimTurno,
): Promise<string[]> {
  if (usuarioIds.length === 0) return [];
  const { rows } = await c.query<{ usuario_id: string }>(
    `UPDATE turnos t SET fim = GREATEST(t.inicio, now()), encerrado_por = $2
      WHERE t.usuario_id = ANY($1::uuid[]) AND t.fim IS NULL
        AND NOT EXISTS (SELECT 1 FROM sessoes s WHERE s.usuario_id = t.usuario_id
                          AND s.revogada_em IS NULL AND s.expira_em > now())
     RETURNING t.usuario_id`,
    [usuarioIds, motivo],
  );
  return rows.map((r) => r.usuario_id);
}

/** As areas mudaram: o turno aberto fecha e reabre com o retrato novo (sem areas, so fecha). */
export async function reabrirSeMudouAreas(c: Executor, usuarioId: string): Promise<void> {
  const { rows } = await c.query<{ mudou: boolean; tem_area: boolean }>(
    `SELECT (SELECT array_agg(area_id ORDER BY area_id) FROM turno_areas WHERE turno_id = t.id)
              IS DISTINCT FROM
            (SELECT array_agg(area_id ORDER BY area_id) FROM usuario_areas WHERE usuario_id = t.usuario_id)
              AS mudou,
            EXISTS (SELECT 1 FROM usuario_areas WHERE usuario_id = t.usuario_id) AS tem_area
       FROM turnos t WHERE t.usuario_id = $1 AND t.fim IS NULL`,
    [usuarioId],
  );
  const r = rows[0];
  if (!r?.mudou) return;
  await fecharTurno(c, usuarioId, "areas_alteradas");
  if (r.tem_area) await abrirTurno(c, usuarioId);
}

/** Turno esquecido aberto: fecha no limite (inicio + horas), nao na hora em que a tarefa rodou. */
export async function expirarTurnos(c: Executor, horas: number, agora: Date): Promise<number> {
  const { rowCount } = await c.query(
    `UPDATE turnos SET fim = inicio + make_interval(hours => $1), encerrado_por = 'expirado'
      WHERE fim IS NULL AND inicio + make_interval(hours => $1) <= $2`,
    [horas, agora],
  );
  return rowCount ?? 0;
}
