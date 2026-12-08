// Configurações (ad-config): metas e escalonamento por área, expediente, notificação, emergência,
// avisos, cadastro, turnos, retenção, os limites dos achados e o cadastro de áreas. As mudanças
// ficam num rascunho até salvar, e cada uma vai para a auditoria. O líder vê, mas não muda.
import {
  Abas,
  Botao,
  Campo,
  Card,
  Chip,
  Divisor,
  Entrada,
  Gaveta,
  Interruptor,
  Painel,
  Selecao,
  Tabela,
} from "@botoeira/design-system";
import {
  DIAS_SEMANA,
  endpoints,
  PADROES_DE_CONFIGURACAO,
  TIPOS_AVISO,
  type AreaDto,
  type ChaveConfiguracao,
  type Configuracoes as Config,
  type ConfiguracoesDto,
  type DiaSemana,
  type EntradaConfiguracaoDto,
  type EtapaEscalonamento,
  type TipoAviso,
} from "@botoeira/contrato";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useState } from "react";
import { cliente, invalidarPrefixos, useAcao, useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { ErroAcao, Estado, Topo } from "../../ui";
import { contagem, dataHora, ha } from "../../util/formato";

/** Rascunho: chave|areaId → valor novo, ou REMOVER (voltar ao geral). */
const REMOVER = Symbol("remover");
type Rascunho = Map<string, unknown>;
const k = (chave: ChaveConfiguracao, areaId: string | null) => `${chave}|${areaId ?? ""}`;

interface Ctx {
  dados: ConfiguracoesDto;
  areas: { id: string; nome: string }[];
  rascunho: Rascunho;
  pode: boolean;
  mudar: (chave: ChaveConfiguracao, areaId: string | null, valor: unknown) => void;
}
const Contexto = createContext<Ctx | null>(null);
const useCfg = () => useContext(Contexto)!;

function entrada(
  d: ConfiguracoesDto,
  chave: ChaveConfiguracao,
  areaId: string | null,
): EntradaConfiguracaoDto | undefined {
  if (!areaId) return d.globais.find((e) => e.chave === chave);
  return d.areas.find((a) => a.areaId === areaId)?.entradas.find((e) => e.chave === chave);
}

/** O valor que vale agora para a chave (com o rascunho por cima). */
function useValor<C extends ChaveConfiguracao>(chave: C, areaId: string | null = null): Config[C] {
  const { dados, rascunho } = useCfg();
  const r = rascunho.get(k(chave, areaId));
  if (r === REMOVER)
    return (entrada(dados, chave, null)?.valor ?? PADROES_DE_CONFIGURACAO[chave]) as Config[C];
  if (r !== undefined) return r as Config[C];
  return (entrada(dados, chave, areaId)?.valor ?? PADROES_DE_CONFIGURACAO[chave]) as Config[C];
}

function Numero({
  rotulo,
  valor,
  aoMudar,
  min,
  max,
  sufixo,
  vazio,
  passo = 1,
}: {
  rotulo: string;
  valor: number | null;
  aoMudar: (v: number | null) => void;
  min?: number;
  max?: number;
  sufixo?: string;
  /** Texto do campo vazio, quando o valor pode ser nulo. */
  vazio?: string;
  passo?: number;
}) {
  const { pode } = useCfg();
  // o texto em edição fica aqui: apagar para digitar outro número não vira o mínimo no meio
  const [texto, setTexto] = useState<string | null>(null);
  const valido = (n: number) =>
    Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max);
  return (
    <span className="linha gap-1.5">
      <Entrada
        type="number"
        aria-label={rotulo}
        className="n h-8 w-20"
        disabled={!pode}
        min={min}
        max={max}
        step={passo}
        placeholder={vazio}
        value={texto ?? valor ?? ""}
        onChange={(e) => {
          const t = e.target.value;
          setTexto(t);
          if (t === "") {
            if (vazio) aoMudar(null);
            return;
          }
          const n = Number(t);
          if (valido(n)) aoMudar(n);
        }}
        onBlur={() => setTexto(null)}
      />
      {sufixo && <span className="t-legenda">{sufixo}</span>}
    </span>
  );
}

function Chave({
  rotulo,
  texto,
  ligado,
  aoMudar,
}: {
  rotulo: string;
  texto?: string;
  ligado: boolean;
  aoMudar: (v: boolean) => void;
}) {
  const { pode } = useCfg();
  return (
    <div className="linha t-corpo-sm items-start">
      <span className="flex flex-1 flex-col gap-0.5">
        <span>{rotulo}</span>
        {texto && <span className="t-legenda">{texto}</span>}
      </span>
      <Interruptor rotulo={rotulo} ligado={ligado} aoMudar={aoMudar} desabilitado={!pode} />
    </div>
  );
}

