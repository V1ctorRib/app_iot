// Rotas (ad-rotas): a matriz pedido × área, com as mudanças guardadas até salvar; o simulador (que
// usa as mesmas funções da produção, então simula o que está salvo); as botoeiras sem sala
// cadastrada; e as exceções por sala. Aceita ?pedido=&area= vindo da análise ("Criar rota").
import {
  Banner,
  Botao,
  Card,
  Campo,
  Chip,
  Contador,
  Entrada,
  Gaveta,
  Ponto,
  Selecao,
  Vazio,
} from "@botoeira/design-system";
import {
  endpoints,
  type AreaResumo,
  type MatrizRotasDto,
  type Prioridade,
  type SalaDto,
} from "@botoeira/contrato";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { cliente, invalidarPrefixos, useAcao, useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { ErroAcao, Estado, Topo } from "../../ui";
import { contagem, duracao, ha } from "../../util/formato";

type Mudanca =
  | { tipo: "criar"; padrao: string; areaId: string }
  | { tipo: "excluir"; padrao: string; areaId: string; rotaId: string };

const INVALIDA = ["/admin/rotas", "/admin/salas", "/analise", "/admin/auditoria"];
const chave = (padrao: string, areaId: string) => `${padrao}|${areaId}`;

// ---- Matriz ----

function Matriz({
  m,
  mudancas,
  alternar,
  extras,
}: {
  m: MatrizRotasDto;
  mudancas: Map<string, Mudanca>;
  alternar: (padrao: string, areaId: string, rotaId?: string) => void;
  extras: string[];
}) {
  const padroes = [
    ...m.linhas.map((l) => l.padrao),
    ...extras.filter((e) => !m.linhas.some((l) => l.padrao === e)),
  ];
  const grade = { gridTemplateColumns: `1.6fr repeat(${m.areas.length}, minmax(0, 0.8fr)) 0.7fr` };
  return (
    <section className="painel rolagem xl:col-span-8" aria-label="Pedido e área">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Pedido × área</span>
        <span className="t-legenda">
          Clique para ligar ou desligar. Prefixo com * vale para todos os pedidos que começam assim.
        </span>
      </div>
      <div className="tabela" role="table" style={{ minWidth: 200 + m.areas.length * 90 }}>
        <div className="cab tabela-linha text-center" role="row" style={grade}>
          <span role="columnheader" className="text-left">
            Pedido
          </span>
          {m.areas.map((a) => (
            <span key={a.id} role="columnheader">
              {a.nome}
            </span>
          ))}
          <span role="columnheader">Exceções</span>
        </div>
        {padroes.map((padrao) => {
          const linha = m.linhas.find((l) => l.padrao === padrao);
          const ligadas = m.areas.filter((a) => {
            const salva = linha?.celulas.some((c) => c.areaId === a.id);
            const mud = mudancas.get(chave(padrao, a.id));
            return mud ? mud.tipo === "criar" : salva;
          });
          return (
            <div
              key={padrao}
              role="row"
              className={`pilula tabela-linha${ligadas.length === 0 ? " bg-orange-soft" : ""}`}
              style={grade}
            >
              <span role="cell" className="t-corpo-sm mono font-medium">
                {padrao}
              </span>
              {m.areas.map((a) => {
                const celula = linha?.celulas.find((c) => c.areaId === a.id);
                const mud = mudancas.get(chave(padrao, a.id));
                const ligada = mud ? mud.tipo === "criar" : !!celula;
                return (
                  <span key={a.id} role="cell" className="flex justify-center">
                    <button
                      type="button"
                      aria-pressed={ligada}
                      aria-label={`${padrao} para ${a.nome}`}
                      title={mud ? "Mudança ainda não salva" : undefined}
                      onClick={() => alternar(padrao, a.id, celula?.rotaId)}
                      className={[
                        "t-legenda flex h-7.5 w-full max-w-24 items-center justify-center rounded-lg border",
                        ligada
                          ? "border-ink bg-ink text-surface"
                          : "border-dashed border-line-strong text-ink-muted",
                        mud ? "outline-2 outline-offset-2 outline-blue" : "",
                      ].join(" ")}
                    >
                      {ligada ? (celula?.prioridadeMinima === "alta" ? "só alta" : "✓") : ""}
                    </button>
                  </span>
                );
              })}
              <span role="cell" className="t-corpo-sm text-center suave">
                {linha?.excecoes ? contagem(linha.excecoes, "sala", "salas") : "—"}
              </span>
            </div>
          );
        })}
      </div>
      <p className="t-legenda px-1.5">
        Pedido sem nenhuma área (em laranja) vai para a Triagem. Contorno azul: mudança ainda não
        salva.
      </p>
    </section>
  );
}

function NovoPedido({
  areas,
  inicial,
  aoAdicionar,
}: {
  areas: AreaResumo[];
  inicial: { pedido: string; areaId: string };
  aoAdicionar: (padrao: string, areaId: string) => void;
}) {
  const [f, setF] = useState(inicial);
  const valido = /^[a-z0-9_]+\*?$/.test(f.pedido.trim().toLowerCase()) && !!f.areaId;
  return (
    <form
      className="card gap-3"
      aria-label="Novo pedido"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valido) return;
        aoAdicionar(f.pedido.trim().toLowerCase(), f.areaId);
        setF({ pedido: "", areaId: "" });
      }}
    >
      <span className="t-titulo-sm">Rota para um pedido novo</span>
      <Campo
        rotulo="Pedido"
        ajuda="O código que a botoeira manda (ex.: cafe) ou um prefixo (ex.: manut_*)."
      >
        <Entrada
          className="mono"
          value={f.pedido}
          onChange={(e) => setF({ ...f, pedido: e.target.value })}
        />
      </Campo>
      <Campo rotulo="Área">
        <Selecao value={f.areaId} onChange={(e) => setF({ ...f, areaId: e.target.value })}>
          <option value="">Escolha</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </Selecao>
      </Campo>
      <Botao type="submit" disabled={!valido} className="self-start">
        Adicionar à matriz
      </Botao>
    </form>
  );
}

