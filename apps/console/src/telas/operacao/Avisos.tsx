// Avisos (op-avisos): o que precisa de uma pessoa. Nada some até alguém resolver, ou até a condição
// voltar ao normal (aí o aviso fecha sozinho e diz isso).
import {
  Botao,
  Campo,
  Card,
  Chip,
  Contador,
  Entrada,
  Gaveta,
  Icone,
  Painel,
  Ponto,
  Vazio,
  type NomeIcone,
} from "@botoeira/design-system";
import { endpoints, type AvisoDto, type SeveridadeAviso, type TipoAviso } from "@botoeira/contrato";
import { useState } from "react";
import { Link } from "react-router";
import { useAcao, useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { ErroAcao, Estado, Topo } from "../../ui";
import { contagem, hora, ha } from "../../util/formato";

const GRAVIDADE: Record<
  SeveridadeAviso,
  { rotulo: string; chip?: "vermelho" | "laranja"; tile: string }
> = {
  critico: { rotulo: "Agora", chip: "vermelho", tile: "bg-red-soft text-red-ink" },
  atencao: { rotulo: "Hoje", chip: "laranja", tile: "bg-orange-soft text-orange-ink" },
  info: { rotulo: "Quando puder", tile: "bg-panel-strong text-ink" },
};

/** O que fazer e para onde ir, por tipo de aviso. */
const GUIA: Record<
  TipoAviso,
  { icone: NomeIcone; acao: string; botao?: string; destino?: (a: AvisoDto) => string }
> = {
  sem_rota: {
    icone: "rota",
    acao: "cadastre a rota do pedido para a área certa.",
    botao: "Abrir rotas",
    destino: () => "/rotas",
  },
  botoeira_offline: {
    icone: "alerta",
    acao: "confira a tomada e o Wi-Fi perto da sala.",
    botao: "Ver a botoeira",
    destino: (a) => `/salas/${a.sala?.id}`,
  },
  sala_sem_chamado: {
    icone: "salas",
    acao: "vá até a sala e confira a tela da botoeira.",
    botao: "Ver a sala",
    destino: (a) => `/salas/${a.sala?.id}`,
  },
  botoeira_desvinculada: {
    icone: "alerta",
    acao: "o chamado continua valendo: confirme com a sala e conclua quando for atendido.",
    botao: "Ver a sala",
    destino: (a) => `/salas/${a.sala?.id}`,
  },
  broker: {
    icone: "escudo",
    acao: "veja a saúde do sistema; sem o broker nenhum pedido chega.",
    botao: "Ver a saúde",
    destino: () => "/saude",
  },
  cadastro_pendente: {
    icone: "pessoa",
    acao: "aprove ou recuse o cadastro.",
    botao: "Ver cadastros",
    destino: () => "/pessoas",
  },
  escalonamento: {
    icone: "relogio",
    acao: "veja quem está em serviço e ajude a atender.",
    botao: "Ver a sala",
    destino: (a) => (a.sala ? `/salas/${a.sala.id}` : "/agora"),
  },
  botoeira_nova: {
    icone: "salas",
    acao: "cadastre andar, bloco e lugares da sala nova.",
    botao: "Ver a sala",
    destino: (a) => `/salas/${a.sala?.id}`,
  },
};

function Resolver({ a, aoFechar }: { a: AvisoDto; aoFechar: () => void }) {
  const [nota, setNota] = useState("");
  const acao = useAcao(endpoints.resolverAviso, ["/avisos", "/operacao"]);
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo="Marcar como resolvido">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate(
            { params: { id: a.id }, corpo: { nota: nota || undefined } },
            { onSuccess: aoFechar },
          );
        }}
      >
        <p className="t-corpo-sm">{a.titulo}</p>
        <Campo rotulo="O que foi feito (opcional)">
          <Entrada
            value={nota}
            maxLength={500}
            onChange={(e) => setNota(e.target.value)}
            autoFocus
          />
        </Campo>
        <ErroAcao erro={acao.error} />
        <Botao type="submit" variante="primario" disabled={acao.isPending}>
          Resolvido
        </Botao>
      </form>
    </Gaveta>
  );
}

