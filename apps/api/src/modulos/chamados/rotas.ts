import { endpoints } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { gerarCsv } from "../../compartilhado/csv.js";
import type { Db } from "../../compartilhado/db.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import { conflito, invalido, naoEncontrado } from "../../compartilhado/erros.js";
import { ehUuid, idDaRota } from "../../compartilhado/idDaRota.js";
import { ehViolacaoUnica } from "../../compartilhado/db.js";
import type { ServicoChamados } from "./servico.js";

/** Linhas de uma exportacao. Acima disso, a API pede um periodo menor em vez de cortar. */
export const LIMITE_EXPORTACAO = 50_000;

export function rotasChamados(
  app: FastifyInstance,
  db: Db,
  chamados: ServicoChamados,
  fuso: string,
) {
  const id = (p: unknown) => idDaRota(p, "Chamado não encontrado");

  // Lista SEMPRE filtrada pelas areas do escopo (regra 1); quem ve todas, ve tudo
  registrarEndpoint(app, endpoints.listarChamados, async (req) =>
    chamados.listar(req.usuario, req.query),
  );

  registrarEndpoint(app, endpoints.meusChamados, async (req) => chamados.meus(req.usuario, fuso));

  // CSV do periodo (ate 366 dias), no escopo de quem exporta
  registrarEndpoint(app, endpoints.exportarChamados, async (req, rep) => {
    const q = req.query;
    const lista = await chamados.listar(
      req.usuario,
      { de: q.de, ate: q.ate, area: q.area, status: q.status, limite: LIMITE_EXPORTACAO + 1 },
      LIMITE_EXPORTACAO + 1,
    );
    // nunca entrega um CSV cortado sem avisar: com mais linhas que o limite, pede um periodo menor
    if (lista.length > LIMITE_EXPORTACAO)
      throw invalido(
        `O período tem mais de ${LIMITE_EXPORTACAO.toLocaleString("pt-BR")} chamados. Escolha um período menor.`,
      );
    const seg = (a: string | null, b: string | null) =>
      a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 1000) : null;
    const csv = gerarCsv(
      [
        "id",
        "recebido_em",
        "sala",
        "pedido",
        "descricao",
        "prioridade",
        "status",
        "areas",
        "assumido_por",
        "resposta_seg",
        "atendimento_seg",
        "meta_resposta_seg",
        "observacao",
        "etiquetas",
      ],
      lista.map((c) => [
        c.id,
        c.recebidoEm,
        c.sala.nome,
        c.pedido,
        c.descricao,
        c.prioridade,
        c.status,
        c.areas.map((a) => a.nome).join(", "),
        c.assumidoPor?.nome ?? "",
        seg(c.recebidoEm, c.assumidoEm),
        seg(c.assumidoEm, c.concluidoEm),
        c.metaRespostaSeg,
        c.observacao,
        c.etiquetas.join(", "),
      ]),
    );
    return rep
      .code(200)
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", 'attachment; filename="chamados.csv"')
      .send(csv);
  });

  registrarEndpoint(app, endpoints.detalharChamado, async (req) =>
    chamados.detalhar(req.usuario, id(req.params), fuso),
  );

  registrarEndpoint(app, endpoints.aCaminho, async (req) =>
    chamados.aCaminho(req.usuario, id(req.params)),
  );

  registrarEndpoint(app, endpoints.concluir, async (req) =>
    chamados.concluir(req.usuario, id(req.params), req.body ?? {}),
  );

  registrarEndpoint(app, endpoints.transferir, async (req) =>
    chamados.transferir(req.usuario, id(req.params), req.body.area, req.body.motivo),
  );

  // ---- Filtros salvos: cada pessoa so ve e apaga os proprios ----
  const paraFiltro = (r: {
    id: string;
    tela: "historico" | "analise" | "auditoria";
    nome: string;
    filtros: Record<string, unknown>;
    criado_em: Date;
  }) => ({
    id: r.id,
    tela: r.tela,
    nome: r.nome,
    filtros: r.filtros,
    criadoEm: r.criado_em.toISOString(),
  });

  registrarEndpoint(app, endpoints.listarFiltros, async (req) => {
    const { rows } = await db.query(
      `SELECT id, tela, nome, filtros, criado_em FROM filtros_salvos
        WHERE usuario_id = $1 AND tela = $2 ORDER BY nome`,
      [req.usuario.id, req.query.tela],
    );
    return rows.map(paraFiltro);
  });

  registrarEndpoint(app, endpoints.salvarFiltro, async (req, rep) => {
    try {
      const { rows } = await db.query(
        `INSERT INTO filtros_salvos (usuario_id, tela, nome, filtros) VALUES ($1, $2, $3, $4)
         RETURNING id, tela, nome, filtros, criado_em`,
        [req.usuario.id, req.body.tela, req.body.nome, req.body.filtros],
      );
      return rep.code(201).send(paraFiltro(rows[0]));
    } catch (e) {
      if (ehViolacaoUnica(e)) throw conflito("nome_em_uso", "Já existe um filtro com esse nome");
      throw e;
    }
  });

  registrarEndpoint(app, endpoints.excluirFiltro, async (req) => {
    if (!ehUuid(req.params.id)) throw naoEncontrado("Filtro não encontrado");
    const { rowCount } = await db.query(
      "DELETE FROM filtros_salvos WHERE id = $1 AND usuario_id = $2",
      [req.params.id, req.usuario.id],
    );
    if (!rowCount) throw naoEncontrado("Filtro não encontrado");
  });
}