function Origem({ chave, areaId }: { chave: ChaveConfiguracao; areaId: string | null }) {
  const { dados, rascunho, pode, mudar } = useCfg();
  const e = entrada(dados, chave, areaId);
  const r = rascunho.get(k(chave, areaId));
  if (r !== undefined)
    return (
      <span className="t-legenda text-blue-ink">
        {r === REMOVER ? "volta ao geral" : "não salvo"}
      </span>
    );
  if (!e) return null;
  if (areaId && e.origem === "area")
    return (
      <span className="linha gap-1.5">
        <Chip cor="azul">Próprio da área</Chip>
        {pode && (
          <button
            type="button"
            className="t-legenda underline"
            onClick={() => mudar(chave, areaId, REMOVER)}
          >
            usar o geral
          </button>
        )}
      </span>
    );
  return (
    <span className="t-legenda" title={e.atualizadoEm ? dataHora(e.atualizadoEm) : undefined}>
      {e.origem === "padrao"
        ? "Padrão do sistema"
        : areaId
          ? "Segue o geral"
          : `Mudado ${ha(e.atualizadoEm)}${e.atualizadoPor ? ` por ${e.atualizadoPor.nome}` : ""}`}
    </span>
  );
}

// ---- Metas e escalonamento ----

const QUEM: Record<"lideres" | "gestao", string> = { lideres: "líderes da área", gestao: "Gestão" };

function descreverEtapa(e: EtapaEscalonamento, metaMin: number) {
  const min = e.aposMin ?? Math.round((e.multiploMeta ?? 1) * metaMin);
  return `Após ${min} min${e.multiploMeta ? ` (${e.multiploMeta}× a meta)` : ""}: ${QUEM[e.avisar]}`;
}

function EditarEscalonamento({
  areaId,
  nome,
  aoFechar,
}: {
  areaId: string | null;
  nome: string;
  aoFechar: () => void;
}) {
  const { mudar } = useCfg();
  const atual = useValor("escalonamento", areaId);
  const [etapas, setEtapas] = useState<EtapaEscalonamento[]>(atual.etapas);
  const trocar = (i: number, e: EtapaEscalonamento) =>
    setEtapas((l) => l.map((x, j) => (j === i ? e : x)));
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={`Escalonamento: ${nome}`}>
      <p className="t-corpo-sm suave">
        Se ninguém assumir o chamado até o prazo, avisa quem está na etapa. O escalonamento nunca
        muda o chamado: só avisa.
      </p>
      {etapas.map((e, i) => (
        <Card key={i} className="gap-2.5">
          <div className="topo">
            <span className="t-titulo-sm">Etapa {i + 1}</span>
            <Botao
              variante="suave"
              className="h-7"
              onClick={() => setEtapas((l) => l.filter((_, j) => j !== i))}
            >
              Tirar
            </Botao>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Campo rotulo="Prazo">
              <Selecao
                value={e.multiploMeta !== undefined ? "meta" : "min"}
                onChange={(ev) =>
                  trocar(
                    i,
                    ev.target.value === "meta"
                      ? { multiploMeta: 1, avisar: e.avisar }
                      : { aposMin: 10, avisar: e.avisar },
                  )
                }
              >
                <option value="meta">Vezes a meta</option>
                <option value="min">Minutos fixos</option>
              </Selecao>
            </Campo>
            <Campo rotulo={e.multiploMeta !== undefined ? "Quantas vezes" : "Minutos"}>
              <Entrada
                type="number"
                min={1}
                step={e.multiploMeta !== undefined ? 0.5 : 1}
                value={e.multiploMeta ?? e.aposMin ?? ""}
                onChange={(ev) => {
                  const n = Number(ev.target.value) || 1;
                  trocar(
                    i,
                    e.multiploMeta !== undefined
                      ? { multiploMeta: n, avisar: e.avisar }
                      : { aposMin: Math.round(n), avisar: e.avisar },
                  );
                }}
              />
            </Campo>
          </div>
          <Campo rotulo="Avisar">
            <Selecao
              value={e.avisar}
              onChange={(ev) =>
                trocar(i, { ...e, avisar: ev.target.value as "lideres" | "gestao" })
              }
            >
              <option value="lideres">Líderes da área</option>
              <option value="gestao">Gestão</option>
            </Selecao>
          </Campo>
        </Card>
      ))}
      {etapas.length < 5 && (
        <Botao
          variante="suave"
          className="self-start"
          onClick={() => setEtapas((l) => [...l, { multiploMeta: l.length + 1, avisar: "gestao" }])}
        >
          Nova etapa
        </Botao>
      )}
      <Botao
        variante="primario"
        onClick={() => {
          mudar("escalonamento", areaId, { etapas });
          aoFechar();
        }}
      >
        Guardar no rascunho
      </Botao>
    </Gaveta>
  );
}

