// Casco do console: o menu lateral do protótipo (Sidebar) com os grupos conforme as permissões, e a
// tela da rota ao lado.
import { Avatar, Card, Contador, Icone, type NomeIcone } from "@botoeira/design-system";
import { endpoints, type Permissao } from "@botoeira/contrato";
import { NavLink, Navigate, Outlet, useNavigate } from "react-router";
import { useConsulta } from "../api";
import { useEu, useSessao } from "../sessao";
import { ProvedorTempoReal, useConexao } from "../tempoReal";
import { ProvedorTutorial, useTutorial } from "../tutorial/Tutorial";
import { alvoDoMenu } from "../tutorial/roteiro";
import { PERFIS } from "../util/formato";

interface Item {
  para: string;
  rotulo: string;
  icone: NomeIcone;
  /** Basta uma. */
  permissoes: Permissao[];
  contador?: "agora" | "avisos" | "aprovacoes";
}

export const GRUPOS: { titulo: string; itens: Item[] }[] = [
  {
    titulo: "Operação",
    itens: [
      {
        para: "/agora",
        rotulo: "Agora",
        icone: "agora",
        permissoes: ["operacao.ver"],
        contador: "agora",
      },
      { para: "/salas", rotulo: "Salas", icone: "salas", permissoes: ["operacao.ver"] },
      {
        para: "/avisos",
        rotulo: "Avisos",
        icone: "avisos",
        permissoes: ["avisos.receber"],
        contador: "avisos",
      },
      { para: "/historico", rotulo: "Histórico", icone: "historico", permissoes: ["chamados.ver"] },
    ],
  },
  {
    titulo: "Análise",
    itens: [
      { para: "/analise", rotulo: "Visão geral", icone: "visao", permissoes: ["analise.ver"] },
      {
        para: "/analise/quando",
        rotulo: "Quando e capacidade",
        icone: "relogio",
        permissoes: ["analise.ver"],
      },
      {
        para: "/analise/onde",
        rotulo: "Onde e por quê",
        icone: "caminho",
        permissoes: ["analise.ver"],
      },
    ],
  },
  {
    titulo: "Administração",
    itens: [
      {
        para: "/pessoas",
        rotulo: "Pessoas",
        icone: "pessoas",
        permissoes: ["usuarios.gerir", "usuarios.aprovar"],
        contador: "aprovacoes",
      },
      {
        para: "/acessos",
        rotulo: "Acessos e sessões",
        icone: "chave",
        permissoes: ["usuarios.gerir"],
      },
      {
        para: "/rotas",
        rotulo: "Salas e rotas",
        icone: "rota",
        permissoes: ["rotas.gerir", "salas.gerir"],
      },
      {
        para: "/configuracoes",
        rotulo: "Metas e expediente",
        icone: "ajustes",
        permissoes: ["config.ver"],
      },
      { para: "/auditoria", rotulo: "Auditoria", icone: "lista", permissoes: ["auditoria.ver"] },
      { para: "/saude", rotulo: "Saúde do sistema", icone: "escudo", permissoes: ["sistema.ver"] },
    ],
  },
];

/**
 * Quem entra no console: a gestão (operação, análise, administração). Ver chamados sozinho não
 * basta: é a permissão do agente, que atende pelo app.
 */
export const PERMISSOES_DO_CONSOLE: Permissao[] = [
  ...new Set(GRUPOS.flatMap((g) => g.itens.flatMap((i) => i.permissoes))),
].filter((p) => p !== "chamados.ver");

/** A primeira tela que a pessoa pode abrir (null: o console não é para ela). */
export function telaInicial(pode: (p: Permissao) => boolean): string | null {
  if (!PERMISSOES_DO_CONSOLE.some(pode)) return null;
  for (const g of GRUPOS) for (const i of g.itens) if (i.permissoes.some(pode)) return i.para;
  return null;
}

function ContadorDoItem({ tipo }: { tipo: NonNullable<Item["contador"]> }) {
  const agora = useConsulta(endpoints.operacaoAgora, {}, { enabled: tipo === "agora" });
  const avisos = useConsulta(endpoints.listarAvisos, {}, { enabled: tipo === "avisos" });
  const aprov = useConsulta(endpoints.listarAprovacoes, undefined, {
    enabled: tipo === "aprovacoes",
  });
  const n =
    tipo === "agora"
      ? agora.data?.contadores.aguardando
      : tipo === "avisos"
        ? avisos.data?.length
        : aprov.data?.length;
  if (!n) return null;
  return (
    <Contador tinta={tipo === "agora"} className="ml-auto">
      {n}
    </Contador>
  );
}

function papel(eu: ReturnType<typeof useEu>) {
  if (eu.escopo.todas) return `${PERFIS[eu.perfil]} · todas as áreas`;
  const areas = eu.areas.map((a) => a.nome).join(", ");
  return areas ? `${PERFIS[eu.perfil]} · ${areas}` : (PERFIS[eu.perfil] ?? eu.perfil);
}

