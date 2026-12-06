// Salas (op-salas): a situação de cada sala agora, agrupada por andar.
import { Contador, Ponto, type Cor } from "@botoeira/design-system";
import { endpoints, type SalaOperacaoDto, type SituacaoSala } from "@botoeira/contrato";
import { useState } from "react";
import { Link } from "react-router";
import { useConsulta } from "../../api";
import { Estado, Topo } from "../../ui";
import { contagem, duracao, segundosDesde } from "../../util/formato";
import { useRelogio } from "./comum";

export const SITUACOES: Record<SituacaoSala, { rotulo: string; cor: Cor; classe?: string }> = {
  livre: { rotulo: "Livre", cor: "cinza" },
  aguardando: { rotulo: "Aguardando", cor: "azul" },
  a_caminho: { rotulo: "A caminho", cor: "laranja" },
  emergencia: { rotulo: "Emergência", cor: "vermelho", classe: "bg-red-soft border-red" },
  offline: { rotulo: "Offline", cor: "tinta", classe: "bg-panel-strong border-line-strong" },
};

type Filtro = "todas" | "com_chamado" | "emergencia" | "offline";
const FILTROS: { valor: Filtro; rotulo: string; passa: (s: SalaOperacaoDto) => boolean }[] = [
  { valor: "todas", rotulo: "Todas", passa: () => true },
  { valor: "com_chamado", rotulo: "Com chamado", passa: (s) => s.abertos > 0 },
  { valor: "emergencia", rotulo: "Emergência", passa: (s) => s.situacao === "emergencia" },
  { valor: "offline", rotulo: "Offline", passa: (s) => s.situacao === "offline" },
];

function CartaoSala({ s, agora }: { s: SalaOperacaoDto; agora: number }) {
  const sit = SITUACOES[s.situacao];
  const c = s.chamado;
  const atrasado =
    c &&
    c.status === "aguardando" &&
    c.metaRespostaSeg !== null &&
    segundosDesde(c.recebidoEm, agora) > c.metaRespostaSeg;
  const rodape =
    s.situacao === "offline"
      ? s.botoeira.ultimoSinalEm
        ? `Sem sinal há ${duracao(segundosDesde(s.botoeira.ultimoSinalEm, agora))}`
        : "Nunca deu sinal"
      : c
        ? `Aberto há ${duracao(segundosDesde(c.recebidoEm, agora))}${atrasado ? " · acima da meta" : ""}${s.abertos > 1 ? ` · ${s.abertos} abertos` : ""}`
        : s.botoeira.onlineDesde
          ? `Botoeira online há ${duracao(segundosDesde(s.botoeira.onlineDesde, agora))}`
          : "Botoeira sem sinal ainda";
  return (
    <Link
      to={`/salas/${s.sala.id}`}
      className={`card gap-2.5 p-3.5 no-underline ${sit.classe ?? ""}`}
      aria-label={`${s.sala.nome}: ${sit.rotulo}`}
    >
      <div className="topo">
        <span className="t-titulo-sm">{s.sala.nome}</span>
        <span className="linha t-legenda gap-1.5">
          <Ponto cor={sit.cor} />
          {sit.rotulo}
        </span>
      </div>
      <div className="caixa min-h-10 px-2.5 py-2">
        <p className="t-corpo-sm">
          {s.situacao === "offline" && !c
            ? "Botoeira sem sinal"
            : (c?.descricao ?? "Nenhum chamado aberto")}
        </p>
      </div>
      <span className={`t-legenda${atrasado ? " texto-laranja" : ""}`}>{rodape}</span>
    </Link>
  );
}

/** Térreo primeiro, depois pelo número do andar; sem andar por último. */
export function ordemDoAndar(andar: string) {
  if (/^t[ée]rreo/i.test(andar)) return 0;
  if (/^subsolo/i.test(andar)) return -1;
  const n = /\d+/.exec(andar);
  return n ? Number(n[0]) : andar === SEM_ANDAR ? 1e9 : 1e6;
}
const SEM_ANDAR = "Sem andar cadastrado";

function resumoDoAndar(salas: SalaOperacaoDto[]) {
  const conta = (s: SituacaoSala) => salas.filter((x) => x.situacao === s).length;
  const partes = [
    conta("emergencia") && contagem(conta("emergencia"), "emergência", "emergências"),
    conta("aguardando") && `${conta("aguardando")} aguardando`,
    conta("a_caminho") && `${conta("a_caminho")} a caminho`,
    conta("offline") && `${conta("offline")} offline`,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Tudo livre";
}

export function Salas() {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const agora = useRelogio();
  const consulta = useConsulta(endpoints.operacaoSalas);
  return (
    <Estado consulta={consulta}>
      {(salas) => {
        const andares = new Map<string, SalaOperacaoDto[]>();
        const passa = FILTROS.find((f) => f.valor === filtro)!.passa;
        for (const s of salas.filter(passa)) {
          const andar = s.sala.andar ?? SEM_ANDAR;
          andares.set(andar, [...(andares.get(andar) ?? []), s]);
        }
        const totalAndares = new Set(salas.map((s) => s.sala.andar ?? "")).size;
        return (
          <>
            <Topo
              titulo="Salas"
              subtitulo={`${contagem(salas.length, "sala", "salas")} em ${contagem(totalAndares, "andar", "andares")} · a situação de cada uma agora`}
              acoes={FILTROS.map((f) => (
                <button
                  key={f.valor}
                  type="button"
                  className={`btn${filtro === f.valor ? " btn-suave" : ""}`}
                  aria-pressed={filtro === f.valor}
                  onClick={() => setFiltro(f.valor)}
                >
                  {f.rotulo} <Contador>{salas.filter(f.passa).length}</Contador>
                </button>
              ))}
            />
            <div className="linha t-corpo-sm suave flex-wrap gap-4" data-tutorial="salas-legenda">
              {Object.values(SITUACOES).map((s) => (
                <span key={s.rotulo} className="linha gap-1.5">
                  <Ponto cor={s.cor} />
                  {s.rotulo === "Offline" ? "Botoeira offline" : s.rotulo}
                </span>
              ))}
            </div>
            {[...andares]
              .sort((a, b) => ordemDoAndar(a[0]) - ordemDoAndar(b[0]) || a[0].localeCompare(b[0]))
              .map(([andar, lista]) => (
                <section key={andar} className="painel" aria-label={andar}>
                  <div className="topo px-1.5 py-0.5">
                    <span className="t-titulo-sm">{andar}</span>
                    <span className="t-legenda">{resumoDoAndar(lista)}</span>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                    {lista.map((s) => (
                      <CartaoSala key={s.sala.id} s={s} agora={agora} />
                    ))}
                  </div>
                </section>
              ))}
            {andares.size === 0 && <p className="t-corpo-sm suave">Nenhuma sala neste filtro.</p>}
          </>
        );
      }}
    </Estado>
  );
}
