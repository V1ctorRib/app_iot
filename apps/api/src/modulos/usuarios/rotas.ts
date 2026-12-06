// Pessoas (Console -> Administracao -> Pessoas). Toda escrita passa pela auditoria. O
// administrador nunca digita a senha de ninguem: a pessoa define a propria pelo link do convite.
import { endpoints, type Perfil } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { ehViolacaoUnica, type Db, type Executor } from "../../compartilhado/db.js";
import { conflito, invalido, naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ContextoAuditoria, ServicoAuditoria } from "../auditoria/servico.js";
import type { ServicoAvisos } from "../avisos/servico.js";
import { fecharTurno } from "../turnos/repositorio.js";
import { caminhoDoLink, gerarToken } from "../autenticacao/tokens.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import { buscarUsuarioAdmin, definirAreas, listarUsuariosAdmin } from "./repositorio.js";

/** O que a auditoria guarda de um usuario: nunca a senha nem tokens. */
export interface RetratoUsuario {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
  aprovacao: string;
  areaIds: string[];
}

export async function retratoUsuario(
  c: Executor,
  id: string,
  travar = false,
): Promise<RetratoUsuario | null> {
  if (travar) await c.query("SELECT 1 FROM usuarios WHERE id = $1 FOR UPDATE", [id]);
  const { rows } = await c.query<RetratoUsuario>(
    `SELECT u.id, u.nome, u.email, u.perfil, u.ativo, u.aprovacao,
            COALESCE(array_agg(ua.area_id::text ORDER BY ua.area_id) FILTER (WHERE ua.area_id IS NOT NULL), '{}') AS "areaIds"
       FROM usuarios u LEFT JOIN usuario_areas ua ON ua.usuario_id = u.id
      WHERE u.id = $1 GROUP BY u.id`,
    [id],
  );
  return rows[0] ?? null;
}

/** Revoga as sessoes e tira os aparelhos de push (na transacao da desativacao). */
export async function revogarAcessos(
  c: Executor,
  usuarioId: string,
  motivo: "desativacao" | "encerrada_pelo_admin" = "desativacao",
  por: string | null = null,
): Promise<number> {
  const { rows } = await c.query<{ familia_id: string }>(
    `UPDATE sessoes SET revogada_em = now(), motivo_revogacao = $2, revogada_por = $3
      WHERE usuario_id = $1 AND revogada_em IS NULL RETURNING familia_id`,
    [usuarioId, motivo, por],
  );
  if (motivo === "desativacao")
    await c.query("DELETE FROM dispositivos_push WHERE usuario_id = $1", [usuarioId]);
  await fecharTurno(c, usuarioId, motivo === "desativacao" ? "desativacao" : "sessoes_encerradas");
  return new Set(rows.map((r) => r.familia_id)).size;
}

/** Aplica um retrato (desfazer). */
async function aplicarRetrato(c: Executor, id: string, u: RetratoUsuario): Promise<void> {
  await c.query(
    `UPDATE usuarios SET nome = $2, perfil = $3, ativo = $4, aprovacao = $5,
            desativado_em = CASE WHEN $4 THEN NULL ELSE COALESCE(desativado_em, now()) END
      WHERE id = $1`,
    [id, u.nome, u.perfil, u.ativo, u.aprovacao],
  );
  await definirAreas(c, id, u.areaIds);
  if (!u.ativo) await revogarAcessos(c, id);
}

const ACOES_REVERSIVEIS = [
  "usuario.alterar",
  "usuario.desativar",
  "usuario.reativar",
  "usuario.definir_areas",
  "usuario.aprovar",
];