// ---- Simulador ----

const agoraLocal = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

function Simulador({
  salas,
  pedidos,
  areas,
}: {
  salas: SalaDto[];
  pedidos: string[];
  areas: AreaResumo[];
}) {
  const nomes = (ids: string[]) =>
    ids.map((id) => areas.find((a) => a.id === id)?.nome ?? id).join(", ");
  const [f, setF] = useState({
    sala: "",
    pedido: "",
    prioridade: "normal" as Prioridade,
    em: agoraLocal(),
  });
  const acao = useAcao(endpoints.simularRota);
  const r = acao.data;
  return (
    <section className="painel" aria-label="Simular um pedido" data-tutorial="rotas-simulador">
      <span className="t-titulo-sm px-1.5 py-0.5">Simular um pedido</span>
      <form
        className="card gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate({
            corpo: {
              sala: f.sala,
              pedido: f.pedido,
              prioridade: f.prioridade,
              em: new Date(f.em),
            },
          });
        }}
      >
        <Campo rotulo="Sala">
          <Selecao required value={f.sala} onChange={(e) => setF({ ...f, sala: e.target.value })}>
            <option value="">Escolha</option>
            {salas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome} {s.andar ? `· ${s.andar}` : ""}
              </option>
            ))}
          </Selecao>
        </Campo>
        <div className="grid grid-cols-[2fr_1fr] gap-3">
          <Campo rotulo="Pedido">
            <Entrada
              required
              list="pedidos-conhecidos"
              className="mono"
              value={f.pedido}
              onChange={(e) => setF({ ...f, pedido: e.target.value })}
            />
          </Campo>
          <Campo rotulo="Prioridade">
            <Selecao
              value={f.prioridade}
              onChange={(e) => setF({ ...f, prioridade: e.target.value as Prioridade })}
            >
              <option value="normal">Normal</option>
              <option value="alta">Alta</option>
            </Selecao>
          </Campo>
        </div>
        <datalist id="pedidos-conhecidos">
          {pedidos.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <Campo rotulo="Quando">
          <Entrada
            type="datetime-local"
            value={f.em}
            onChange={(e) => setF({ ...f, em: e.target.value })}
          />
        </Campo>
        <Botao type="submit" disabled={acao.isPending}>
          Simular
        </Botao>
        <ErroAcao erro={acao.error} />
        {r && (
          <div className="caixa" aria-live="polite">
            <div className="flex flex-col gap-2">
              <span className="t-legenda">
                {r.origem === "triagem"
                  ? "Nenhuma rota pega esse pedido"
                  : `Pela rota ${r.regra}${r.origem === "sala" ? " (exceção da sala)" : ""}`}
              </span>
              <span className="t-corpo-sm linha flex-wrap gap-2">
                {r.areas.map((a) => (
                  <Chip key={a.id} cor="roxo">
                    {a.nome}
                  </Chip>
                ))}
                meta de resposta {duracao(r.metaRespostaSeg)}
              </span>
              <span className="t-corpo-sm">
                {r.destinatarios.pessoas.length
                  ? `Avisa no celular: ${r.destinatarios.pessoas.map((p) => p.nome).join(", ")}.`
                  : "Ninguém em serviço recebe no celular."}
              </span>
              {r.destinatarios.foraDoExpediente.length > 0 && (
                <span className="t-legenda text-orange-ink">
                  Fora do expediente: {nomes(r.destinatarios.foraDoExpediente)}.
                </span>
              )}
              {r.destinatarios.ninguemEmServico.length > 0 && (
                <span className="t-legenda text-orange-ink">
                  Ninguém em serviço em {nomes(r.destinatarios.ninguemEmServico)}: o aviso vai pela
                  regra de reserva.
                </span>
              )}
              {r.esperaMedianaNessaHoraSeg !== null && (
                <span
                  className={`t-legenda${r.esperaMedianaNessaHoraSeg > r.metaRespostaSeg ? " text-orange-ink" : ""}`}
                >
                  Nesse horário, a espera mediana dessas áreas é{" "}
                  {duracao(r.esperaMedianaNessaHoraSeg)}.
                </span>
              )}
              {r.escalonamento.length > 0 && (
                <span className="t-legenda">
                  Se ninguém assumir:{" "}
                  {r.escalonamento
                    .map((e) => `em ${duracao(e.prazoSeg)} avisa ${e.avisar}`)
                    .join("; ")}
                  .
                </span>
              )}
            </div>
          </div>
        )}
        <p className="t-legenda">
          Simula as rotas salvas, com os turnos e o expediente do horário.
        </p>
      </form>
    </section>
  );
}

