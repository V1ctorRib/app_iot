import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { emTransacao, ehViolacaoUnica, type Db } from "../../compartilhado/db.js";
import { conflito, invalido, naoEncontrado } from "../../compartilhado/erros.js";
import type { ServicoAutenticacao } from "../autenticacao/servico.js";
import { gerarHashSenha, validarForcaSenha } from "../autenticacao/senhas.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import { buscarUsuario, definirAreas, listarUsuarios } from "./repositorio.js";
import { idDaRota } from "../../compartilhado/idDaRota.js";

/** Cadastro de usuarios (RF10) - somente administrador. */
export function rotasUsuarios(
  app: FastifyInstance,
  db: Db,
  auth: ServicoAutenticacao,
  hub: HubTempoReal,
) {
  registrarEndpoint(app, endpoints.adminListarUsuarios, async () => listarUsuarios(db));

  registrarEndpoint(app, endpoints.adminCriarUsuario, async (req) => {
    const d = req.body;
    const fraca = validarForcaSenha(d.senha);
    if (fraca) throw invalido(fraca);
    const hash = await gerarHashSenha(d.senha);
    try {
      const id = await emTransacao(db, async (c) => {
        const { rows } = await c.query<{ id: string }>(
          "INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, $2, $3, $4) RETURNING id",
          [d.nome, d.email, hash, d.perfil],
        );
        await definirAreas(c, rows[0]!.id, d.areaIds);
        return rows[0]!.id;
      });
      return (await buscarUsuario(db, id))!;
    } catch (e) {
      if (ehViolacaoUnica(e))
        throw conflito("email_em_uso", "Já existe um usuário com este e-mail");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.adminAlterarUsuario, async (req) => {
    const id = idDaRota(req.params, "Usuário não encontrado");
    const d = req.body;
    const atual = await buscarUsuario(db, id);
    if (!atual) throw naoEncontrado("Usuário não encontrado");
    if (id === req.usuario.id && (d.ativo === false || (d.perfil && d.perfil !== "administrador")))
      throw invalido("Você não pode desativar nem rebaixar o próprio usuário");
    if (d.senha !== undefined) {
      const fraca = validarForcaSenha(d.senha);
      if (fraca) throw invalido(fraca);
    }
    const hash = d.senha !== undefined ? await gerarHashSenha(d.senha) : undefined;

    await emTransacao(db, async (c) => {
      await c.query(
        `UPDATE usuarios SET nome = COALESCE($2, nome), perfil = COALESCE($3, perfil),
                ativo = COALESCE($4, ativo), senha_hash = COALESCE($5, senha_hash),
                tentativas_falhas = CASE WHEN $5::text IS NULL THEN tentativas_falhas ELSE 0 END,
                bloqueado_ate = CASE WHEN $5::text IS NULL THEN bloqueado_ate ELSE NULL END
          WHERE id = $1`,
        [id, d.nome ?? null, d.perfil ?? null, d.ativo ?? null, hash ?? null],
      );
      if (d.areaIds) await definirAreas(c, id, d.areaIds);
    });

    // Desativado ou senha trocada: tokens revogados, push removido, WebSocket derrubado (T12)
    if (d.ativo === false || hash) await auth.revogarTudo(id);
    if (d.ativo === false || hash || d.areaIds || d.perfil)
      hub.desconectarUsuario(id, "permissoes_alteradas");
    return (await buscarUsuario(db, id))!;
  });
}