export function rotasUsuarios(
  app: FastifyInstance,
  db: Db,
  hub: HubTempoReal,
  auditoria: ServicoAuditoria,
  avisos: ServicoAvisos,
) {
  for (const acao of ACOES_REVERSIVEIS)
    auditoria.registrarDesfazedor(acao, {
      atual: (c, id) => retratoUsuario(c, id, true),
      restaurar: (c, id, antes) => aplicarRetrato(c, id, antes as RetratoUsuario),
      depois: (id) => hub.desconectarUsuario(id, "permissoes_alteradas"),
    });

  const ctx = (req: Parameters<typeof origemDe>[0], motivo?: string): ContextoAuditoria => ({
    ator: req.usuario,
    origem: origemDe(req),
    motivo,
  });

  /** Muda um usuario dentro da auditoria: le o antes, aplica, le o depois e registra. */
  async function mudarUsuario(
    c: Executor,
    auditar: (r: {
      acao: string;
      recurso: string;
      recursoId: string;
      antes: unknown;
      depois: unknown;
    }) => Promise<string>,
    id: string,
    acao: string,
    aplicar: (antes: RetratoUsuario) => Promise<void>,
  ): Promise<RetratoUsuario> {
    const antes = await retratoUsuario(c, id, true);
    if (!antes) throw naoEncontrado("Usuário não encontrado");
    await aplicar(antes);
    const depois = (await retratoUsuario(c, id))!;
    await auditar({ acao, recurso: "usuario", recursoId: id, antes, depois });
    return depois;
  }

  const desativar = (c: Executor, id: string) =>
    c.query(
      "UPDATE usuarios SET ativo = false, desativado_em = COALESCE(desativado_em, now()) WHERE id = $1",
      [id],
    );
  const reativar = (c: Executor, id: string) =>
    c.query("UPDATE usuarios SET ativo = true, desativado_em = NULL WHERE id = $1", [id]);

  registrarEndpoint(app, endpoints.adminListarUsuarios, async (req) =>
    listarUsuariosAdmin(db, req.query),
  );

  registrarEndpoint(app, endpoints.adminFichaUsuario, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    const usuario = await buscarUsuarioAdmin(db, id);
    if (!usuario) throw naoEncontrado("Usuário não encontrado");
    const [dispositivos, sessoes, chamados, historico, tentativas] = await Promise.all([
      db.query<{ plataforma: string; ultimo_uso: Date }>(
        "SELECT plataforma, ultimo_uso FROM dispositivos_push WHERE usuario_id = $1 ORDER BY ultimo_uso DESC",
        [id],
      ),
      db.query<{
        id: string;
        plataforma: string | null;
        rotulo: string | null;
        ip: string | null;
        iniciada_em: Date;
        ultimo_uso_em: Date;
      }>(
        `SELECT DISTINCT ON (familia_id) familia_id AS id, plataforma, rotulo, host(ip) AS ip,
                iniciada_em, criado_em AS ultimo_uso_em
           FROM sessoes WHERE usuario_id = $1 AND revogada_em IS NULL AND expira_em > now()
          ORDER BY familia_id, criado_em DESC`,
        [id],
      ),
      db.query<{ atendidos: number; resposta: number | null; atendimento: number | null }>(
        `SELECT count(*)::int AS atendidos,
                round(avg(extract(epoch FROM assumido_em - recebido_em)))::int AS resposta,
                round(avg(extract(epoch FROM concluido_em - assumido_em)))::int AS atendimento
           FROM chamados WHERE assumido_por = $1 AND status = 'atendido'
            AND concluido_em > now() - interval '30 days'`,
        [id],
      ),
      auditoria.listar({ recurso: "usuario", recursoId: id, limite: 50 }),
      db.query<{ criado_em: Date; resultado: string; ip: string | null }>(
        `SELECT criado_em, resultado, host(ip) AS ip FROM tentativas_login
          WHERE usuario_id = $1 ORDER BY criado_em DESC LIMIT 20`,
        [id],
      ),
    ]);
    const ch = chamados.rows[0]!;
    return {
      usuario,
      dispositivos: dispositivos.rows.map((d) => ({
        plataforma: d.plataforma,
        ultimoUso: d.ultimo_uso.toISOString(),
      })),
      sessoes: sessoes.rows.map((s) => ({
        id: s.id,
        plataforma: s.plataforma,
        rotulo: s.rotulo,
        ip: s.ip,
        iniciadaEm: s.iniciada_em.toISOString(),
        ultimoUsoEm: s.ultimo_uso_em.toISOString(),
      })),
      chamados30d: {
        atendidos: ch.atendidos,
        mediaRespostaSeg: ch.resposta,
        mediaAtendimentoSeg: ch.atendimento,
      },
      historico,
      tentativas: tentativas.rows.map((t) => ({
        criadoEm: t.criado_em.toISOString(),
        resultado: t.resultado,
        ip: t.ip,
      })),
    };
  });

  registrarEndpoint(app, endpoints.adminCriarUsuario, async (req) => {
    const d = req.body;
    try {
      const { id, convite } = await auditoria.mudar(ctx(req, d.motivo), async (c, auditar) => {
        const { rows } = await c.query<{ id: string }>(
          "INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, $2, NULL, $3) RETURNING id",
          [d.nome, d.email, d.perfil],
        );
        const novo = rows[0]!.id;
        await definirAreas(c, novo, d.areaIds);
        await auditar({
          acao: "usuario.criar",
          recurso: "usuario",
          recursoId: novo,
          antes: null,
          depois: await retratoUsuario(c, novo),
        });
        // o painel entra por codigo; os demais recebem o convite para definir a senha
        const convite =
          d.perfil === "painel" ? null : await gerarToken(c, novo, "convite", req.usuario.id);
        return { id: novo, convite };
      });
      return {
        usuario: (await buscarUsuarioAdmin(db, id))!,
        convite: convite && {
          token: convite.token,
          expiraEm: convite.expiraEm.toISOString(),
          caminho: caminhoDoLink("convite", convite.token),
        },
      };
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw conflito("email_em_uso", "Já existe um usuário com este e-mail");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminAlterarUsuario, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    const d = req.body;
    if (id === req.usuario.id && (d.ativo === false || (d.perfil && d.perfil !== "administrador")))
      throw invalido("Você não pode desativar nem rebaixar o próprio usuário");
    await auditoria.mudar(ctx(req, d.motivo), async (c, auditar) => {
      await mudarUsuario(c, auditar, id, "usuario.alterar", async () => {
        await c.query(
          "UPDATE usuarios SET nome = COALESCE($2, nome), perfil = COALESCE($3, perfil) WHERE id = $1",
          [id, d.nome ?? null, d.perfil ?? null],
        );
        if (d.ativo === false) {
          await desativar(c, id);
          await revogarAcessos(c, id, "desativacao", req.usuario.id);
        }
        if (d.ativo === true) await reativar(c, id);
        if (d.areaIds) await definirAreas(c, id, d.areaIds);
      });
    });
    // permissoes ou areas mudaram: o WebSocket reconecta ja com o escopo novo (T12)
    if (d.ativo !== undefined || d.areaIds || d.perfil)
      hub.desconectarUsuario(id, "permissoes_alteradas");
    return (await buscarUsuarioAdmin(db, id))!;
  });

  registrarEndpoint(app, endpoints.adminDesativarUsuario, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    if (id === req.usuario.id) throw invalido("Você não pode desativar o próprio usuário");
    await auditoria.mudar(ctx(req, req.body.motivo), (c, auditar) =>
      mudarUsuario(c, auditar, id, "usuario.desativar", async () => {
        await desativar(c, id);
        await revogarAcessos(c, id, "desativacao", req.usuario.id);
      }),
    );
    hub.desconectarUsuario(id, "permissoes_alteradas");
    await avisos.resolverPorCondicao([`cadastro_pendente:${id}`]);
    return (await buscarUsuarioAdmin(db, id))!;
  });

  registrarEndpoint(app, endpoints.adminReativarUsuario, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    await auditoria.mudar(ctx(req, req.body.motivo), (c, auditar) =>
      mudarUsuario(c, auditar, id, "usuario.reativar", async () => {
        await reativar(c, id);
      }),
    );
    return (await buscarUsuarioAdmin(db, id))!;
  });

  registrarEndpoint(app, endpoints.adminDesbloquearUsuario, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    await auditoria.mudar(ctx(req, req.body.motivo), async (c, auditar) => {
      const { rows } = await c.query<{ bloqueado_ate: Date | null; tentativas_falhas: number }>(
        "SELECT bloqueado_ate, tentativas_falhas FROM usuarios WHERE id = $1 FOR UPDATE",
        [id],
      );
      if (!rows[0]) throw naoEncontrado("Usuário não encontrado");
      await c.query(
        "UPDATE usuarios SET tentativas_falhas = 0, bloqueado_ate = NULL WHERE id = $1",
        [id],
      );
      await auditar({
        acao: "usuario.desbloquear",
        recurso: "usuario",
        recursoId: id,
        antes: {
          bloqueadoAte: rows[0].bloqueado_ate?.toISOString() ?? null,
          tentativasFalhas: rows[0].tentativas_falhas,
        },
        depois: { bloqueadoAte: null, tentativasFalhas: 0 },
      });
    });
    return (await buscarUsuarioAdmin(db, id))!;
  });

  /** Convite e redefinicao: o link de uso unico que o administrador envia para a pessoa. */
  for (const [endpoint, tipo] of [
    [endpoints.adminGerarConvite, "convite"],
    [endpoints.adminGerarRedefinicao, "redefinicao"],
  ] as const)
    registrarEndpoint(app, endpoint, async (req) => {
      const id = idDaRota(req.params, "Usuário não encontrado");
      const t = await auditoria.mudar(ctx(req), async (c, auditar) => {
        const u = await retratoUsuario(c, id, true);
        if (!u) throw naoEncontrado("Usuário não encontrado");
        if (u.perfil === "painel") throw invalido("O painel entra por código, não por senha");
        if (!u.ativo) throw conflito("desativado", "Reative a pessoa antes de enviar o link");
        const token = await gerarToken(c, id, tipo, req.usuario.id);
        // o token nunca vai para a auditoria: so o fato e a validade
        await auditar({
          acao: tipo === "convite" ? "usuario.convite" : "usuario.redefinicao_senha",
          recurso: "usuario",
          recursoId: id,
          antes: null,
          depois: { expiraEm: token.expiraEm.toISOString() },
        });
        return token;
      });
      return {
        token: t.token,
        expiraEm: t.expiraEm.toISOString(),
        caminho: caminhoDoLink(tipo, t.token),
      };
    });

  registrarEndpoint(app, endpoints.adminCodigoPainel, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    const t = await auditoria.mudar(ctx(req), async (c, auditar) => {
      const u = await retratoUsuario(c, id, true);
      if (!u) throw naoEncontrado("Usuário não encontrado");
      if (u.perfil !== "painel") throw invalido("Código só para usuários do tipo painel");
      if (!u.ativo) throw conflito("desativado", "Reative o painel antes de gerar o código");
      const token = await gerarToken(c, id, "painel", req.usuario.id);
      await auditar({
        acao: "usuario.codigo_painel",
        recurso: "usuario",
        recursoId: id,
        antes: null,
        depois: { expiraEm: token.expiraEm.toISOString() },
      });
      return token;
    });
    return { codigo: t.token, expiraEm: t.expiraEm.toISOString() };
  });

  registrarEndpoint(app, endpoints.adminEncerrarSessoesUsuario, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    const encerradas = await auditoria.mudar(ctx(req, req.body.motivo), async (c, auditar) => {
      if (!(await retratoUsuario(c, id, true))) throw naoEncontrado("Usuário não encontrado");
      const n = await revogarAcessos(c, id, "encerrada_pelo_admin", req.usuario.id);
      await auditar({
        acao: "sessao.encerrar_todas",
        recurso: "usuario",
        recursoId: id,
        antes: { sessoesAbertas: n },
        depois: { sessoesAbertas: 0 },
      });
      return n;
    });
    hub.desconectarUsuario(id, "sessao_encerrada");
    return { encerradas };
  });

  registrarEndpoint(app, endpoints.adminLoteUsuarios, async (req) => {
    const d = req.body;
    if (d.acao === "definir_areas" && !d.areaIds?.length)
      throw invalido("Escolha as áreas para aplicar");
    const loteId = auditoria.novoLote();
    const ignorados: { id: string; motivo: string }[] = [];
    const alterados: string[] = [];
    await auditoria.mudar({ ...ctx(req, d.motivo), loteId }, async (c, auditar) => {
      for (const id of [...new Set(d.ids)]) {
        if (id === req.usuario.id && d.acao === "desativar") {
          ignorados.push({ id, motivo: "Você não pode desativar o próprio usuário" });
          continue;
        }
        const antes = await retratoUsuario(c, id, true);
        if (!antes) {
          ignorados.push({ id, motivo: "Usuário não encontrado" });
          continue;
        }
        if (d.acao === "encerrar_sessoes") {
          const n = await revogarAcessos(c, id, "encerrada_pelo_admin", req.usuario.id);
          await auditar({
            acao: "sessao.encerrar_todas",
            recurso: "usuario",
            recursoId: id,
            antes: { sessoesAbertas: n },
            depois: { sessoesAbertas: 0 },
          });
        } else {
          await mudarUsuario(c, auditar, id, `usuario.${d.acao}`, async () => {
            if (d.acao === "desativar") {
              await desativar(c, id);
              await revogarAcessos(c, id, "desativacao", req.usuario.id);
            } else if (d.acao === "reativar") await reativar(c, id);
            else await definirAreas(c, id, d.areaIds!);
          });
        }
        alterados.push(id);
      }
      // um lote sem ninguem valido nao muda nada, mas registra a tentativa
      if (alterados.length === 0)
        await auditar({
          acao: "usuario.lote_vazio",
          recurso: "usuario",
          recursoId: null,
          antes: null,
          depois: { acao: d.acao, ignorados: ignorados.length },
        });
    });
    for (const id of alterados) hub.desconectarUsuario(id, "permissoes_alteradas");
    return { loteId, alterados: alterados.length, ignorados };
  });
}
