// Sessoes por aparelho (as minhas e, para o administrador, as de todos), tentativas de login e
// acessos negados por area.
import { endpoints, type SessaoAparelhoDto } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import type { Db } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoAuditoria } from "../auditoria/servico.js";
import type { ServicoAutenticacao } from "../autenticacao/servico.js";

/** Uma linha por aparelho: a sessao mais recente de cada familia ainda aberta. */
const SELECT_SESSOES = `
  SELECT DISTINCT ON (s.familia_id)
         s.familia_id AS id, s.plataforma, s.rotulo, s.versao_app, host(s.ip) AS ip, s.iniciada_em,
         s.criado_em AS ultimo_uso_em, s.expira_em, s.usuario_id, u.nome AS usuario_nome,
         u.perfil AS usuario_perfil
    FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
   WHERE s.revogada_em IS NULL AND s.expira_em > now()`;

interface LinhaSessao {
  id: string;
  plataforma: string | null;
  rotulo: string | null;
  versao_app: string | null;
  ip: string | null;
  iniciada_em: Date;
  ultimo_uso_em: Date;
  expira_em: Date;
  usuario_id: string;
  usuario_nome: string;
  usuario_perfil: string;
}

const paraDto = (r: LinhaSessao, atual: string): SessaoAparelhoDto => ({
  id: r.id,
  plataforma: r.plataforma,
  rotulo: r.rotulo,
  versaoApp: r.versao_app,
  ip: r.ip,
  iniciadaEm: r.iniciada_em.toISOString(),
  ultimoUsoEm: r.ultimo_uso_em.toISOString(),
  expiraEm: r.expira_em.toISOString(),
  atual: r.id === atual,
});