// ---- Salas ----

function CadastrarSala({ sala, aoFechar }: { sala: SalaDto | null; aoFechar: () => void }) {
  const [f, setF] = useState({
    codigo: sala?.codigo ?? "",
    nome: sala?.nome.slice(0, 8) ?? "",
    andar: "",
    bloco: "",
    capacidade: "",
  });
  const acao = useAcao(endpoints.adminCriarSala, [...INVALIDA, "/operacao", "/avisos"]);
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={sala ? `Cadastrar ${sala.codigo}` : "Nova sala"}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate(
            {
              corpo: {
                codigo: f.codigo,
                nome: f.nome,
                andar: f.andar || null,
                bloco: f.bloco || null,
                capacidade: f.capacidade ? Number(f.capacidade) : null,
              },
            },
            { onSuccess: aoFechar },
          );
        }}
      >
        <Campo rotulo="Código" ajuda="Igual ao SALA_ID gravado na botoeira (ex.: sala-03).">
          <Entrada
            required
            className="mono"
            readOnly={!!sala}
            value={f.codigo}
            onChange={(e) => setF({ ...f, codigo: e.target.value })}
          />
        </Campo>
        <Campo rotulo="Nome na botoeira" ajuda="Até 8 caracteres.">
          <Entrada
            required
            maxLength={8}
            value={f.nome}
            onChange={(e) => setF({ ...f, nome: e.target.value })}
          />
        </Campo>
        <div className="grid grid-cols-3 gap-3">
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
          <Campo rotulo="Lugares">
            <Entrada
              type="number"
              min={1}
              value={f.capacidade}
              onChange={(e) => setF({ ...f, capacidade: e.target.value })}
            />
          </Campo>
        </div>
        <ErroAcao erro={acao.error} />
        <Botao type="submit" variante="primario" disabled={acao.isPending}>
          Cadastrar
        </Botao>
      </form>
    </Gaveta>
  );
}

