import type { UsuarioDto } from "@botoeira/contrato";
import type { Executor } from "../../compartilhado/db.js";
import type { Aprovacao } from "@botoeira/contrato";
import type { Perfil, UsuarioAtual } from "../../compartilhado/tipos.js";
import { permissoesDe } from "../permissoes/catalogo.js";
import { escopoDe } from "../permissoes/escopo.js";

export type { UsuarioDto } from "@botoeira/contrato";

const SELECT_USUARIO = `
  SELECT u.id, u.nome, u.email, u.perfil, u.ativo,
         COALESCE(json_agg(json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome)
                  ORDER BY a.nome) FILTER (WHERE a.id IS NOT NULL), '[]') AS areas
    FROM usuarios u
    LEFT JOIN usuario_areas ua ON ua.usuario_id = u.id
    LEFT JOIN areas a ON a.id = ua.area_id`;

export async function listarUsuarios(db: Executor): Promise<UsuarioDto[]> {
  const { rows } = await db.query<UsuarioDto>(`${SELECT_USUARIO} GROUP BY u.id ORDER BY u.nome`);
  return rows;
}

export async function buscarUsuario(db: Executor, id: string): Promise<UsuarioDto | null> {
  const { rows } = await db.query<UsuarioDto>(`${SELECT_USUARIO} WHERE u.id = $1 GROUP BY u.id`, [
    id,
  ]);
  return rows[0] ?? null;
}

/**
 * Usuario ativo com as areas atuais, se a sessao do aparelho ainda esta aberta; null se nao existe,
 * esta inativo ou a sessao foi encerrada (encerrar a sessao derruba o acesso na hora).
 */
export async function carregarUsuarioAtual(
  db: Executor,
  id: string,
  sessaoId: string,
  origem: UsuarioAtual["origem"] = { ip: null, agenteUsuario: null },
): Promise<UsuarioAtual | null> {
  const { rows } = await db.query<{
    id: string;
    nome: string;
    email: string;
    perfil: Perfil;
    aprovacao: Aprovacao;
    area_ids: string[];
  }>(
    `SELECT u.id, u.nome, u.email, u.perfil, u.aprovacao,
            COALESCE(array_agg(ua.area_id) FILTER (WHERE ua.area_id IS NOT NULL), '{}') AS area_ids
       FROM usuarios u
       LEFT JOIN usuario_areas ua ON ua.usuario_id = u.id
      WHERE u.id = $1 AND u.ativo
        AND EXISTS (SELECT 1 FROM sessoes s WHERE s.familia_id = $2 AND s.usuario_id = u.id
                       AND s.revogada_em IS NULL AND s.expira_em > now())
      GROUP BY u.id`,
    [id, sessaoId],
  );
  const r = rows[0];
  if (!r) return null;
  const permissoes = permissoesDe(r.perfil, r.aprovacao);
  return {
    id: r.id,
    nome: r.nome,
    email: r.email,
    perfil: r.perfil,
    aprovacao: r.aprovacao,
    areaIds: r.area_ids,
    permissoes,
    escopo: escopoDe(permissoes, r.area_ids),
    sessaoId,
    origem,
  };
}

export async function definirAreas(
  db: Executor,
  usuarioId: string,
  areaIds: string[],
): Promise<void> {
  await db.query("DELETE FROM usuario_areas WHERE usuario_id = $1", [usuarioId]);
  if (areaIds.length)
    await db.query(
      "INSERT INTO usuario_areas (usuario_id, area_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING",
      [usuarioId, areaIds],
    );
}
