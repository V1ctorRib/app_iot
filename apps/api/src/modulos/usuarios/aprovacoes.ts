// Aprovacao do autocadastro: a pessoa escolhe a area no primeiro acesso, mas so recebe chamados
// depois que um lider dessa area (ou o administrador) aprova. O lider so ve e aprova a propria area.
import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import type { Db } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { conflito, invalido, naoEncontrado } from "../../compartilhado/erros.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";
import type { ServicoAuditoria } from "../auditoria/servico.js";
import type { ServicoAvisos } from "../avisos/servico.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import type { ServicoPush } from "../notificacoes/push.js";
import { alcanca, areasDoEscopo, negarAcesso, tem } from "../permissoes/escopo.js";
import { buscarUsuario, definirAreas } from "./repositorio.js";
import { retratoUsuario, revogarAcessos } from "./rotas.js";

export function rotasAprovacoes(
  app: FastifyInstance,
  db: Db,
  hub: HubTempoReal,
  push: ServicoPush,
  auditoria: ServicoAuditoria,
  avisos: ServicoAvisos,
) {
  registrarEndpoint(app, endpoints.listarAprovacoes, async (req) => {
    const { rows } = await db.query<{
      id: string;
      nome: string;
      email: string;
      area: { id: string; codigo: string; nome: string } | null;
      criado_em: Date;
    }>(
      `SELECT u.id, u.nome, u.email, u.criado_em,
              CASE WHEN a.id IS NULL THEN NULL
                   ELSE json_build_object('id', a.id, 'codigo', a.codigo, 'nome', a.nome) END AS area
         FROM usuarios u LEFT JOIN areas a ON a.id = u.area_solicitada_id
        WHERE u.aprovacao = 'pendente' AND u.ativo
          AND ($1::uuid[] IS NULL OR u.area_solicitada_id = ANY($1))
        ORDER BY u.criado_em`,
      [areasDoEscopo(req.usuario)],
    );
    return rows.map((r) => ({
      usuario: { id: r.id, nome: r.nome, email: r.email },
      areaSolicitada: r.area,
      solicitadoEm: r.criado_em.toISOString(),
    }));
  });

  /** Carrega o pendente respeitando o escopo: fora da area do lider e 404 com auditoria. */
  async function pendenteVisivel(
    req: Parameters<typeof origemDe>[0],
    id: string,
    acao: string,
  ): Promise<{ areaSolicitadaId: string | null }> {
    const { rows } = await db.query<{ area_solicitada_id: string | null; aprovacao: string }>(
      "SELECT area_solicitada_id, aprovacao FROM usuarios WHERE id = $1 AND ativo",
      [id],
    );
    const r = rows[0];
    if (!r) throw naoEncontrado("Cadastro não encontrado");
    const visivel =
      req.usuario.escopo.todas ||
      (r.area_solicitada_id && alcanca(req.usuario, [r.area_solicitada_id]));
    if (!visivel)
      await negarAcesso(
        db,
        req.usuario,
        { acao, recurso: "aprovacao", recursoId: id },
        "Cadastro não encontrado",
      );
    if (r.aprovacao !== "pendente") throw conflito("ja_decidido", "Este cadastro já foi decidido");
    return { areaSolicitadaId: r.area_solicitada_id };
  }

  registrarEndpoint(app, endpoints.aprovarCadastro, async (req) => {
    const id = idDaRota(req.params, "Cadastro não encontrado");
    const { areaSolicitadaId } = await pendenteVisivel(req, id, "aprovar");
    const areaIds = req.body.areaIds ?? (areaSolicitadaId ? [areaSolicitadaId] : []);
    if (areaIds.length === 0) throw invalido("Escolha a área da pessoa");
    // o lider so aprova para as proprias areas, e so o administrador cria lideres
    if (areaIds.some((a) => !alcanca(req.usuario, [a])))
      await negarAcesso(db, req.usuario, {
        acao: "aprovar",
        recurso: "area",
        recursoId: areaIds[0],
      });
    if (req.body.perfil === "lider" && !tem(req.usuario, "usuarios.gerir"))
      throw invalido("Só o administrador aprova alguém como líder");

    await auditoria.mudar({ ator: req.usuario, origem: origemDe(req) }, async (c, auditar) => {
      const antes = await retratoUsuario(c, id, true);
      if (antes?.aprovacao !== "pendente")
        throw conflito("ja_decidido", "Este cadastro já foi decidido");
      await c.query(
        `UPDATE usuarios SET aprovacao = 'aprovado', perfil = $2, aprovacao_decidida_por = $3,
                aprovacao_decidida_em = now() WHERE id = $1`,
        [id, req.body.perfil, req.usuario.id],
      );
      await definirAreas(c, id, areaIds);
      await auditar({
        acao: "usuario.aprovar",
        recurso: "usuario",
        recursoId: id,
        antes,
        depois: await retratoUsuario(c, id),
      });
    });
    // reconecta ja com as permissoes; avisa a pessoa no celular
    hub.desconectarUsuario(id, "permissoes_alteradas");
    await avisos.resolverPorCondicao([`cadastro_pendente:${id}`]);
    void push
      .paraUsuarios([id], {
        titulo: "Cadastro aprovado",
        corpo: "Você já recebe os chamados da sua área.",
        dados: { tipo: "aprovacao" },
        registro: { motivo: "aprovacao" },
      })
      .catch(() => undefined);
    return (await buscarUsuario(db, id))!;
  });

  registrarEndpoint(app, endpoints.recusarCadastro, async (req) => {
    const id = idDaRota(req.params, "Cadastro não encontrado");
    await pendenteVisivel(req, id, "recusar");
    await auditoria.mudar(
      { ator: req.usuario, origem: origemDe(req), motivo: req.body.motivo },
      async (c, auditar) => {
        const antes = await retratoUsuario(c, id, true);
        if (antes?.aprovacao !== "pendente")
          throw conflito("ja_decidido", "Este cadastro já foi decidido");
        await c.query(
          `UPDATE usuarios SET aprovacao = 'recusado', aprovacao_decidida_por = $2,
                  aprovacao_decidida_em = now() WHERE id = $1`,
          [id, req.usuario.id],
        );
        await revogarAcessos(c, id);
        await auditar({
          acao: "usuario.recusar",
          recurso: "usuario",
          recursoId: id,
          antes,
          depois: await retratoUsuario(c, id),
        });
      },
    );
    hub.desconectarUsuario(id, "sessao_encerrada");
    await avisos.resolverPorCondicao([`cadastro_pendente:${id}`]);
  });
}
