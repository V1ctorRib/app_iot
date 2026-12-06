import type { SituacaoUsuario, UsuarioAdminDto, UsuarioDto } from "@botoeira/contrato";
import { reabrirSeMudouAreas } from "../turnos/repositorio.js";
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
  await reabrirSeMudouAreas(db, usuarioId);
}

const SELECT_ADMIN = `
  SELECT u.id, u.nome, u.email, u.perfil, u.ativo, u.aprovacao, u.ultimo_acesso_em, u.criado_em,
         CASE WHEN u.bloqueado_ate > now() THEN u.bloqueado_ate END AS bloqueado_ate,
         CASE WHEN NOT u.ativo THEN 'desativado'
              WHEN u.aprovacao = 'recusado' THEN 'recusado'
              WHEN u.aprovacao = 'pendente' THEN 'pendente'
              WHEN u.senha_hash IS NULL AND u.perfil <> 'painel' THEN 'convidado'
              WHEN u.bloqueado_ate > now() THEN 'bloqueado'
              ELSE 'ativo' END AS situacao,
         CASE WHEN s.id IS NULL THEN NULL
              ELSE json_build_object('id', s.id, 'codigo', s.codigo, 'nome', s.nome) END AS area_solicitada,
         COALESCE((SELECT json_agg(json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) ORDER BY a.nome)
                     FROM usuario_areas ua JOIN areas a ON a.id = ua.area_id WHERE ua.usuario_id = u.id), '[]') AS areas
    FROM usuarios u LEFT JOIN areas s ON s.id = u.area_solicitada_id`;

interface LinhaAdmin {
  id: string;
  nome: string;
  email: string;
  perfil: UsuarioAdminDto["perfil"];
  ativo: boolean;
  aprovacao: UsuarioAdminDto["aprovacao"];
  ultimo_acesso_em: Date | null;
  criado_em: Date;
  bloqueado_ate: Date | null;
  situacao: SituacaoUsuario;
  area_solicitada: UsuarioAdminDto["areaSolicitada"];
  areas: UsuarioAdminDto["areas"];
}

const paraAdmin = (r: LinhaAdmin): UsuarioAdminDto => ({
  id: r.id,
  nome: r.nome,
  email: r.email,
  perfil: r.perfil,
  ativo: r.ativo,
  areas: r.areas,
  aprovacao: r.aprovacao,
  situacao: r.situacao,
  areaSolicitada: r.area_solicitada,
  ultimoAcessoEm: r.ultimo_acesso_em?.toISOString() ?? null,
  criadoEm: r.criado_em.toISOString(),
  bloqueadoAte: r.bloqueado_ate?.toISOString() ?? null,
});

export interface FiltrosUsuarios {
  q?: string;
  perfil?: string;
  areaId?: string;
  situacao?: SituacaoUsuario;
  limite?: number;
}

export async function listarUsuariosAdmin(
  db: Executor,
  f: FiltrosUsuarios = {},
): Promise<UsuarioAdminDto[]> {
  const { rows } = await db.query<LinhaAdmin>(
    `SELECT * FROM (${SELECT_ADMIN}) x
      WHERE ($1::text IS NULL OR x.nome ILIKE '%' || $1 || '%' OR x.email ILIKE '%' || $1 || '%')
        AND ($2::text IS NULL OR x.perfil = $2)
        AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM usuario_areas ua WHERE ua.usuario_id = x.id AND ua.area_id = $3))
        AND ($4::text IS NULL OR x.situacao = $4)
      ORDER BY x.nome LIMIT $5`,
    [f.q ?? null, f.perfil ?? null, f.areaId ?? null, f.situacao ?? null, f.limite ?? 500],
  );
  return rows.map(paraAdmin);
}

export async function buscarUsuarioAdmin(
  db: Executor,
  id: string,
): Promise<UsuarioAdminDto | null> {
  const { rows } = await db.query<LinhaAdmin>(`${SELECT_ADMIN} WHERE u.id = $1`, [id]);
  return rows[0] ? paraAdmin(rows[0]) : null;
}