export function rotasSessoes(
  app: FastifyInstance,
  db: Db,
  auth: ServicoAutenticacao,
  auditoria: ServicoAuditoria,
) {
  registrarEndpoint(app, endpoints.minhasSessoes, async (req) => {
    const { rows } = await db.query<LinhaSessao>(
      `SELECT * FROM (${SELECT_SESSOES} AND s.usuario_id = $1
        ORDER BY s.familia_id, s.criado_em DESC) x ORDER BY ultimo_uso_em DESC`,
      [req.usuario.id],
    );
    return rows.map((r) => paraDto(r, req.usuario.sessaoId));
  });

  registrarEndpoint(app, endpoints.encerrarMinhaSessao, async (req) => {
    const id = idDaRota(req.params, "Sessão não encontrada");
    const { rowCount } = await db.query(
      "SELECT 1 FROM sessoes WHERE familia_id = $1 AND usuario_id = $2 AND revogada_em IS NULL",
      [id, req.usuario.id],
    );
    // sessao de outra pessoa: 404, como se nao existisse
    if (!rowCount) throw naoEncontrado("Sessão não encontrada");
    await auth.encerrarFamilias(db, [id], "encerrada_pelo_usuario", req.usuario.id);
  });

  registrarEndpoint(app, endpoints.encerrarMinhasSessoes, async (req) => {
    const { rows } = await db.query<{ familia_id: string }>(
      `SELECT DISTINCT familia_id FROM sessoes
        WHERE usuario_id = $1 AND revogada_em IS NULL AND ($2::boolean = false OR familia_id <> $3)`,
      [req.usuario.id, req.body.manterAtual, req.usuario.sessaoId],
    );
    const encerradas = await auth.encerrarFamilias(
      db,
      rows.map((r) => r.familia_id),
      "encerrada_pelo_usuario",
      req.usuario.id,
    );
    return { encerradas: encerradas.length };
  });

  // ---- Administrador ----
  registrarEndpoint(app, endpoints.adminListarSessoes, async (req) => {
    const { rows } = await db.query<LinhaSessao>(
      `SELECT * FROM (${SELECT_SESSOES} ORDER BY s.familia_id, s.criado_em DESC) x
        ORDER BY ultimo_uso_em DESC LIMIT 1000`,
    );
    return rows.map((r) => ({
      ...paraDto(r, req.usuario.sessaoId),
      usuario: { id: r.usuario_id, nome: r.usuario_nome, perfil: r.usuario_perfil },
    }));
  });

  registrarEndpoint(app, endpoints.adminEncerrarSessao, async (req) => {
    const id = idDaRota(req.params, "Sessão não encontrada");
    await auditoria.mudar({ ator: req.usuario, origem: origemDe(req) }, async (c, auditar) => {
      const { rows } = await c.query<LinhaSessao>(
        `${SELECT_SESSOES} AND s.familia_id = $1 ORDER BY s.familia_id, s.criado_em DESC`,
        [id],
      );
      const s = rows[0];
      if (!s) throw naoEncontrado("Sessão não encontrada");
      await auth.encerrarFamilias(c, [id], "encerrada_pelo_admin", req.usuario.id);
      await auditar({
        acao: "sessao.encerrar",
        recurso: "usuario",
        recursoId: s.usuario_id,
        antes: { sessao: id, plataforma: s.plataforma, rotulo: s.rotulo, aberta: true },
        depois: { sessao: id, aberta: false },
      });
    });
  });

  registrarEndpoint(app, endpoints.adminTentativasLogin, async (req) => {
    const de = req.query.de ?? new Date(Date.now() - 7 * 86_400_000);
    const porUsuario = req.query.agrupar === "usuario";
    const { rows } = await db.query<{
      chave: string;
      usuario_id: string | null;
      usuario_nome: string | null;
      email: string | null;
      ip: string | null;
      total: number;
      por_resultado: Record<string, number>;
      ultima_em: Date;
    }>(
      `WITH t AS (
         SELECT t.*, ${porUsuario ? "COALESCE(t.usuario_id::text, t.email, host(t.ip))" : "host(t.ip)"} AS chave
           FROM tentativas_login t WHERE t.criado_em >= $1
       ), r AS (SELECT chave, resultado, count(*)::int AS n FROM t GROUP BY chave, resultado)
       SELECT t.chave, ${porUsuario ? "(array_agg(t.usuario_id))[1]" : "NULL::uuid"} AS usuario_id,
              ${porUsuario ? "(array_agg(u.nome))[1]" : "NULL"} AS usuario_nome,
              ${porUsuario ? "(array_agg(t.email))[1]" : "NULL"} AS email,
              ${porUsuario ? "NULL" : "t.chave"} AS ip,
              count(*)::int AS total,
              (SELECT json_object_agg(r.resultado, r.n) FROM r WHERE r.chave = t.chave) AS por_resultado,
              max(t.criado_em) AS ultima_em
         FROM t LEFT JOIN usuarios u ON u.id = t.usuario_id
        WHERE t.chave IS NOT NULL
        GROUP BY t.chave ORDER BY total DESC, ultima_em DESC LIMIT 200`,
      [de],
    );
    return rows.map((r) => ({
      chave: r.chave,
      usuario: r.usuario_id ? { id: r.usuario_id, nome: r.usuario_nome ?? "" } : null,
      email: r.email,
      ip: r.ip,
      total: r.total,
      porResultado: r.por_resultado ?? {},
      ultimaEm: r.ultima_em.toISOString(),
    }));
  });

  registrarEndpoint(app, endpoints.adminAcessosNegados, async (req) => {
    const { rows } = await db.query<{
      id: string;
      criado_em: Date;
      usuario_id: string | null;
      usuario_nome: string | null;
      acao: string;
      recurso: string;
      recurso_id: string | null;
      ip: string | null;
    }>(
      `SELECT a.id::text, a.criado_em, a.usuario_id, u.nome AS usuario_nome, a.acao, a.recurso,
              a.recurso_id, host(a.ip) AS ip
         FROM auditoria_acessos a LEFT JOIN usuarios u ON u.id = a.usuario_id
        WHERE ($1::timestamptz IS NULL OR a.criado_em >= $1)
          AND ($2::timestamptz IS NULL OR a.criado_em <= $2)
        ORDER BY a.id DESC LIMIT $3`,
      [req.query.de ?? null, req.query.ate ?? null, req.query.limite],
    );
    return rows.map((r) => ({
      id: r.id,
      criadoEm: r.criado_em.toISOString(),
      usuario: r.usuario_id ? { id: r.usuario_id, nome: r.usuario_nome ?? "" } : null,
      acao: r.acao,
      recurso: r.recurso,
      recursoId: r.recurso_id,
      ip: r.ip,
    }));
  });
}