function Menu() {
  const eu = useEu();
  const { pode, sair } = useSessao();
  const conexao = useConexao();
  const navegar = useNavigate();
  const tutorial = useTutorial();
  return (
    <nav className="nav" aria-label="Menu principal" data-tutorial="menu">
      <div className="linha px-2.5 pt-1 pb-3">
        <span className="tile bg-ink font-bold text-on-ink">B</span>
        <div className="flex flex-col">
          <span className="t-titulo-sm">Botoeira</span>
          <span className="t-legenda">Hub Goiás</span>
        </div>
      </div>
      {GRUPOS.map((g) => {
        const itens = g.itens.filter((i) => i.permissoes.some(pode));
        if (!itens.length) return null;
        return (
          <div key={g.titulo} className="flex flex-col gap-0.5">
            <span className="nav-grupo">{g.titulo}</span>
            {itens.map((i) => (
              <NavLink
                key={i.para}
                to={i.para}
                end={i.para === "/analise"}
                data-tutorial={alvoDoMenu(i.para)}
                className={({ isActive }) => `nav-item${isActive ? " ativo" : ""}`}
              >
                <Icone nome={i.icone} />
                {i.rotulo}
                {i.contador && <ContadorDoItem tipo={i.contador} />}
              </NavLink>
            ))}
          </div>
        );
      })}
      <div className="mt-6 flex flex-col gap-2.5">
        {pode("painel.ver") && (
          <a
            className="nav-item"
            href={`${import.meta.env.BASE_URL}painel`}
            target="_blank"
            data-tutorial="painel-tv"
          >
            <Icone nome="tv" />
            Abrir painel de parede
          </a>
        )}
        {tutorial && (
          <button
            type="button"
            className="nav-item cursor-pointer border-0 bg-transparent text-left"
            data-tutorial="rever-tutorial"
            onClick={() => tutorial.iniciar()}
          >
            <Icone nome="info" />
            Rever tutorial
          </button>
        )}
        <Card className="gap-2.5 p-3">
          <div className="linha gap-2.5">
            <Avatar nome={eu.nome} />
            <div className="flex min-w-0 flex-col">
              <span className="t-titulo-sm truncate">{eu.nome}</span>
              <span className="t-legenda">{papel(eu)}</span>
            </div>
          </div>
          <div className="topo">
            <span className="t-legenda" role="status">
              {conexao === "conectado"
                ? "Ao vivo"
                : conexao === "conectando"
                  ? "Conectando…"
                  : "Sem tempo real"}
            </span>
            <button
              type="button"
              className="btn btn-suave"
              onClick={() => void sair().then(() => navegar("/entrar"))}
            >
              Sair
            </button>
          </div>
        </Card>
      </div>
    </nav>
  );
}

/** O agente entra no app do celular; o console é da gestão. */
function UseOApp() {
  const { sair } = useSessao();
  return (
    <main className="raiz grid min-h-screen place-items-center p-6">
      <Card className="max-w-md gap-3 p-6">
        <h1 className="t-titulo">Use o app do celular</h1>
        <p className="t-corpo-sm suave">
          O console é para a gestão das áreas. Para atender chamados, use o app da Botoeira no
          celular, ou a versão web dele.
        </p>
        <div className="acoes">
          <a className="btn btn-primario" href="/app/">
            Abrir o app
          </a>
          <button type="button" className="btn" onClick={() => void sair()}>
            Sair
          </button>
        </div>
      </Card>
    </main>
  );
}

export function Casco() {
  const { eu, pode } = useSessao();
  if (eu === undefined) return <p className="raiz p-8 suave">Carregando…</p>;
  if (eu === null) return <Navigate to="/entrar" replace />;
  if (eu.perfil === "painel") return <Navigate to="/painel" replace />;
  if (!telaInicial(pode)) return <UseOApp />;
  // o tempo real só abre com a sessão carregada (precisa do token), e reabre se a pessoa mudar
  return (
    <ProvedorTempoReal key={eu.id}>
      <ProvedorTutorial key={eu.id}>
        <div className="raiz app">
          <div className="menu">
            <Menu />
          </div>
          <main className="conteudo">
            <Outlet />
          </main>
        </div>
      </ProvedorTutorial>
    </ProvedorTempoReal>
  );
}

/** Tela que a pessoa não pode abrir: volta para a inicial (o servidor recusaria de qualquer forma). */
export function Exige({
  permissoes,
  children,
}: {
  permissoes: Permissao[];
  children: React.ReactNode;
}) {
  const { pode } = useSessao();
  if (!permissoes.some(pode)) return <Navigate to={telaInicial(pode) ?? "/entrar"} replace />;
  return <>{children}</>;
}