function BotoeirasNovas({ salas }: { salas: SalaDto[] }) {
  const { pode } = useSessao();
  const [cadastrando, setCadastrando] = useState<SalaDto | "nova" | null>(null);
  const botoeiras = useConsulta(endpoints.listarBotoeiras);
  const novas = salas.filter((s) => !s.cadastrada && s.ativa);
  if (!pode("salas.gerir")) return null;
  return (
    <section className="painel" aria-label="Botoeiras novas">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm linha gap-2">
          Botoeiras novas {novas.length > 0 && <Contador tinta>{novas.length}</Contador>}
        </span>
        <Botao variante="suave" className="h-7" onClick={() => setCadastrando("nova")}>
          Nova sala
        </Botao>
      </div>
      <Card className="gap-2.5">
        {novas.map((s) => {
          const b = botoeiras.data?.find((x) => x.sala.id === s.id);
          return (
            <div key={s.id} className="linha t-corpo-sm">
              <Ponto cor={b?.status === "online" ? "verde" : "cinza"} />
              <span className="mono flex-1">{s.codigo}</span>
              <span className="t-legenda">
                {b?.ultimoSinalEm ? `sinal ${ha(b.ultimoSinalEm)}` : ""}
              </span>
              <Botao className="h-7" onClick={() => setCadastrando(s)}>
                Cadastrar
              </Botao>
            </div>
          );
        })}
        <p className="t-legenda">
          {novas.length
            ? "Uma botoeira sem sala cadastrada manda os pedidos para a Triagem."
            : "Todas as botoeiras que já falaram com o servidor têm sala cadastrada."}
        </p>
      </Card>
      {cadastrando && (
        <CadastrarSala
          sala={cadastrando === "nova" ? null : cadastrando}
          aoFechar={() => setCadastrando(null)}
        />
      )}
    </section>
  );
}

function Excecoes({ salas, areas }: { salas: SalaDto[]; areas: AreaResumo[] }) {
  const [salaId, setSalaId] = useState("");
  const [nova, setNova] = useState({ padrao: "", areaId: "" });
  const rotas = useConsulta(
    endpoints.adminListarRotasDaSala,
    { params: { id: salaId } },
    { enabled: !!salaId },
  );
  const criar = useAcao(endpoints.adminCriarRotaDaSala, INVALIDA);
  const excluir = useAcao(endpoints.adminExcluirRotaDaSala, INVALIDA);
  return (
    <section className="painel" aria-label="Exceções por sala">
      <span className="t-titulo-sm px-1.5 py-0.5">Exceções por sala</span>
      <Card className="gap-3">
        <Campo rotulo="Sala">
          <Selecao value={salaId} onChange={(e) => setSalaId(e.target.value)}>
            <option value="">Escolha uma sala</option>
            {salas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome} ({s.codigo})
              </option>
            ))}
          </Selecao>
        </Campo>
        {salaId && (
          <Estado consulta={rotas}>
            {(lista) => (
              <>
                {lista.length === 0 && (
                  <span className="t-corpo-sm suave">Esta sala segue a matriz geral.</span>
                )}
                {lista.map((r) => (
                  <div key={r.id} className="linha t-corpo-sm">
                    <span className="mono flex-1">{r.padrao}</span>
                    <Chip cor="roxo">{r.area.nome}</Chip>
                    <Botao
                      variante="suave"
                      className="h-7"
                      aria-label={`Tirar a exceção ${r.padrao} para ${r.area.nome}`}
                      disabled={excluir.isPending}
                      onClick={() => excluir.mutate({ params: { id: salaId, rotaId: r.id } })}
                    >
                      Tirar
                    </Botao>
                  </div>
                ))}
                <form
                  className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    criar.mutate(
                      { params: { id: salaId }, corpo: { ...nova } },
                      { onSuccess: () => setNova({ padrao: "", areaId: "" }) },
                    );
                  }}
                >
                  <Campo rotulo="Pedido">
                    <Entrada
                      required
                      className="mono"
                      value={nova.padrao}
                      onChange={(e) => setNova({ ...nova, padrao: e.target.value })}
                    />
                  </Campo>
                  <Campo rotulo="Vai para">
                    <Selecao
                      required
                      value={nova.areaId}
                      onChange={(e) => setNova({ ...nova, areaId: e.target.value })}
                    >
                      <option value="">Área</option>
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nome}
                        </option>
                      ))}
                    </Selecao>
                  </Campo>
                  <Botao type="submit" disabled={criar.isPending}>
                    Nova exceção
                  </Botao>
                </form>
                <ErroAcao erro={criar.error ?? excluir.error} />
              </>
            )}
          </Estado>
        )}
        <p className="t-legenda">
          Na sala com exceção, as rotas dela valem no lugar da matriz para aquele pedido.
        </p>
      </Card>
    </section>
  );
}

