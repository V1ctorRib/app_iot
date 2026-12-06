// Histórico (op-historico): todos os chamados com filtros, filtros salvos, exportação e o detalhe de
// cada um numa gaveta, com a linha do tempo completa.
import {
  Botao,
  Campo,
  Chip,
  Entrada,
  Gaveta,
  Painel,
  Ponto,
  Selecao,
  Tabela,
  Vazio,
  type Cor,
} from "@botoeira/design-system";
import { endpoints, type ChamadoDto, type EventoChamadoDto } from "@botoeira/contrato";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { baixarCsv, cliente, useAcao, useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { ErroAcao, Estado, Topo } from "../../ui";
import { STATUS, dataHora, diaLocal, duracao, nomeSala } from "../../util/formato";

const PAGINA = 50;

interface Filtros {
  q: string;
  dias: string;
  area: string;
  status: string;
  quem: string;
}
const VAZIO: Filtros = { q: "", dias: "7", area: "", status: "", quem: "" };

const espera = (c: ChamadoDto) =>
  c.assumidoEm
    ? (new Date(c.assumidoEm).getTime() - new Date(c.recebidoEm).getTime()) / 1000
    : c.canceladoEm
      ? (new Date(c.canceladoEm).getTime() - new Date(c.recebidoEm).getTime()) / 1000
      : null;
const total = (c: ChamadoDto) =>
  c.concluidoEm
    ? (new Date(c.concluidoEm).getTime() - new Date(c.recebidoEm).getTime()) / 1000
    : null;

function situacao(c: ChamadoDto): { cor: Cor; texto: string } {
  if (c.status === "cancelado") return { cor: "vermelho", texto: "Cancelado pela sala" };
  if (c.status === "aguardando") return { cor: "azul", texto: "Aguardando" };
  if (c.status === "a_caminho") return { cor: "laranja", texto: "A caminho" };
  return { cor: "verde", texto: "Atendido" };
}

const quantil = (xs: number[], q: number) => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.floor(q * o.length))]!;
};

const EVENTOS: Record<string, string> = {
  criado: "Chegou da botoeira",
  reenviado: "A botoeira reenviou",
  a_caminho: "Assumiu",
  concluido: "Concluiu",
  cancelado: "A sala cancelou",
  transferido: "Transferido",
  escalonado: "Escalonado",
  desvinculado: "A botoeira deixou de acompanhar",
};

function linhaDoEvento(e: EventoChamadoDto) {
  const d = (e.detalhe ?? {}) as Record<string, unknown>;
  const partes = [EVENTOS[e.tipo] ?? e.tipo, e.usuario?.nome];
  if (e.tipo === "transferido")
    partes.push(`para ${e.area?.nome ?? d.para}${d.motivo ? `: "${d.motivo}"` : ""}`);
  if (e.tipo === "concluido" && d.observacao) partes.push(`"${d.observacao}"`);
  if (e.tipo === "escalonado" && d.etapa) partes.push(`etapa ${d.etapa}`);
  return partes.filter(Boolean).join(" · ");
}

