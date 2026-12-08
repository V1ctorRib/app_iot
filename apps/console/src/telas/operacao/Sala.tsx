// Detalhe da sala (op-sala): o chamado aberto, o histórico, o que a sala mais pede, o achado e a
// botoeira. O administrador edita a sala por aqui.
import {
  Banner,
  Botao,
  Campo,
  Card,
  Chip,
  Divisor,
  Entrada,
  Gaveta,
  Icone,
  Interruptor,
  Painel,
  Ponto,
  Selecao,
  Tabela,
  Tracos,
  Vazio,
} from "@botoeira/design-system";
import { endpoints, type ChamadoDto, type SalaDetalheDto } from "@botoeira/contrato";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { useAcao, useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { ErroAcao, Estado } from "../../ui";
import { dataHora, duracao, segundosDesde } from "../../util/formato";
import { useRelogio } from "./comum";

const espera = (c: ChamadoDto) =>
  c.assumidoEm
    ? (new Date(c.assumidoEm).getTime() - new Date(c.recebidoEm).getTime()) / 1000
    : null;
const total = (c: ChamadoDto) =>
  c.concluidoEm
    ? (new Date(c.concluidoEm).getTime() - new Date(c.recebidoEm).getTime()) / 1000
    : null;

/** O histórico da sala (últimos 30 dias) em CSV, montado com o que a tela já tem. */
function exportarHistorico(d: SalaDetalheDto) {
  const campo = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const linhas = [
    ["recebido", "pedido", "situacao", "quem_atendeu", "observacao", "espera_seg", "total_seg"],
    ...d.historico.map((c) => [
      c.recebidoEm,
      c.descricao,
      c.status,
      c.assumidoPor?.nome,
      c.observacao,
      espera(c) === null ? "" : Math.round(espera(c)!),
      total(c) === null ? "" : Math.round(total(c)!),
    ]),
  ];
  const blob = new Blob([linhas.map((l) => l.map(campo).join(",")).join("\n")], {
    type: "text/csv",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${d.sala.codigo}-30-dias.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Transferir({ c, aoFechar }: { c: ChamadoDto; aoFechar: () => void }) {
  const areas = useConsulta(endpoints.listarAreas);
  const [area, setArea] = useState("");
  const [motivo, setMotivo] = useState("");
  const acao = useAcao(endpoints.transferir, ["/operacao", "/chamados"]);
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={`Transferir: ${c.descricao}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate(
            { params: { id: c.id }, corpo: { area, motivo: motivo || undefined } },
            { onSuccess: aoFechar },
          );
        }}
      >
        <Campo rotulo="Para qual área">
          <Selecao required value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">Escolha</option>
            {(areas.data ?? [])
              .filter((a) => !c.areas.some((x) => x.id === a.id))
              .map((a) => (
                <option key={a.id} value={a.codigo}>
                  {a.nome}
                </option>
              ))}
          </Selecao>
        </Campo>
        <Campo
          rotulo="Motivo"
          ajuda="Aparece no histórico do chamado e entra na análise de roteamento."
        >
          <Entrada value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} />
        </Campo>
        <ErroAcao erro={acao.error} />
        <Botao type="submit" variante="primario" disabled={acao.isPending}>
          Transferir
        </Botao>
      </form>
    </Gaveta>
  );
}

function ChamadoAberto({
  c,
  agora,
  emServico,
}: {
  c: ChamadoDto;
  agora: number;
  emServico: number;
}) {
  const { pode } = useSessao();
  const [transferindo, setTransferindo] = useState(false);
  const meta = c.metaRespostaSeg ?? 600;
  const esperando = segundosDesde(c.recebidoEm, agora);
  const escala = meta * 1.5;
  const atrasado = c.status === "aguardando" && esperando > meta;
  return (
    <Card>
      <div className="topo">
        <div className="linha">
          <span className="tile">
            <Icone nome={c.prioridade === "alta" ? "alerta" : "avisos"} />
          </span>
          <div>
            <p className="t-titulo">{c.descricao}</p>
            <p className="t-corpo-sm suave">
              {c.areas.map((a) => a.nome).join(", ")} · {emServico} em serviço ·{" "}
              {c.assumidoPor ? `${c.assumidoPor.nome} a caminho` : "ninguém assumiu"}
            </p>
          </div>
        </div>
        <Chip cor={c.prioridade === "alta" ? "vermelho" : atrasado ? "laranja" : undefined}>
          {duracao(c.assumidoEm ? segundosDesde(c.assumidoEm, agora) : esperando)}
          {atrasado ? " · acima da meta" : c.assumidoEm ? " a caminho" : " esperando"}
        </Chip>
      </div>
      {c.status === "aguardando" && (
        <>
          <Tracos
            valor={esperando / escala}
            marca={meta / escala}
            rotulo={`${duracao(esperando)} de espera, meta de ${duracao(meta)}`}
          />
          <div className="topo t-legenda">
            <span>0</span>
            <span>Meta {duracao(meta)}</span>
            <span>{duracao(escala)}</span>
          </div>
        </>
      )}
      <div className="acoes">
        {pode("chamados.atender") && c.status !== "atendido" && (
          <Botao onClick={() => setTransferindo(true)}>Transferir</Botao>
        )}
        {c.escalonamentoEtapa && (
          <span className="t-legenda">
            Escalonado (etapa {c.escalonamentoEtapa}): a liderança já foi avisada
          </span>
        )}
        {c.botoeiraDesvinculadaEm && (
          <span className="t-legenda texto-laranja">
            A botoeira deixou de acompanhar este chamado. Ele continua valendo até alguém concluir.
          </span>
        )}
      </div>
      {transferindo && <Transferir c={c} aoFechar={() => setTransferindo(false)} />}
    </Card>
  );
}

function EditarSala({ d, aoFechar }: { d: SalaDetalheDto; aoFechar: () => void }) {
  const s = d.sala;
  const [f, setF] = useState({
    nome: s.nome,
    andar: s.andar ?? "",
    bloco: s.bloco ?? "",
    capacidade: s.capacidade ? String(s.capacidade) : "",
    ativa: s.ativa,
    motivo: "",
  });
  const acao = useAcao(endpoints.adminAlterarSala, ["/operacao", "/admin/salas"]);
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={`Editar ${s.nome}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate(
            {
              params: { id: s.id },
              corpo: {
                nome: f.nome,
                andar: f.andar || null,
                bloco: f.bloco || null,
                capacidade: f.capacidade ? Number(f.capacidade) : null,
                ativa: f.ativa,
                motivo: f.motivo || undefined,
              },
            },
            { onSuccess: aoFechar },
          );
        }}
      >
        <Campo rotulo="Nome na botoeira" ajuda="Até 8 caracteres, aparece na tela da botoeira.">
          <Entrada
            required
            maxLength={8}
            value={f.nome}
            onChange={(e) => setF({ ...f, nome: e.target.value })}
          />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Andar">
            <Entrada
              value={f.andar}
              maxLength={20}
              onChange={(e) => setF({ ...f, andar: e.target.value })}
            />
          </Campo>
          <Campo rotulo="Bloco">
            <Entrada
              value={f.bloco}
              maxLength={20}
              onChange={(e) => setF({ ...f, bloco: e.target.value })}
            />
          </Campo>
        </div>
        <Campo rotulo="Lugares">
          <Entrada
            type="number"
            min={1}
            value={f.capacidade}
            onChange={(e) => setF({ ...f, capacidade: e.target.value })}
          />
        </Campo>
        <div className="topo">
          <span className="t-corpo-sm">Sala ativa</span>
          <Interruptor
            rotulo="Sala ativa"
            ligado={f.ativa}
            aoMudar={(ativa) => setF({ ...f, ativa })}
          />
        </div>
        <Campo rotulo="Motivo (vai para a auditoria)">
          <Entrada value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} />
        </Campo>
        <ErroAcao erro={acao.error} />
        <Botao type="submit" variante="primario" disabled={acao.isPending}>
          Salvar
        </Botao>
      </form>
    </Gaveta>
  );
}

const EVENTO: Record<string, { rotulo: string; cor: "verde" | "tinta" | "cinza" }> = {
  online: { rotulo: "Online", cor: "verde" },
  offline: { rotulo: "Offline", cor: "tinta" },
  estado: { rotulo: "Mudou de estado", cor: "cinza" },
};

function Botoeira({ d, agora }: { d: SalaDetalheDto; agora: number }) {
  return (
    <section className="painel" aria-label="Botoeira">
      <span className="t-titulo-sm px-1.5 py-0.5">Botoeira</span>
      <Card className="gap-2.5">
        {d.linhaDoTempo.length === 0 && (
          <p className="t-corpo-sm suave">Sem eventos nos últimos 7 dias.</p>
        )}
        {d.linhaDoTempo
          .filter((e) => e.tipo !== "estado")
          .slice(0, 8)
          .map((e, i) => (
            <div key={i} className="linha t-corpo-sm">
              <Ponto cor={EVENTO[e.tipo]!.cor} />
              <span className="flex-1">{EVENTO[e.tipo]!.rotulo}</span>
              <span className="t-legenda">{dataHora(e.criadoEm)}</span>
            </div>
          ))}
        <Divisor />
        <div className="topo t-legenda">
          <span>Situação</span>
          <span className="text-ink">
            {d.botoeira.status === "online" && d.botoeira.onlineDesde
              ? `Online há ${duracao(segundosDesde(d.botoeira.onlineDesde, agora))}`
              : d.botoeira.status === "offline"
                ? "Offline"
                : "Sem sinal ainda"}
          </span>
        </div>
        <div className="topo t-legenda">
          <span>Reconexões na semana</span>
          <span className="n text-ink">{d.semana.reconexoes}</span>
        </div>
        <div className="topo t-legenda">
          <span>Quedas na semana</span>
          <span className="n text-ink">{d.semana.quedas}</span>
        </div>
        <div className="topo t-legenda">
          <span>Reenvios na semana</span>
          <span className="n text-ink">{d.semana.reenvios}</span>
        </div>
      </Card>
    </section>
  );
}

function AchadoDaSala({ salaId }: { salaId: string }) {
  const { pode } = useSessao();
  const achados = useConsulta(endpoints.analiseAchados, {}, { enabled: pode("analise.ver") });
  const a = achados.data?.find((x) => x.sala?.id === salaId);
  if (!a) return null;
  return (
    <section className="card gap-2 border-transparent bg-orange-soft">
      <Chip className="self-start bg-surface">Achado</Chip>
      <p className="t-titulo-sm">{a.texto}</p>
      {a.sugestao && <p className="t-corpo-sm text-orange-ink">{a.sugestao}</p>}
      <Link className="btn self-start" to="/analise/onde">
        Ver na análise
      </Link>
    </section>
  );
}

export function Sala() {
  const { id } = useParams();
  const { pode } = useSessao();
  const agora = useRelogio();
  const [editando, setEditando] = useState(false);
  const consulta = useConsulta(endpoints.operacaoSala, { params: { id: id! } });
  const equipe = useConsulta(endpoints.operacaoEquipe);
  return (
    <Estado consulta={consulta}>
      {(d) => {
        const s = d.sala;
        const emServico = (c: ChamadoDto) =>
          (equipe.data ?? [])
            .filter((e) => c.areas.some((a) => a.id === e.area.id))
            .reduce((n, e) => n + e.emServico.length, 0);
        const maisPedido = Math.max(1, ...d.recorrentes.map((r) => r.total));
        return (
          <>
            <div className="topo">
              <div className="flex flex-col gap-1">
                <Link className="t-corpo-sm suave no-underline" to="/salas">
                  Salas{s.andar ? ` / ${s.andar}` : ""}
                </Link>
                <h1 className="t-pagina">{s.nome}</h1>
                <div className="linha flex-wrap gap-1.5">
                  {(s.andar || s.bloco) && (
                    <Chip>
                      {[s.andar, s.bloco && `Bloco ${s.bloco}`].filter(Boolean).join(" · ")}
                    </Chip>
                  )}
                  {s.capacidade && <Chip>{s.capacidade} lugares</Chip>}
                  <Chip cor={d.botoeira.status === "online" ? "verde" : undefined}>
                    <Ponto cor={d.botoeira.status === "online" ? "verde" : "tinta"} />
                    {d.botoeira.status === "online" ? "Botoeira online" : "Botoeira offline"}
                  </Chip>
                  <Chip className="mono">{s.codigo}</Chip>
                  {!s.ativa && <Chip cor="laranja">Desativada</Chip>}
                  {!s.cadastrada && <Chip cor="roxo">Não cadastrada</Chip>}
                </div>
              </div>
              <div className="acoes">
                {pode("salas.gerir") && (
                  <Botao onClick={() => setEditando(true)}>Editar sala</Botao>
                )}
                {pode("chamados.exportar") && (
                  <Botao onClick={() => exportarHistorico(d)}>Exportar histórico</Botao>
                )}
              </div>
            </div>
            {!s.cadastrada && pode("salas.gerir") && (
              <Banner
                cor="azul"
                titulo="Sala criada pela botoeira"
                texto="Ela apareceu quando a botoeira mandou o primeiro chamado. Cadastre andar, bloco e lugares para ela entrar nos filtros e na análise."
              />
            )}
            <div className="grid items-start gap-5 xl:grid-cols-12">
              <div className="flex flex-col gap-5 xl:col-span-8">
                <Painel aria-label="Chamados abertos">
                  <div className="topo px-1.5 py-0.5">
                    <span className="t-titulo-sm">
                      {d.abertos.length > 1
                        ? `${d.abertos.length} chamados abertos`
                        : "Chamado aberto"}
                    </span>
                    {d.abertos[0] && (
                      <span className="t-legenda">
                        Recebido às {dataHora(d.abertos[0].recebidoEm)}
                      </span>
                    )}
                  </div>
                  {d.abertos.length === 0 && <Vazio titulo="Nenhum chamado aberto" />}
                  {d.abertos.map((c) => (
                    <ChamadoAberto key={c.id} c={c} agora={agora} emServico={emServico(c)} />
                  ))}
                </Painel>
                <Painel aria-label="Histórico da sala">
                  <div className="topo px-1.5 py-0.5">
                    <span className="t-titulo-sm">Histórico da sala</span>
                    <span className="t-legenda">
                      Últimos 30 dias · {d.historico.length} chamados
                    </span>
                  </div>
                  <Tabela
                    linhas={d.historico}
                    chave={(c) => c.id}
                    vazio={<Vazio titulo="Nenhum chamado nos últimos 30 dias" />}
                    colunas={[
                      {
                        titulo: "Quando",
                        largura: "110px",
                        celula: (c) => <span className="suave">{dataHora(c.recebidoEm)}</span>,
                      },
                      {
                        titulo: "Pedido",
                        largura: "1.4fr",
                        celula: (c) => (
                          <span className="linha gap-2">
                            <Ponto
                              cor={
                                c.status === "cancelado"
                                  ? "vermelho"
                                  : c.status === "atendido"
                                    ? "verde"
                                    : "azul"
                              }
                            />
                            {c.descricao}
                          </span>
                        ),
                      },
                      { titulo: "Quem atendeu", celula: (c) => c.assumidoPor?.nome ?? "—" },
                      {
                        titulo: "Observação",
                        celula: (c) => (
                          <span className="suave">
                            {c.status === "cancelado"
                              ? "Cancelado pela sala"
                              : c.observacao
                                ? `"${c.observacao}"`
                                : "—"}
                          </span>
                        ),
                      },
                      {
                        titulo: "Espera",
                        largura: "90px",
                        celula: (c) => <span className="n">{duracao(espera(c))}</span>,
                      },
                      {
                        titulo: "Total",
                        largura: "90px",
                        celula: (c) => <span className="n">{duracao(total(c))}</span>,
                      },
                    ]}
                  />
                </Painel>
              </div>
              <div className="flex flex-col gap-5 xl:col-span-4">
                <AchadoDaSala salaId={s.id} />
                {d.recorrentes.length > 0 && (
                  <section className="painel" aria-label="O que a sala mais pede">
                    <span className="t-titulo-sm px-1.5 py-0.5">O que a sala mais pede</span>
                    <Card className="gap-3.5">
                      {d.recorrentes.map((r) => (
                        <div key={r.pedido} className="flex flex-col gap-1.5">
                          <div className="topo t-corpo-sm">
                            <span>{r.pedido}</span>
                            <span className="n">{r.total}</span>
                          </div>
                          <Tracos valor={r.total / maisPedido} total={24} cor="on" altura={12} />
                        </div>
                      ))}
                    </Card>
                  </section>
                )}
                <Botoeira d={d} agora={agora} />
              </div>
            </div>
            {editando && <EditarSala d={d} aoFechar={() => setEditando(false)} />}
          </>
        );
      }}
    </Estado>
  );
}
