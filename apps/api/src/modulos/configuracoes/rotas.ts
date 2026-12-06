import { CHAVES_DE_CONFIGURACAO, endpoints, type ChaveConfiguracao } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { origemDe } from "../../compartilhado/contexto.js";
import type { Db } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { invalido, naoEncontrado } from "../../compartilhado/erros.js";
import type { ServicoAuditoria } from "../auditoria/servico.js";
import { alcanca, areasDoEscopo, negarAcesso } from "../permissoes/escopo.js";
import { porArea, validarValor, type ServicoConfiguracoes } from "./servico.js";

const recursoId = (chave: string, areaId: string | null) => `${chave}:${areaId ?? "global"}`;

export function rotasConfiguracoes(
  app: FastifyInstance,
  db: Db,
  config: ServicoConfiguracoes,
  auditoria: ServicoAuditoria,
) {
  auditoria.registrarDesfazedor("config.alterar", {
    atual: async (c, id) => {
      const [chave, area] = id.split(":") as [ChaveConfiguracao, string];
      return config.gravado(c, chave, area === "global" ? null : area);
    },
    restaurar: async (c, id, antes) => {
      const [chave, area] = id.split(":") as [ChaveConfiguracao, string];
      await config.gravar(c, chave, area === "global" ? null : area, antes, null);
    },
    depois: () => config.limparCache(),
  });

  registrarEndpoint(app, endpoints.listarConfiguracoes, async (req) => {
    const u = req.usuario;
    if (req.query.areaId && !alcanca(u, [req.query.areaId]))
      await negarAcesso(db, u, {
        acao: "ver",
        recurso: "configuracao",
        recursoId: req.query.areaId,
      });
    const escopo = areasDoEscopo(u);
    const { rows } = await db.query<{ id: string }>(
      `SELECT id FROM areas WHERE ativa AND ($1::uuid[] IS NULL OR id = ANY($1))
         AND ($2::uuid IS NULL OR id = $2) ORDER BY nome`,
      [escopo, req.query.areaId ?? null],
    );
    const globais = await Promise.all(CHAVES_DE_CONFIGURACAO.map((k) => config.entrada(k)));
    const areas = await Promise.all(
      rows.map(async ({ id }) => ({
        areaId: id,
        entradas: await Promise.all(
          CHAVES_DE_CONFIGURACAO.filter(porArea).map((k) => config.entrada(k, id)),
        ),
      })),
    );
    return { globais, areas };
  });

  registrarEndpoint(app, endpoints.alterarConfiguracao, async (req) => {
    const { chave } = req.params;
    const { areaId, motivo } = req.body;
    if (areaId && !porArea(chave)) throw invalido("Esta configuração não varia por área");
    if (areaId) {
      const existe = await db.query("SELECT 1 FROM areas WHERE id = $1", [areaId]);
      if (!existe.rowCount) throw naoEncontrado("Área não encontrada");
    }
    const valor = validarValor(chave, req.body.valor);
    await auditoria.mudar(
      { ator: req.usuario, origem: origemDe(req), motivo },
      async (c, auditar) => {
        const antes = await config.gravado(c, chave, areaId);
        await config.gravar(c, chave, areaId, valor, req.usuario.id);
        await auditar({
          acao: "config.alterar",
          recurso: "configuracao",
          recursoId: recursoId(chave, areaId),
          antes,
          depois: valor,
        });
      },
    );
    config.limparCache();
    return config.entrada(chave, areaId);
  });

  registrarEndpoint(app, endpoints.removerConfiguracao, async (req) => {
    const { chave } = req.params;
    const areaId = req.query.areaId ?? null;
    await auditoria.mudar({ ator: req.usuario, origem: origemDe(req) }, async (c, auditar) => {
      const antes = await config.gravado(c, chave, areaId);
      if (antes === null) throw naoEncontrado("Não há valor próprio para remover");
      await config.gravar(c, chave, areaId, null, req.usuario.id);
      await auditar({
        acao: "config.alterar",
        recurso: "configuracao",
        recursoId: recursoId(chave, areaId),
        antes,
        depois: null,
      });
    });
    config.limparCache();
  });
}