function LinhaMeta({ areaId, nome }: { areaId: string | null; nome: string }) {
  const { mudar, pode } = useCfg();
  const metas = useValor("metas", areaId);
  const esc = useValor("escalonamento", areaId);
  const [editando, setEditando] = useState(false);
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="t-corpo-sm font-medium">{nome}</span>
        <Origem chave="metas" areaId={areaId} />
      </div>
      <Numero
        rotulo={`Meta de resposta: ${nome}`}
        valor={metas.respostaMin}
        min={1}
        max={240}
        sufixo="min"
        aoMudar={(v) => mudar("metas", areaId, { ...metas, respostaMin: v ?? 1 })}
      />
      <Numero
        rotulo={`Meta de atendimento: ${nome}`}
        valor={metas.atendimentoMin}
        min={1}
        max={1440}
        sufixo="min"
        vazio="sem"
        aoMudar={(v) => mudar("metas", areaId, { ...metas, atendimentoMin: v })}
      />
      <div className="flex flex-col gap-1">
        {esc.etapas.length ? (
          esc.etapas.map((e, i) => (
            <span key={i} className="t-corpo-sm suave">
              {descreverEtapa(e, metas.respostaMin)}
            </span>
          ))
        ) : (
          <span className="t-corpo-sm suave">Sem escalonamento</span>
        )}
        <Origem chave="escalonamento" areaId={areaId} />
      </div>
      <span>
        {pode && (
          <Botao className="h-7" onClick={() => setEditando(true)}>
            Editar
          </Botao>
        )}
        {editando && (
          <EditarEscalonamento areaId={areaId} nome={nome} aoFechar={() => setEditando(false)} />
        )}
      </span>
    </>
  );
}

function Metas() {
  const { areas } = useCfg();
  const grade = { gridTemplateColumns: "1.1fr 0.8fr 0.8fr 2fr 80px" };
  const linhas: { id: string | null; nome: string }[] = [
    { id: null, nome: "Geral (áreas sem valor próprio)" },
    ...areas,
  ];
  return (
    <Painel className="rolagem" aria-label="Metas e escalonamento por área">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Metas e escalonamento por área</span>
        <span className="t-legenda">
          A meta vale para os chamados recebidos depois da mudança. Os antigos guardam a meta da
          época.
        </span>
      </div>
      <div className="tabela min-w-[900px]" role="table">
        <div className="cab tabela-linha" role="row" style={grade}>
          <span role="columnheader">Área</span>
          <span role="columnheader">Meta de resposta</span>
          <span role="columnheader">Meta de atendimento</span>
          <span role="columnheader">Se ninguém assumir</span>
          <span role="columnheader" />
        </div>
        {linhas.map((a) => (
          <div
            key={a.id ?? "geral"}
            className="pilula tabela-linha items-start"
            role="row"
            style={grade}
          >
            <LinhaMeta areaId={a.id} nome={a.nome} />
          </div>
        ))}
      </div>
    </Painel>
  );
}

// ---- Expediente e notificação ----

const NOME_DIA: Record<DiaSemana, string> = {
  seg: "Segunda",
  ter: "Terça",
  qua: "Quarta",
  qui: "Quinta",
  sex: "Sexta",
  sab: "Sábado",
  dom: "Domingo",
};
const ORDEM_DIAS: DiaSemana[] = [...DIAS_SEMANA.slice(1), "dom"];