function Detalhe({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const consulta = useConsulta(endpoints.detalharChamado, { params: { id } });
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo="Chamado">
      <Estado consulta={consulta}>
        {(c) => (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="t-titulo">{c.descricao}</span>
              <Link className="t-corpo-sm suave" to={`/salas/${c.sala.id}`}>
                {nomeSala(c.sala)}
              </Link>
              <div className="linha flex-wrap gap-1.5">
                <Chip cor={situacao(c).cor === "cinza" ? undefined : (situacao(c).cor as "verde")}>
                  {situacao(c).texto}
                </Chip>
                {c.areas.map((a) => (
                  <Chip key={a.id}>{a.nome}</Chip>
                ))}
                {c.prioridade === "alta" && <Chip cor="vermelho">Emergência</Chip>}
                {c.etiquetas?.map((t) => (
                  <Chip key={t} cor="azul">
                    {t}
                  </Chip>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="caixa">
                <div className="flex flex-col">
                  <span className="t-legenda">Espera</span>
                  <span className="n">{duracao(espera(c))}</span>
                </div>
              </div>
              <div className="caixa">
                <div className="flex flex-col">
                  <span className="t-legenda">Total</span>
                  <span className="n">{duracao(total(c))}</span>
                </div>
              </div>
              <div className="caixa">
                <div className="flex flex-col">
                  <span className="t-legenda">Meta</span>
                  <span className="n">{duracao(c.metaRespostaSeg)}</span>
                </div>
              </div>
            </div>
            {c.observacao && (
              <div className="caixa t-corpo-sm">
                <span className="font-medium">Observação:</span> {c.observacao}
              </div>
            )}
            <section className="flex flex-col gap-2">
              <span className="t-titulo-sm">Linha do tempo</span>
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {c.eventos.map((e, i) => (
                  <li key={i} className="linha t-corpo-sm items-start gap-2.5">
                    <span className="t-legenda n w-24 shrink-0">{dataHora(e.criadoEm)}</span>
                    <span>{linhaDoEvento(e)}</span>
                  </li>
                ))}
              </ol>
            </section>
            <section className="flex flex-col gap-2">
              <span className="t-titulo-sm">A sala hoje</span>
              <p className="t-corpo-sm suave">
                {c.mesmaSala.hojeTotal} chamados hoje, {c.mesmaSala.hojeMesmoPedido} com o mesmo
                pedido.
              </p>
              {c.mesmaSala.ultimos.map((u) => (
                <div key={u.id} className="pilula t-corpo-sm">
                  <span className="t-legenda n">{dataHora(u.recebidoEm)}</span>
                  <span className="flex-1">{u.descricao}</span>
                  <span className="suave">
                    {u.observacao ? `"${u.observacao}"` : STATUS[u.status]}
                  </span>
                </div>
              ))}
            </section>
          </div>
        )}
      </Estado>
    </Gaveta>
  );
}

function consultaDe(f: Filtros) {
  const de = new Date();
  de.setDate(de.getDate() - Number(f.dias));
  de.setHours(0, 0, 0, 0);
  return {
    q: f.q.trim() || undefined,
    de,
    area: f.area || undefined,
    status: f.status ? [f.status as ChamadoDto["status"]] : undefined,
    assumidoPor: f.quem || undefined,
    ordem: "recentes" as const,
    limite: PAGINA,
  };
}

function FiltrosSalvos({ filtros, aplicar }: { filtros: Filtros; aplicar: (f: Filtros) => void }) {
  const lista = useConsulta(endpoints.listarFiltros, { consulta: { tela: "historico" } });
  const salvar = useAcao(endpoints.salvarFiltro, ["/filtros"]);
  const excluir = useAcao(endpoints.excluirFiltro, ["/filtros"]);
  const [nome, setNome] = useState<string | null>(null);
  return (
    <div className="linha flex-wrap gap-1.5">
      <span className="t-legenda">Filtros salvos</span>
      {(lista.data ?? []).map((f) => (
        <span key={f.id} className="linha gap-0.5">
          <Botao
            variante="suave"
            onClick={() => aplicar({ ...VAZIO, ...(f.filtros as Partial<Filtros>) })}
          >
            {f.nome}
          </Botao>
          <button
            type="button"
            className="btn btn-icone"
            aria-label={`Excluir o filtro ${f.nome}`}
            onClick={() => excluir.mutate({ params: { id: f.id } })}
          >
            ×
          </button>
        </span>
      ))}
      {nome === null ? (
        <Botao onClick={() => setNome("")}>Salvar este filtro</Botao>
      ) : (
        <form
          className="linha gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate(
              { corpo: { tela: "historico", nome, filtros: { ...filtros } } },
              { onSuccess: () => setNome(null) },
            );
          }}
        >
          <Entrada
            aria-label="Nome do filtro"
            placeholder="Nome do filtro"
            required
            maxLength={60}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            autoFocus
          />
          <Botao type="submit" variante="primario">
            Salvar
          </Botao>
          <Botao onClick={() => setNome(null)}>Cancelar</Botao>
        </form>
      )}
      <ErroAcao erro={salvar.error} />
    </div>
  );
}