function Aberto({ a }: { a: AvisoDto }) {
  const { pode } = useSessao();
  const [resolvendo, setResolvendo] = useState(false);
  const g = GRAVIDADE[a.severidade];
  const guia = GUIA[a.tipo];
  return (
    <Card className="flex-row flex-wrap items-start gap-4">
      <span className={`tile ${g.tile}`}>
        <Icone nome={guia.icone} />
      </span>
      <div className="flex min-w-80 flex-1 flex-col gap-1.5">
        <div className="linha flex-wrap gap-2">
          <span className="t-titulo-sm">{a.titulo}</span>
          <Chip cor={g.chip}>{g.rotulo}</Chip>
          {a.ocorrencias > 1 && <Chip>{a.ocorrencias} vezes</Chip>}
        </div>
        <p className="t-corpo-sm suave">{a.texto}</p>
        <div className="caixa t-corpo-sm px-2.5 py-2">
          <span className="font-medium">O que fazer:</span> {guia.acao}
        </div>
        <span className="t-legenda">
          Desde {hora(a.criadoEm)} ({ha(a.criadoEm)})
          {a.ocorrencias > 1 ? ` · última vez ${ha(a.atualizadoEm)}` : ""}
        </span>
      </div>
      <div className="acoes">
        {guia.botao && guia.destino && (
          <Link className="btn" to={guia.destino(a)}>
            {guia.botao}
          </Link>
        )}
        {pode("avisos.resolver") && (
          <Botao variante="primario" onClick={() => setResolvendo(true)}>
            Resolvido
          </Botao>
        )}
      </div>
      {resolvendo && <Resolver a={a} aoFechar={() => setResolvendo(false)} />}
    </Card>
  );
}

function quemResolveu(a: AvisoDto) {
  if (a.resolucao === "condicao_normalizada") return "Resolvido sozinho";
  return [a.resolvidoPor?.nome, a.nota].filter(Boolean).join(" · ") || "—";
}

type EstadoAviso = "abertos" | "resolvidos_hoje" | "todos";

export function Avisos() {
  const [estado, setEstado] = useState<EstadoAviso>("abertos");
  const abertos = useConsulta(endpoints.listarAvisos, { consulta: { estado: "abertos" } });
  const resolvidos = useConsulta(endpoints.listarAvisos, {
    consulta: { estado: "resolvidos_hoje" },
  });
  const todos = useConsulta(
    endpoints.listarAvisos,
    { consulta: { estado: "todos" } },
    { enabled: estado === "todos" },
  );
  const ABAS: { valor: EstadoAviso; rotulo: string; n?: number }[] = [
    { valor: "abertos", rotulo: "Abertos", n: abertos.data?.length },
    { valor: "resolvidos_hoje", rotulo: "Resolvidos hoje", n: resolvidos.data?.length },
    { valor: "todos", rotulo: "Todos" },
  ];
  return (
    <>
      <Topo
        titulo="Avisos"
        subtitulo="O que precisa de uma pessoa. Nada some até alguém marcar como resolvido."
        acoes={
          <div
            className="segmentos"
            role="radiogroup"
            aria-label="Avisos"
            data-tutorial="avisos-filtro"
          >
            {ABAS.map((a) => (
              <button
                key={a.valor}
                type="button"
                role="radio"
                aria-checked={estado === a.valor}
                className={`btn segmento${estado === a.valor ? " ativo" : ""}`}
                onClick={() => setEstado(a.valor)}
              >
                {a.rotulo}{" "}
                {a.n !== undefined && (
                  <Contador tinta={a.valor === "abertos" && a.n > 0}>{a.n}</Contador>
                )}
              </button>
            ))}
          </div>
        }
      />
      {estado === "abertos" && (
        <Estado consulta={abertos}>
          {(lista) =>
            lista.length ? (
              <Painel aria-label="Avisos abertos">
                {lista.map((a) => (
                  <Aberto key={a.id} a={a} />
                ))}
              </Painel>
            ) : (
              <Vazio
                titulo="Nenhum aviso aberto"
                texto="Quando algo precisar de uma pessoa, aparece aqui e no app."
              />
            )
          }
        </Estado>
      )}
      <Estado consulta={estado === "todos" ? todos : resolvidos}>
        {(lista) => {
          const fechados = lista.filter((a) => a.resolvidoEm);
          if (estado === "abertos" && !fechados.length) return null;
          return (
            <section className="flex flex-col gap-2.5">
              <span className="t-titulo-sm">
                {estado === "todos" ? "Resolvidos" : "Resolvidos hoje"} ·{" "}
                {contagem(fechados.length, "aviso", "avisos")}
              </span>
              <Painel className="gap-1.5">
                {fechados.length === 0 && <p className="t-corpo-sm suave">Nada resolvido ainda.</p>}
                {fechados.map((a) => (
                  <div key={a.id} className="pilula flex-wrap border border-line bg-surface">
                    <Ponto cor="verde" />
                    <span className="t-corpo-sm min-w-70 flex-1">{a.titulo}</span>
                    <span className="t-corpo-sm suave">{quemResolveu(a)}</span>
                    <span className="t-legenda w-30 text-right">{hora(a.resolvidoEm)}</span>
                  </div>
                ))}
              </Painel>
            </section>
          );
        }}
      </Estado>
    </>
  );
}