function AlvoArea({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const { areas } = useCfg();
  return (
    <Selecao
      aria-label="Vale para"
      className="h-8 w-auto"
      value={valor}
      onChange={(e) => aoMudar(e.target.value)}
    >
      <option value="">Todas as áreas</option>
      {areas.map((a) => (
        <option key={a.id} value={a.id}>
          Só {a.nome}
        </option>
      ))}
    </Selecao>
  );
}

function Expediente() {
  const { mudar, pode } = useCfg();
  const [alvo, setAlvo] = useState("");
  const areaId = alvo || null;
  const v = useValor("expediente", areaId);
  const dias = v.dias;
  const mudarDia = (d: DiaSemana, faixa: { inicio: string; fim: string } | null) => {
    const novo = { ...(dias ?? {}) };
    if (faixa) novo[d] = [faixa, ...(novo[d]?.slice(1) ?? [])];
    else delete novo[d];
    mudar("expediente", areaId, { ...v, dias: novo });
  };
  return (
    <section className="painel" aria-label="Expediente">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Expediente</span>
        <AlvoArea valor={alvo} aoMudar={setAlvo} />
      </div>
      <Card className="gap-3">
        <Origem chave="expediente" areaId={areaId} />
        <Chave
          rotulo="24 horas, todos os dias"
          ligado={dias === null}
          aoMudar={(sim) =>
            mudar("expediente", areaId, {
              ...v,
              dias: sim
                ? null
                : Object.fromEntries(
                    ["seg", "ter", "qua", "qui", "sex"].map((d) => [
                      d,
                      [{ inicio: "07:00", fim: "22:00" }],
                    ]),
                  ),
            })
          }
        />
        {dias !== null &&
          ORDEM_DIAS.map((d) => {
            const f = dias[d]?.[0];
            return (
              <div key={d} className="linha t-corpo-sm gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-ink"
                  aria-label={`Abre ${NOME_DIA[d]}`}
                  disabled={!pode}
                  checked={!!f}
                  onChange={(e) =>
                    mudarDia(d, e.target.checked ? { inicio: "08:00", fim: "18:00" } : null)
                  }
                />
                <span className="w-20">{NOME_DIA[d]}</span>
                {f ? (
                  <>
                    <Entrada
                      type="time"
                      aria-label={`${NOME_DIA[d]}: abre`}
                      className="mono h-8 w-28"
                      disabled={!pode}
                      value={f.inicio}
                      onChange={(e) =>
                        e.target.value && mudarDia(d, { ...f, inicio: e.target.value })
                      }
                    />
                    <span className="t-legenda">até</span>
                    <Entrada
                      type="time"
                      aria-label={`${NOME_DIA[d]}: fecha`}
                      className="mono h-8 w-28"
                      disabled={!pode}
                      value={f.fim}
                      onChange={(e) => e.target.value && mudarDia(d, { ...f, fim: e.target.value })}
                    />
                    {(dias[d]?.length ?? 0) > 1 && (
                      <span className="t-legenda">+{(dias[d]?.length ?? 1) - 1} faixa</span>
                    )}
                  </>
                ) : (
                  <span className="suave">Fechado</span>
                )}
              </div>
            );
          })}
        <Divisor />
        <Campo rotulo="Fora do expediente, um pedido normal avisa">
          <Selecao
            disabled={!pode}
            value={v.foraDoExpediente}
            onChange={(e) =>
              mudar("expediente", areaId, {
                ...v,
                foraDoExpediente: e.target.value as Config["expediente"]["foraDoExpediente"],
              })
            }
          >
            <option value="normal">Do mesmo jeito que no expediente</option>
            <option value="lideres">Só os líderes da área</option>
            <option value="gestao">Só a Gestão</option>
            <option value="ninguem">Ninguém (fica para o próximo expediente)</option>
          </Selecao>
        </Campo>
        <p className="t-legenda">Emergência avisa sempre, dentro ou fora do expediente.</p>
      </Card>
    </section>
  );
}

function Notificacao() {
  const { mudar, pode } = useCfg();
  const [alvo, setAlvo] = useState("");
  const areaId = alvo || null;
  const v = useValor("notificacao", areaId);
  const turnos = useValor("turnos");
  return (
    <section className="painel" aria-label="Quem recebe no celular">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Quem recebe no celular</span>
        <AlvoArea valor={alvo} aoMudar={setAlvo} />
      </div>
      <Card className="gap-3">
        <Origem chave="notificacao" areaId={areaId} />
        <Chave
          rotulo="Só quem está em serviço"
          texto="A pessoa liga o “Em serviço” no app. Fora dele, não recebe chamado normal."
          ligado={v.respeitarTurnos}
          aoMudar={(respeitarTurnos) => mudar("notificacao", areaId, { ...v, respeitarTurnos })}
        />
        <Campo rotulo="Ninguém da área em serviço: quem recebe">
          <Selecao
            disabled={!pode}
            value={v.semNinguemEmServico}
            onChange={(e) =>
              mudar("notificacao", areaId, {
                ...v,
                semNinguemEmServico: e.target.value as Config["notificacao"]["semNinguemEmServico"],
              })
            }
          >
            <option value="todos">Todos da área</option>
            <option value="lideres">Os líderes da área</option>
            <option value="gestao">A Gestão</option>
          </Selecao>
        </Campo>
        <Divisor />
        <div className="linha t-corpo-sm">
          <span className="flex-1">O turno fecha sozinho depois de</span>
          <Numero
            rotulo="Duração máxima do turno"
            valor={turnos.duracaoMaximaHoras}
            min={1}
            max={24}
            sufixo="horas"
            aoMudar={(v) => mudar("turnos", null, { duracaoMaximaHoras: v ?? 1 })}
          />
        </div>
      </Card>
    </section>
  );
}

function Emergencia() {
  const { mudar } = useCfg();
  const v = useValor("emergencia");
  return (
    <section className="painel" aria-label="Emergência">
      <span className="t-titulo-sm px-1.5 py-0.5">Emergência</span>
      <Card className="gap-3">
        <Origem chave="emergencia" areaId={null} />
        <div className="linha t-corpo-sm">
          <span className="flex flex-1 flex-col gap-0.5">
            <span>Meta de resposta</span>
            <span className="t-legenda">Vazio: a meta da área</span>
          </span>
          <Numero
            rotulo="Meta de resposta da emergência"
            valor={v.metaRespostaMin}
            min={1}
            max={60}
            sufixo="min"
            vazio="área"
            aoMudar={(metaRespostaMin) => mudar("emergencia", null, { ...v, metaRespostaMin })}
          />
        </div>
        <Chave
          rotulo="Toda a área recebe, mesmo fora de serviço"
          texto="Emergência toca com som e vibração próprios, até alguém assumir."
          ligado={v.todosDaAreaSempre}
          aoMudar={(todosDaAreaSempre) => mudar("emergencia", null, { ...v, todosDaAreaSempre })}
        />
      </Card>
    </section>
  );
}

const NOME_AVISO: Record<TipoAviso, string> = {
  sala_sem_chamado: "Sala aguardando sem chamado aberto",
  botoeira_offline: "Botoeira sem sinal",
  sem_rota: "Pedido sem rota",
  botoeira_desvinculada: "Botoeira desvinculada",
  broker: "Servidor MQTT fora do ar",
  cadastro_pendente: "Cadastro aguardando aprovação",
  escalonamento: "Chamado passou do prazo",
  botoeira_nova: "Botoeira nova sem sala",
};

function Avisos() {
  const { mudar, pode } = useCfg();
  const v = useValor("avisos");
  const destino = (t: TipoAviso) => v.destinos[t] ?? PADROES_DE_CONFIGURACAO.avisos.destinos[t]!;
  const mudarDestino = (t: TipoAviso, d: { push: boolean; para: ("lideres" | "gestao")[] }) =>
    mudar("avisos", null, { ...v, destinos: { ...v.destinos, [t]: d } });
  return (
    <section className="painel" aria-label="Avisos do sistema">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Avisos do sistema</span>
        <Origem chave="avisos" areaId={null} />
      </div>
      <Card className="gap-3">
        <div className="linha t-corpo-sm">
          <span className="flex-1">Sala aguardando sem chamado aberto há</span>
          <Numero
            rotulo="Minutos até avisar sala sem chamado"
            valor={v.salaSemChamadoMin}
            min={1}
            max={60}
            sufixo="min"
            aoMudar={(n) => mudar("avisos", null, { ...v, salaSemChamadoMin: n ?? 1 })}
          />
        </div>
        <div className="linha t-corpo-sm">
          <span className="flex-1">Botoeira sem sinal há</span>
          <Numero
            rotulo="Minutos até avisar botoeira sem sinal"
            valor={v.botoeiraOfflineMin}
            min={1}
            max={240}
            sufixo="min"
            aoMudar={(n) => mudar("avisos", null, { ...v, botoeiraOfflineMin: n ?? 1 })}
          />
        </div>
        <Divisor />
        <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 gap-y-2">
          <span className="t-legenda">Aviso</span>
          <span className="t-legenda">Líderes</span>
          <span className="t-legenda">Gestão</span>
          <span className="t-legenda">Celular</span>
          {TIPOS_AVISO.map((t) => {
            const d = destino(t);
            const marca = (q: "lideres" | "gestao") => (
              <input
                type="checkbox"
                className="size-4 justify-self-center accent-ink"
                aria-label={`${NOME_AVISO[t]}: ${q === "lideres" ? "líderes" : "Gestão"}`}
                disabled={!pode}
                checked={d.para.includes(q)}
                onChange={(e) =>
                  mudarDestino(t, {
                    ...d,
                    para: e.target.checked ? [...d.para, q] : d.para.filter((x) => x !== q),
                  })
                }
              />
            );
            return (
              <div key={t} className="contents">
                <span className="t-corpo-sm">{NOME_AVISO[t]}</span>
                {marca("lideres")}
                {marca("gestao")}
                <Interruptor
                  rotulo={`${NOME_AVISO[t]}: avisar no celular`}
                  ligado={d.push}
                  desabilitado={!pode}
                  aoMudar={(push) => mudarDestino(t, { ...d, push })}
                />
              </div>
            );
          })}
        </div>
      </Card>
    </section>
  );
}

function Cadastro() {
  const { mudar, pode } = useCfg();
  const v = useValor("cadastro");
  return (
    <section className="painel" aria-label="Cadastro de pessoas">
      <span className="t-titulo-sm px-1.5 py-0.5">Cadastro de pessoas</span>
      <Card className="gap-3">
        <Origem chave="cadastro" areaId={null} />
        <Campo rotulo="Quem se cadastra pelo app">
          <Selecao
            disabled={!pode}
            value={v.politica}
            onChange={(e) =>
              mudar("cadastro", null, { politica: e.target.value as "aprovacao" | "automatica" })
            }
          >
            <option value="aprovacao">
              Espera a aprovação do líder da área ou do administrador
            </option>
            <option value="automatica">Entra direto como agente da área escolhida</option>
          </Selecao>
        </Campo>
        <p className="t-legenda">
          O autocadastro só aceita e-mail do domínio configurado no servidor.
        </p>
      </Card>
    </section>
  );
}

function Retencao() {
  const { mudar } = useCfg();
  const v = useValor("retencao");
  const campos: {
    c: keyof Config["retencao"];
    rotulo: string;
    sufixo: string;
    min: number;
    nulo?: boolean;
  }[] = [
    {
      c: "chamadosMeses",
      rotulo: "Chamados e linha do tempo",
      sufixo: "meses",
      min: 6,
      nulo: true,
    },
    { c: "auditoriaAdminMeses", rotulo: "Auditoria", sufixo: "meses", min: 12, nulo: true },
    { c: "auditoriaAcessosDias", rotulo: "Acessos negados", sufixo: "dias", min: 30 },
    { c: "tentativasLoginDias", rotulo: "Senhas erradas", sufixo: "dias", min: 7 },
    { c: "sessoesDias", rotulo: "Sessões encerradas", sufixo: "dias", min: 7 },
    { c: "botoeiraEventosDias", rotulo: "Sinais das botoeiras", sufixo: "dias", min: 35 },
    { c: "pushEnviosDias", rotulo: "Envios de push", sufixo: "dias", min: 7 },
    { c: "eventosSistemaDias", rotulo: "Eventos do sistema", sufixo: "dias", min: 7 },
  ];
  return (
    <section className="painel" aria-label="Por quanto tempo guardar">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Por quanto tempo guardar</span>
        <Origem chave="retencao" areaId={null} />
      </div>
      <Card className="gap-2.5">
        {campos.map((f) => (
          <div key={f.c} className="linha t-corpo-sm">
            <span className="flex-1">{f.rotulo}</span>
            <Numero
              rotulo={f.rotulo}
              valor={v[f.c]}
              min={f.min}
              sufixo={f.sufixo}
              vazio={f.nulo ? "sempre" : undefined}
              aoMudar={(n) => mudar("retencao", null, { ...v, [f.c]: n })}
            />
          </div>
        ))}
        <p className="t-legenda">
          Vazio: guarda para sempre. Chamado aberto nunca é apagado, e os chamados são a base da
          análise.
        </p>
      </Card>
    </section>
  );
}

// ---- Achados ----

type Achados = Config["achados"];
const LIMITES: {
  regra: keyof Achados;
  titulo: string;
  campos: { c: string; rotulo: string; passo?: number; sufixo?: string }[];
}[] = [
  {
    regra: "capacidade",
    titulo: "Capacidade",
    campos: [
      { c: "minChamados", rotulo: "Mínimo de chamados na hora" },
      { c: "fatorMeta", rotulo: "Espera acima de", passo: 0.1, sufixo: "× a meta" },
      { c: "chamadosPorPessoa", rotulo: "Chamados por pessoa em serviço", passo: 0.5 },
      { c: "semanas", rotulo: "Olhar as últimas", sufixo: "semanas" },
    ],
  },
  {
    regra: "reincidencia",
    titulo: "Reincidência",
    campos: [
      { c: "minPedidos", rotulo: "Mínimo de pedidos iguais" },
      { c: "dias", rotulo: "Em", sufixo: "dias" },
      { c: "fatorSegunda", rotulo: "Vezes a sala seguinte", passo: 0.5 },
    ],
  },
  {
    regra: "rotaFaltando",
    titulo: "Pedido sem rota",
    campos: [{ c: "minOcorrencias", rotulo: "Mínimo de chamados" }],
  },
  {
    regra: "transferencia",
    titulo: "Transferência",
    campos: [
      { c: "minTransferencias", rotulo: "Mínimo de transferências" },
      { c: "percentualPar", rotulo: "Do mesmo par de áreas", sufixo: "%" },
    ],
  },
  {
    regra: "desistencia",
    titulo: "Desistência",
    campos: [
      { c: "minChamados", rotulo: "Mínimo de chamados" },
      { c: "percentual", rotulo: "Cancelados acima de", sufixo: "%" },
    ],
  },
  {
    regra: "ninguemEmServico",
    titulo: "Ninguém em serviço",
    campos: [{ c: "minOcorrencias", rotulo: "Mínimo de chamados" }],
  },
  {
    regra: "botoeiraInstavel",
    titulo: "Botoeira instável",
    campos: [
      { c: "minReinicios", rotulo: "Mínimo de reconexões na semana" },
      { c: "minOfflineMin", rotulo: "Ou tempo sem sinal", sufixo: "min" },
    ],
  },
];

function LimitesDosAchados() {
  const { mudar } = useCfg();
  const v = useValor("achados");
  return (
    <>
      <p className="t-corpo-sm suave">
        Os achados da análise são regras fixas: um achado só aparece quando o caso passa destes
        limites. Subir um limite deixa a análise mais quieta.
      </p>
      <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
        {LIMITES.map((l) => {
          const grupo = v[l.regra] as Record<string, number>;
          return (
            <section key={l.regra} className="painel" aria-label={l.titulo}>
              <span className="t-titulo-sm px-1.5 py-0.5">{l.titulo}</span>
              <Card className="gap-2.5">
                {l.campos.map((f) => (
                  <div key={f.c} className="linha t-corpo-sm">
                    <span className="flex-1">{f.rotulo}</span>
                    <Numero
                      rotulo={`${l.titulo}: ${f.rotulo}`}
                      valor={grupo[f.c] ?? null}
                      passo={f.passo}
                      min={0}
                      sufixo={f.sufixo}
                      aoMudar={(n) =>
                        mudar("achados", null, { ...v, [l.regra]: { ...grupo, [f.c]: n ?? 0 } })
                      }
                    />
                  </div>
                ))}
              </Card>
            </section>
          );
        })}
      </div>
      <Origem chave="achados" areaId={null} />
    </>
  );
}

// ---- Áreas ----

function Areas() {
  const consulta = useConsulta(endpoints.adminListarAreas);
  const [nova, setNova] = useState({ codigo: "", nome: "" });
  const [editando, setEditando] = useState<AreaDto | null>(null);
  const criar = useAcao(endpoints.adminCriarArea, ["/areas", "/admin/areas", "/configuracoes"]);
  return (
    <div className="grid items-start gap-5 xl:grid-cols-12">
      <Painel className="xl:col-span-8" aria-label="Áreas">
        <Estado consulta={consulta}>
          {(lista) => (
            <Tabela
              larguraMinima={480}
              linhas={lista}
              chave={(a) => a.id}
              aoClicar={setEditando}
              colunas={[
                { titulo: "Área", celula: (a) => <span className="font-medium">{a.nome}</span> },
                { titulo: "Código", celula: (a) => <span className="mono suave">{a.codigo}</span> },
                {
                  titulo: "Situação",
                  largura: "0.6fr",
                  celula: (a) => (a.ativa ? "Ativa" : <span className="suave">Desativada</span>),
                },
              ]}
            />
          )}
        </Estado>
      </Painel>
      <form
        className="painel xl:col-span-4"
        aria-label="Nova área"
        onSubmit={(e) => {
          e.preventDefault();
          criar.mutate({ corpo: nova }, { onSuccess: () => setNova({ codigo: "", nome: "" }) });
        }}
      >
        <span className="t-titulo-sm px-1.5 py-0.5">Nova área</span>
        <Card className="gap-3">
          <Campo rotulo="Nome">
            <Entrada
              required
              minLength={2}
              value={nova.nome}
              onChange={(e) => setNova({ ...nova, nome: e.target.value })}
            />
          </Campo>
          <Campo rotulo="Código" ajuda="Usado nas rotas e nas transferências (ex.: copa).">
            <Entrada
              required
              className="mono"
              pattern="[a-z0-9_\-]{2,30}"
              value={nova.codigo}
              onChange={(e) => setNova({ ...nova, codigo: e.target.value })}
            />
          </Campo>
          <ErroAcao erro={criar.error} />
          <Botao type="submit" variante="primario" disabled={criar.isPending}>
            Criar área
          </Botao>
          <p className="t-legenda">
            Uma área nova começa sem rota: crie as rotas em Salas e rotas.
          </p>
        </Card>
      </form>
      {editando && <EditarArea a={editando} aoFechar={() => setEditando(null)} />}
    </div>
  );
}

function EditarArea({ a, aoFechar }: { a: AreaDto; aoFechar: () => void }) {
  const [f, setF] = useState({ nome: a.nome, ativa: a.ativa, motivo: "" });
  const acao = useAcao(endpoints.adminAlterarArea, ["/areas", "/admin/areas", "/configuracoes"]);
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={`Área ${a.nome}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate(
            { params: { id: a.id }, corpo: { ...f, motivo: f.motivo || undefined } },
            { onSuccess: aoFechar },
          );
        }}
      >
        <Campo rotulo="Nome">
          <Entrada
            required
            minLength={2}
            value={f.nome}
            onChange={(e) => setF({ ...f, nome: e.target.value })}
          />
        </Campo>
        <div className="topo">
          <span className="t-corpo-sm">Área ativa</span>
          <Interruptor
            rotulo="Área ativa"
            ligado={f.ativa}
            aoMudar={(ativa) => setF({ ...f, ativa })}
          />
        </div>
        {!f.ativa && a.ativa && (
          <p className="t-legenda text-orange-ink">
            Desativar tira a área das rotas e dos filtros. Os chamados antigos continuam no
            histórico.
          </p>
        )}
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

// ---- Tela ----

const NOME_CHAVE: Record<ChaveConfiguracao, string> = {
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

type Aba = "operacao" | "achados" | "areas";

export function Configuracoes() {
  const { pode } = useSessao();
  const qc = useQueryClient();
  const consulta = useConsulta(endpoints.listarConfiguracoes, { consulta: {} });
  const nomes = useConsulta(endpoints.listarAreas);
  const [aba, setAba] = useState<Aba>("operacao");
  const [rascunho, setRascunho] = useState<Rascunho>(new Map());
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState<{ feitas: number; erro?: unknown } | null>(null);
  const podeMudar = pode("config.gerir");

  const mudar: Ctx["mudar"] = (chave, areaId, valor) =>
    setRascunho((r) => new Map(r).set(k(chave, areaId), valor));

  async function salvar() {
    let feitas = 0;
    setSalvando({ feitas });
    try {
      for (const [chaveArea, valor] of rascunho) {
        const [chave, area] = chaveArea.split("|") as [ChaveConfiguracao, string];
        if (valor === REMOVER)
          await cliente.chamar(endpoints.removerConfiguracao, {
            params: { chave },
            consulta: area ? { areaId: area } : {},
          });
        else
          await cliente.chamar(endpoints.alterarConfiguracao, {
            params: { chave },
            corpo: { areaId: area || null, valor, motivo: motivo || undefined },
          });
        setRascunho((r) => {
          const n = new Map(r);
          n.delete(chaveArea);
          return n;
        });
        feitas++;
      }
      setSalvando(null);
      setMotivo("");
    } catch (erro) {
      setSalvando({ feitas, erro });
    } finally {
      await invalidarPrefixos(qc, ["/configuracoes", "/admin/auditoria", "/operacao", "/analise"]);
    }
  }

  const areasDe = (d: ConfiguracoesDto) =>
    d.areas.map((a) => ({
      id: a.areaId,
      nome: nomes.data?.find((n) => n.id === a.areaId)?.nome ?? "Área",
    }));
  const descricao = [...rascunho.keys()].map((ck) => {
    const [chave, area] = ck.split("|") as [ChaveConfiguracao, string];
    const nome = area ? nomes.data?.find((n) => n.id === area)?.nome : null;
    return `${NOME_CHAVE[chave]}${nome ? ` da ${nome}` : ""}`;
  });

  return (
    <>
      <Topo
        titulo="Configurações"
        subtitulo={
          podeMudar
            ? "Metas, escalonamento, expediente e avisos. Toda mudança fica na auditoria."
            : "Você vê as configurações. Só o administrador muda."
        }
      />
      <div data-tutorial="config-abas">
        <Abas<Aba>
          valor={aba}
          aoMudar={setAba}
          abas={[
            { valor: "operacao", rotulo: "Operação" },
            { valor: "achados", rotulo: "Achados" },
            ...(pode("areas.gerir") ? [{ valor: "areas" as const, rotulo: "Áreas" }] : []),
          ]}
        />
      </div>
      {aba === "areas" ? (
        <Areas />
      ) : (
        <Estado consulta={consulta}>
          {(dados) => (
            <Contexto.Provider
              value={{ dados, areas: areasDe(dados), rascunho, pode: podeMudar, mudar }}
            >
              {aba === "operacao" ? (
                <>
                  <Metas />
                  <div className="grid items-start gap-5 xl:grid-cols-3">
                    <Expediente />
                    <Notificacao />
                    <Emergencia />
                  </div>
                  <div className="grid items-start gap-5 xl:grid-cols-2">
                    <Avisos />
                    <div className="flex flex-col gap-5">
                      <Cadastro />
                      <Retencao />
                    </div>
                  </div>
                </>
              ) : (
                <LimitesDosAchados />
              )}
            </Contexto.Provider>
          )}
        </Estado>
      )}
      {rascunho.size > 0 && (
        <div
          className="pilula sticky bottom-4 flex-wrap gap-2.5 bg-ink text-surface"
          role="region"
          aria-label="Mudanças não salvas"
        >
          <span className="t-corpo-sm min-w-60 flex-1">
            {contagem(rascunho.size, "mudança não salva", "mudanças não salvas")}:{" "}
            {descricao.join(", ")}
          </span>
          <Entrada
            aria-label="Motivo da mudança"
            placeholder="Motivo (vai para a auditoria)"
            className="h-8 w-64"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <Botao className="h-8" disabled={!!salvando} onClick={() => setRascunho(new Map())}>
            Descartar
          </Botao>
          <Botao className="h-8" disabled={!!salvando} onClick={() => void salvar()}>
            {salvando ? `Salvando ${salvando.feitas} de ${rascunho.size}…` : "Salvar"}
          </Botao>
        </div>
      )}
      <ErroAcao erro={salvando?.erro} />
    </>
  );
}