export function Historico() {
  const { pode } = useSessao();
  const [f, setF] = useState<Filtros>(VAZIO);
  const [aberto, setAberto] = useState<string | null>(null);
  const [erroExportar, setErroExportar] = useState<unknown>(null);
  const areas = useConsulta(endpoints.listarAreas);
  const consulta = consultaDe(f);
  const lista = useInfiniteQuery({
    queryKey: [endpoints.listarChamados.url, "historico", f],
    initialPageParam: undefined as Date | undefined,
    queryFn: ({ pageParam }) =>
      cliente.chamar(endpoints.listarChamados, { consulta: { ...consulta, antes: pageParam } }),
    getNextPageParam: (ultima) =>
      ultima.length === PAGINA ? new Date(ultima[ultima.length - 1]!.recebidoEm) : undefined,
  });
  const chamados = useMemo(() => lista.data?.pages.flat() ?? [], [lista.data]);
  const pessoas = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of chamados) if (c.assumidoPor) m.set(c.assumidoPor.id, c.assumidoPor.nome);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [chamados]);
  const esperas = chamados.map(espera).filter((x): x is number => x !== null);

  async function exportar() {
    setErroExportar(null);
    const p = new URLSearchParams({ de: consulta.de.toISOString(), ate: new Date().toISOString() });
    if (f.area) p.set("area", f.area);
    if (f.status) p.set("status", f.status);
    try {
      await baixarCsv(`/chamados/exportar?${p}`, `chamados-${diaLocal(new Date())}.csv`);
    } catch (e) {
      setErroExportar(e);
    }
  }

  const campo = (k: keyof Filtros) => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }),
  });

  return (
    <>
      <Topo
        titulo="Histórico"
        subtitulo="Todos os chamados, com a linha do tempo completa de cada um"
        acoes={
          pode("chamados.exportar") && (
            <Botao variante="primario" onClick={() => void exportar()}>
              Exportar CSV
            </Botao>
          )
        }
      />
      <ErroAcao erro={erroExportar} />
      <Painel aria-label="Filtros" data-tutorial="historico-filtros">
        <div className="grid gap-2.5 lg:grid-cols-[2fr_repeat(4,minmax(0,1fr))]">
          <Campo rotulo="Buscar">
            <Entrada placeholder="Sala, pedido ou observação" {...campo("q")} />
          </Campo>
          <Campo rotulo="Período">
            <Selecao {...campo("dias")}>
              <option value="0">Hoje</option>
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="365">Último ano</option>
            </Selecao>
          </Campo>
          <Campo rotulo="Área">
            <Selecao {...campo("area")}>
              <option value="">Todas</option>
              {(areas.data ?? []).map((a) => (
                <option key={a.id} value={a.codigo}>
                  {a.nome}
                </option>
              ))}
            </Selecao>
          </Campo>
          <Campo rotulo="Situação">
            <Selecao {...campo("status")}>
              <option value="">Todas</option>
              {Object.entries(STATUS).map(([v, r]) => (
                <option key={v} value={v}>
                  {r}
                </option>
              ))}
            </Selecao>
          </Campo>
          <Campo rotulo="Quem atendeu">
            <Selecao {...campo("quem")}>
              <option value="">Qualquer pessoa</option>
              {pessoas.map(([id, nome]) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </Selecao>
          </Campo>
        </div>
        <FiltrosSalvos filtros={f} aplicar={setF} />
      </Painel>
      <div className="linha t-corpo-sm suave flex-wrap gap-5">
        <span>
          <span className="n text-ink">{chamados.length}</span>
          {lista.hasNextPage ? "+" : ""} chamados
        </span>
        <span>
          Espera mediana <span className="n text-ink">{duracao(quantil(esperas, 0.5))}</span>
        </span>
        <span>
          Pior caso (9 em 10) <span className="n text-ink">{duracao(quantil(esperas, 0.9))}</span>
        </span>
        <span>
          Cancelados pela sala{" "}
          <span className="n text-ink">
            {chamados.filter((c) => c.status === "cancelado").length}
          </span>
        </span>
      </div>
      <Estado consulta={{ data: lista.data, error: lista.error, isPending: lista.isPending }}>
        {() => (
          <Painel>
            <Tabela
              larguraMinima={960}
              linhas={chamados}
              chave={(c) => c.id}
              aoClicar={(c) => setAberto(c.id)}
              vazio={<Vazio titulo="Nenhum chamado com esses filtros" />}
              colunas={[
                {
                  titulo: "Recebido",
                  largura: "120px",
                  celula: (c) => <span className="suave">{dataHora(c.recebidoEm)}</span>,
                },
                {
                  titulo: "Sala",
                  celula: (c) => <span className="font-medium">{c.sala.nome}</span>,
                },
                { titulo: "Pedido", largura: "1.3fr", celula: (c) => c.descricao },
                {
                  titulo: "Área",
                  largura: "110px",
                  celula: (c) => <Chip>{c.areas[0]?.nome ?? "—"}</Chip>,
                },
                {
                  titulo: "Situação",
                  celula: (c) => (
                    <span className="linha gap-1.5">
                      <Ponto cor={situacao(c).cor} />
                      {situacao(c).texto}
                    </span>
                  ),
                },
                {
                  titulo: "Quem atendeu",
                  largura: "1.2fr",
                  celula: (c) => <span className="suave">{c.assumidoPor?.nome ?? "—"}</span>,
                },
                {
                  titulo: "Espera",
                  largura: "80px",
                  celula: (c) => {
                    const e = espera(c);
                    const fora = e !== null && c.metaRespostaSeg !== null && e > c.metaRespostaSeg;
                    return (
                      <span className={`n${fora ? " texto-laranja" : " suave"}`}>{duracao(e)}</span>
                    );
                  },
                },
                {
                  titulo: "Total",
                  largura: "80px",
                  celula: (c) => <span className="n">{duracao(total(c))}</span>,
                },
              ]}
            />
          </Painel>
        )}
      </Estado>
      {lista.hasNextPage && (
        <div className="topo t-legenda">
          <span>Mostrando {chamados.length}</span>
          <Botao disabled={lista.isFetchingNextPage} onClick={() => void lista.fetchNextPage()}>
            Carregar mais
          </Botao>
        </div>
      )}
      {aberto && <Detalhe id={aberto} aoFechar={() => setAberto(null)} />}
    </>
  );
}