// ---- Tela ----

function SemRota({
  aoMandar,
  comRota,
}: {
  aoMandar: (padrao: string, areaId: string) => void;
  comRota: string[];
}) {
  const achados = useConsulta(endpoints.analiseAchados, {});
  // a rota criada aqui fecha o achado na próxima rodada; até lá, some da tela
  const lista = (achados.data ?? []).filter(
    (a) =>
      a.tipo === "rota_faltando" &&
      !comRota.includes(String((a.dados as { pedido?: string }).pedido)),
  );
  return (
    <>
      {lista.map((a) => {
        const d = a.dados as { pedido?: string; destinoId?: string; destino?: string };
        return (
          <div
            key={a.id}
            className="card flex-row flex-wrap items-center border-transparent bg-orange-soft"
          >
            <Chip className="bg-surface">Sem rota</Chip>
            <p className="t-corpo-sm min-w-80 flex-1 text-orange-ink">{a.texto}</p>
            {d.pedido && d.destinoId && (
              <Botao onClick={() => aoMandar(d.pedido!, d.destinoId!)}>
                Mandar para {d.destino ?? "a área"}
              </Botao>
            )}
          </div>
        );
      })}
    </>
  );
}

export function Rotas() {
  const { pode } = useSessao();
  const qc = useQueryClient();
  const [busca] = useSearchParams();
  const matriz = useConsulta(endpoints.adminMatrizRotas, undefined, {
    enabled: pode("rotas.gerir"),
  });
  const salas = useConsulta(endpoints.adminListarSalas, undefined, {
    enabled: pode("salas.gerir") || pode("rotas.gerir"),
  });
  const [mudancas, setMudancas] = useState(new Map<string, Mudanca>());
  const [extras, setExtras] = useState<string[]>([]);
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState<{ feitas: number; erro?: unknown } | null>(null);

  function alternar(padrao: string, areaId: string, rotaId?: string) {
    setMudancas((atual) => {
      const m = new Map(atual);
      const k = chave(padrao, areaId);
      if (m.has(k)) m.delete(k);
      else if (rotaId) m.set(k, { tipo: "excluir", padrao, areaId, rotaId });
      else m.set(k, { tipo: "criar", padrao, areaId });
      return m;
    });
  }
  function ligar(padrao: string, areaId: string) {
    setExtras((e) => (e.includes(padrao) ? e : [...e, padrao]));
    const ja = matriz.data?.linhas
      .find((l) => l.padrao === padrao)
      ?.celulas.some((c) => c.areaId === areaId);
    if (!ja && !mudancas.has(chave(padrao, areaId))) alternar(padrao, areaId);
  }
  async function salvar() {
    let feitas = 0;
    setSalvando({ feitas });
    try {
      for (const m of mudancas.values()) {
        if (m.tipo === "criar")
          await cliente.chamar(endpoints.adminCriarRota, {
            corpo: { padrao: m.padrao, areaId: m.areaId, motivo: motivo || undefined },
          });
        else await cliente.chamar(endpoints.adminExcluirRota, { params: { id: m.rotaId } });
        setMudancas((atual) => {
          const n = new Map(atual);
          n.delete(chave(m.padrao, m.areaId));
          return n;
        });
        feitas++;
      }
      setSalvando(null);
      setExtras([]);
      setMotivo("");
    } catch (erro) {
      setSalvando({ feitas, erro });
    } finally {
      await invalidarPrefixos(qc, INVALIDA);
    }
  }

  const areaDaBusca = matriz.data?.areas.find((a) => a.codigo === busca.get("area"))?.id ?? "";
  const n = mudancas.size;
  return (
    <>
      <Topo
        titulo="Rotas"
        subtitulo="Qual área recebe cada pedido da botoeira. Vale para todas as salas, a menos que a sala tenha uma exceção."
        acoes={
          <>
            {pode("auditoria.ver") && (
              <Link className="btn" to="/auditoria?recurso=rota">
                Ver mudanças anteriores
              </Link>
            )}
            {n > 0 && (
              <>
                <Entrada
                  aria-label="Motivo da mudança"
                  placeholder="Motivo (vai para a auditoria)"
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                />
                <Botao
                  variante="suave"
                  disabled={!!salvando}
                  onClick={() => setMudancas(new Map())}
                >
                  Descartar
                </Botao>
                <Botao variante="primario" disabled={!!salvando} onClick={() => void salvar()}>
                  {salvando
                    ? `Salvando ${salvando.feitas} de ${n}…`
                    : `Salvar ${contagem(n, "mudança", "mudanças")}`}
                </Botao>
              </>
            )}
          </>
        }
      />
      <ErroAcao erro={salvando?.erro} />
      {pode("rotas.gerir") && (
        <SemRota
          aoMandar={ligar}
          comRota={(matriz.data?.linhas ?? []).filter((l) => l.celulas.length).map((l) => l.padrao)}
        />
      )}
      <div className="grid items-start gap-5 xl:grid-cols-12">
        {pode("rotas.gerir") ? (
          <Estado consulta={matriz}>
            {(m) => <Matriz m={m} mudancas={mudancas} alternar={alternar} extras={extras} />}
          </Estado>
        ) : (
          <div className="xl:col-span-8">
            <Vazio titulo="As rotas são do administrador" texto="Aqui você cadastra as salas." />
          </div>
        )}
        <div className="flex flex-col gap-5 xl:col-span-4">
          {pode("rotas.gerir") && matriz.data && (
            <NovoPedido
              key={`${busca.get("pedido")}|${areaDaBusca}`}
              areas={matriz.data.areas}
              inicial={{ pedido: busca.get("pedido") ?? "", areaId: areaDaBusca }}
              aoAdicionar={ligar}
            />
          )}
          {pode("rotas.gerir") && salas.data && (
            <Simulador
              salas={salas.data.filter((s) => s.ativa)}
              areas={matriz.data?.areas ?? []}
              pedidos={(matriz.data?.linhas ?? [])
                .map((l) => l.padrao)
                .filter((p) => !p.endsWith("*"))}
            />
          )}
          {salas.data && <BotoeirasNovas salas={salas.data} />}
          {pode("rotas.gerir") && salas.data && matriz.data && (
            <Excecoes salas={salas.data.filter((s) => s.ativa)} areas={matriz.data.areas} />
          )}
        </div>
      </div>
      {n > 0 && (
        <Banner
          cor="azul"
          titulo={`${contagem(n, "mudança ainda não salva", "mudanças ainda não salvas")}`}
          texto="O simulador mostra o que está salvo. Salve para valer nos próximos chamados."
        />
      )}
    </>
  );
}
