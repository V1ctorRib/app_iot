// Auditoria (ad-auditoria): toda mudança administrativa com o antes e o depois, agrupada por dia,
// com o detalhe ao lado e o desfazer (que cria uma entrada nova; a original nunca muda).
import {
  AreaDeTexto,
  Avatar,
  Botao,
  Campo,
  Card,
  Chip,
  Divisor,
  Entrada,
  Painel,
  Selecao,
  Vazio,
} from "@botoeira/design-system";
import { endpoints, type AuditoriaDto } from "@botoeira/contrato";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { baixarCsv, chaveDe, cliente, useAcao, useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { ErroAcao, Topo } from "../../ui";
import { dataHora, diaLocal, hora, PERFIS } from "../../util/formato";

const TIPO: Record<
  string,
  { rotulo: string; cor?: "roxo" | "azul" | "laranja" | "verde" | "tinta" }
> = {
  rota: { rotulo: "Rota", cor: "roxo" },
  rota_sala: { rotulo: "Exceção de sala", cor: "roxo" },
  usuario: { rotulo: "Pessoa", cor: "azul" },
  configuracao: { rotulo: "Configuração" },
  sala: { rotulo: "Sala", cor: "verde" },
  area: { rotulo: "Área", cor: "laranja" },
  sessao: { rotulo: "Sessão", cor: "tinta" },
};

const VERBO: Record<string, string> = {
  criar: "criou",
  alterar: "mudou",
  excluir: "tirou",
  aprovar: "aprovou o cadastro de",
  recusar: "recusou o cadastro de",
  desativar: "desativou",
  reativar: "reativou",
  desbloquear: "desbloqueou",
  convite: "gerou um convite para",
  redefinicao_senha: "gerou um link de senha nova para",
  codigo_painel: "gerou o código de pareamento de",
  definir_areas: "mudou as áreas de",
  encerrar: "encerrou a sessão de",
  encerrar_todas: "encerrou as sessões de",
  lote_vazio: "fez uma ação em lote sem efeito em",
  desfazer: "desfez",
};
const NOME_CONFIG: Record<string, string> = {
  metas: "metas",
  escalonamento: "escalonamento",
  expediente: "expediente",
  notificacao: "quem recebe",
  emergencia: "emergência",
  avisos: "avisos",
  achados: "limites dos achados",
  cadastro: "cadastro",
  retencao: "retenção",
  turnos: "turnos",
};
const NOME_RECURSO: Record<string, string> = {
  rota: "a rota",
  rota_sala: "a exceção de sala",
  sala: "a sala",
  area: "a área",
};

type Retrato = Record<string, unknown> | null;
const retrato = (v: unknown): Retrato =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** O nome do que mudou, tirado do retrato (pessoa, sala, área, padrão da rota ou chave). */
/** Nomes de áreas e pessoas, por id, para trocar os ids dos retratos. */
type Nomes = Map<string, string>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function alvo(e: AuditoriaDto, n: Nomes): string {
  if (e.recurso === "configuracao" && e.recursoId) {
    const [chave = "", area] = e.recursoId.split(":");
    const nome = NOME_CONFIG[chave] ?? chave;
    return area && n.has(area) ? `${nome} da ${n.get(area)}` : `${nome} (geral)`;
  }
  if ((e.recurso === "usuario" || e.recurso === "sessao") && e.recursoId && n.has(e.recursoId))
    return n.get(e.recursoId)!;
  const r = retrato(e.depois) ?? retrato(e.antes);
  if (!r) return e.recursoId ?? "";
  for (const c of ["nome", "padrao", "chave", "codigo", "email"])
    if (typeof r[c] === "string") return r[c] as string;
  return e.recursoId ?? "";
}

function frase(e: AuditoriaDto, n: Nomes) {
  const [, verbo = e.acao] = e.acao.split(".");
  if (e.desfazId) return `desfez uma mudança em ${alvo(e, n)}`;
  const v = VERBO[verbo] ?? verbo.replace(/_/g, " ");
  const artigo =
    e.recurso === "usuario" || e.recurso === "sessao" ? "" : `${NOME_RECURSO[e.recurso] ?? ""} `;
  return `${v} ${artigo}${alvo(e, n)}`.replace(/\s+/g, " ").trim();
}

const mostrar = (v: unknown, n: Nomes): string => {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string" && UUID.test(v)) return n.get(v) ?? v;
  if (Array.isArray(v))
    return `[${v.map((x) => (x && typeof x === "object" && "nome" in x ? String((x as { nome: unknown }).nome) : mostrar(x, n))).join(", ")}]`;
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

/** As chaves que mudaram entre o antes e o depois. */
function diferencas(e: AuditoriaDto) {
  const a = retrato(e.antes) ?? {};
  const d = retrato(e.depois) ?? {};
  const chaves = [...new Set([...Object.keys(a), ...Object.keys(d)])].filter(
    (c) => c !== "id" && JSON.stringify(a[c]) !== JSON.stringify(d[c]),
  );
  return { a, d, chaves: chaves.length ? chaves : Object.keys(d).filter((c) => c !== "id") };
}

function resumo(e: AuditoriaDto, n: Nomes) {
  const { a, d, chaves } = diferencas(e);
  if (!e.antes) return "criado";
  if (!e.depois) return "removido";
  return chaves
    .slice(0, 2)
    .map((c) => `${c}: ${mostrar(a[c], n)} → ${mostrar(d[c], n)}`)
    .join(" · ");
}

function Detalhe({ e, n }: { e: AuditoriaDto; n: Nomes }) {
  const { pode } = useSessao();
  const [motivo, setMotivo] = useState("");
  const desfazer = useAcao(endpoints.desfazerAuditoria, [
    "/admin",
    "/configuracoes",
    "/aprovacoes",
    "/operacao",
  ]);
  const { a, d, chaves } = diferencas(e);
  const t = TIPO[e.recurso];
  return (
    <aside className="painel xl:sticky xl:top-4 xl:col-span-5" aria-label="Detalhe da mudança">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">{t?.rotulo ?? e.recurso}</span>
        <span className="t-legenda mono">#{e.id}</span>
      </div>
      <Card className="gap-3.5">
        <div className="linha gap-2.5">
          <Avatar nome={e.ator?.nome ?? "Sistema"} />
          <div className="flex flex-col">
            <span className="t-corpo-sm font-medium">
              {e.ator?.nome ?? "Sistema"}
              {e.ator?.perfil ? ` · ${PERFIS[e.ator.perfil] ?? e.ator.perfil}` : ""}
            </span>
            <span className="t-legenda">
              {dataHora(e.criadoEm)}
              {e.ip ? ` · ${e.ip}` : ""}
            </span>
          </div>
        </div>
        <span className="t-corpo-sm">{frase(e, n)}</span>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="campo">
            <span className="t-legenda">Antes</span>
            <div className="caixa mono t-corpo-sm bg-red-soft break-all text-red-ink">
              {e.antes === null
                ? "não existia"
                : chaves.map((c) => (
                    <div key={c}>
                      {c}: {mostrar(a[c], n)}
                    </div>
                  ))}
            </div>
          </div>
          <div className="campo">
            <span className="t-legenda">Depois</span>
            <div className="caixa mono t-corpo-sm bg-green-soft break-all text-green-ink">
              {e.depois === null
                ? "removido"
                : chaves.map((c) => (
                    <div key={c}>
                      {c}: {mostrar(d[c], n)}
                    </div>
                  ))}
            </div>
          </div>
        </div>
        <div className="campo">
          <span className="t-legenda">Motivo informado</span>
          <span className="t-corpo-sm">{e.motivo ? `“${e.motivo}”` : "Nenhum"}</span>
        </div>
        {e.loteId && (
          <span className="t-legenda">Parte de uma ação em lote ({e.loteId.slice(0, 8)}).</span>
        )}
        {e.desfeitaPor && (
          <span className="t-legenda">Já foi desfeita na entrada #{e.desfeitaPor}.</span>
        )}
        {e.desfazId && <span className="t-legenda">Esta entrada desfaz a #{e.desfazId}.</span>}
        {e.reversivel && pode("config.gerir") && (
          <>
            <Divisor />
            {desfazer.data ? (
              <p className="t-corpo-sm" role="status">
                Desfeita. A entrada nova é a #{desfazer.data.id}.
              </p>
            ) : (
              <form
                className="flex flex-col gap-2.5"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  desfazer.mutate({ params: { id: e.id }, corpo: { motivo } });
                }}
              >
                <Campo rotulo="Por que desfazer">
                  <AreaDeTexto
                    required
                    minLength={3}
                    rows={2}
                    value={motivo}
                    onChange={(ev) => setMotivo(ev.target.value)}
                  />
                </Campo>
                <ErroAcao erro={desfazer.error} />
                <Botao type="submit" className="self-start" disabled={desfazer.isPending}>
                  Desfazer com nova mudança
                </Botao>
              </form>
            )}
          </>
        )}
        <span className="t-legenda">Desfazer cria um registro novo. O original nunca muda.</span>
      </Card>
    </aside>
  );
}

const PERIODOS = [
  { v: "7", r: "Últimos 7 dias" },
  { v: "30", r: "Últimos 30 dias" },
  { v: "90", r: "Últimos 90 dias" },
  { v: "", r: "Tudo" },
];

export function Auditoria() {
  const { pode } = useSessao();
  const [busca, setBusca] = useSearchParams();
  const [texto, setTexto] = useState("");
  const [atorId, setAtorId] = useState("");
  const [periodo, setPeriodo] = useState("30");
  const [aberta, setAberta] = useState<AuditoriaDto | null>(null);
  const recurso = busca.get("recurso") ?? "";
  const pessoas = useConsulta(
    endpoints.adminListarUsuarios,
    { consulta: {} },
    { enabled: pode("usuarios.gerir") },
  );

  const areas = useConsulta(endpoints.listarAreas);
  const nomes: Nomes = useMemo(
    () =>
      new Map([
        ...(areas.data ?? []).map((a) => [a.id, a.nome] as const),
        ...(pessoas.data ?? []).map((p) => [p.id, p.nome] as const),
      ]),
    [areas.data, pessoas.data],
  );

  const filtros = useMemo(() => {
    const de = periodo ? new Date(Date.now() - Number(periodo) * 86_400_000) : undefined;
    return {
      ...(recurso ? { recurso } : {}),
      ...(atorId ? { atorId } : {}),
      ...(de ? { de } : {}),
    };
  }, [recurso, atorId, periodo]);

  const consulta = useInfiniteQuery({
    queryKey: chaveDe(endpoints.listarAuditoria, { consulta: filtros, infinita: true }),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      cliente.chamar(endpoints.listarAuditoria, {
        consulta: { ...filtros, limite: 100, ...(pageParam ? { antes: pageParam } : {}) },
      }),
    getNextPageParam: (ultima) => (ultima.length === 100 ? ultima.at(-1)!.id : undefined),
  });

  const t = texto.trim().toLowerCase();
  const todas = (consulta.data?.pages ?? []).flat();
  const linhas = t
    ? todas.filter((e) =>
        `${e.ator?.nome ?? ""} ${frase(e, nomes)} ${e.motivo ?? ""} ${resumo(e, nomes)}`
          .toLowerCase()
          .includes(t),
      )
    : todas;
  const grupos = new Map<string, AuditoriaDto[]>();
  for (const e of linhas) {
    const dia = diaLocal(new Date(e.criadoEm));
    grupos.set(dia, [...(grupos.get(dia) ?? []), e]);
  }
  const hoje = diaLocal(new Date());
  const ontem = diaLocal(new Date(Date.now() - 86_400_000));
  const nomeDia = (d: string) =>
    d === hoje ? "Hoje" : d === ontem ? "Ontem" : dataHora(`${d}T12:00:00`).slice(0, 5);

  function exportar() {
    const q = new URLSearchParams();
    if (filtros.recurso) q.set("recurso", filtros.recurso);
    if (filtros.atorId) q.set("atorId", filtros.atorId);
    if (filtros.de) q.set("de", filtros.de.toISOString());
    void baixarCsv(`/admin/auditoria/csv?${q}`, `auditoria-${hoje}.csv`);
  }

  return (
    <>
      <Topo
        titulo="Auditoria"
        subtitulo="Toda mudança de cadastro, permissão, rota ou configuração, com o antes e o depois. Ninguém edita nem apaga."
        acoes={<Botao onClick={exportar}>Exportar CSV</Botao>}
      />
      <Painel>
        <div className="grid gap-2.5 md:grid-cols-[2fr_repeat(3,minmax(0,1fr))]">
          <Campo rotulo="Buscar">
            <Entrada
              type="search"
              placeholder="Pessoa, sala, área ou rota"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </Campo>
          <Campo rotulo="Quem mudou">
            <Selecao value={atorId} onChange={(e) => setAtorId(e.target.value)}>
              <option value="">Qualquer pessoa</option>
              {(pessoas.data ?? [])
                .filter((p) => p.perfil !== "agente" && p.perfil !== "painel")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
            </Selecao>
          </Campo>
          <Campo rotulo="O que mudou">
            <Selecao
              value={recurso}
              onChange={(e) =>
                setBusca(e.target.value ? { recurso: e.target.value } : {}, { replace: true })
              }
            >
              <option value="">Tudo</option>
              {Object.entries(TIPO).map(([v, x]) => (
                <option key={v} value={v}>
                  {x.rotulo}
                </option>
              ))}
            </Selecao>
          </Campo>
          <Campo rotulo="Período">
            <Selecao value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
              {PERIODOS.map((p) => (
                <option key={p.v} value={p.v}>
                  {p.r}
                </option>
              ))}
            </Selecao>
          </Campo>
        </div>
      </Painel>

      <div className="grid items-start gap-5 xl:grid-cols-12">
        <section
          className={`painel gap-1.5 ${aberta ? "xl:col-span-7" : "xl:col-span-12"}`}
          data-tutorial="auditoria-lista"
        >
          {consulta.error ? (
            <ErroAcao erro={consulta.error} />
          ) : consulta.isPending ? (
            <p className="t-corpo-sm suave" role="status">
              Carregando…
            </p>
          ) : linhas.length === 0 ? (
            <Vazio titulo="Nenhuma mudança com esses filtros" />
          ) : (
            [...grupos].map(([dia, itens]) => (
              <div key={dia} className="flex flex-col gap-1.5">
                <span className="t-legenda px-1.5 pt-2">{nomeDia(dia)}</span>
                {itens.map((e) => {
                  const tipo = TIPO[e.recurso];
                  const sel = aberta?.id === e.id;
                  return (
                    <button
                      key={e.id}
                      type="button"
                      className={`pilula items-start gap-3 text-left${sel ? " border-line-strong bg-panel-strong" : ""}`}
                      aria-pressed={sel}
                      onClick={() => setAberta(e)}
                    >
                      <span className="t-legenda mono w-11 pt-0.5">{hora(e.criadoEm)}</span>
                      <Avatar nome={e.ator?.nome ?? "Sistema"} className="size-6.5 text-[10px]" />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="t-corpo-sm">
                          <span className="font-medium">{e.ator?.nome ?? "Sistema"}</span>{" "}
                          {frase(e, nomes)}
                        </span>
                        <span className="t-legenda truncate">
                          {resumo(e, nomes)}
                          {e.desfeitaPor ? " · desfeita" : ""}
                        </span>
                      </span>
                      <Chip cor={tipo?.cor}>{tipo?.rotulo ?? e.recurso}</Chip>
                    </button>
                  );
                })}
              </div>
            ))
          )}
          {consulta.hasNextPage && (
            <Botao
              className="self-center"
              disabled={consulta.isFetchingNextPage}
              onClick={() => void consulta.fetchNextPage()}
            >
              Carregar mais
            </Botao>
          )}
        </section>
        {aberta && <Detalhe key={aberta.id} e={aberta} n={nomes} />}
      </div>
    </>
  );
}
