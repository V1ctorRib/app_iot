// O motor do tutorial guiado do console (ADR-0010): escurece a tela, recorta um buraco no elemento
// explicado e mostra um cartão ao lado, com capítulos, teclado (← → Esc) e foco preso no cartão.
// Abre sozinho no primeiro acesso; depois, pelo "Rever tutorial" do menu e pelo "?" de cada tela.
// Quem viu ou pulou fica registrado no servidor, por pessoa, e vale para qualquer navegador.
import { endpoints } from "@botoeira/contrato";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { cliente } from "../api";
import { useSessao } from "../sessao";
import {
  capituloDaTela,
  roteiroPara,
  VERSAO_TUTORIAL_CONSOLE,
  type Capitulo,
  type Lado,
  type Passo,
} from "./roteiro";

const LARGURA_CARTAO = 340;
const DISTANCIA = 14;
const FOLGA_DO_FOCO = 8;
const MARGEM = 16;
/** Quanto esperar o alvo aparecer (a tela pode estar carregando) antes de pular o passo. */
const ESPERA_PADRAO_MS = 2500;

export interface Retangulo {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/**
 * Onde o cartão fica: do lado pedido, ou do oposto, ou de um dos outros dois; se não couber em
 * nenhum, embaixo e no meio da tela. Sem alvo, no meio da tela.
 */
export function posicionar(
  alvo: Retangulo | null,
  cartao: { largura: number; altura: number },
  tela: { largura: number; altura: number },
  lado: Lado = "baixo",
): { x: number; y: number } {
  const meio = {
    x: Math.max(MARGEM, (tela.largura - cartao.largura) / 2),
    y: Math.max(MARGEM, (tela.altura - cartao.altura) / 2),
  };
  if (!alvo) return meio;
  const prender = (v: number, tamanho: number, limite: number) =>
    Math.min(Math.max(v, MARGEM), Math.max(MARGEM, limite - tamanho - MARGEM));
  const afastamento = FOLGA_DO_FOCO + DISTANCIA;
  const xCentro = prender(
    alvo.x + alvo.largura / 2 - cartao.largura / 2,
    cartao.largura,
    tela.largura,
  );
  const yCentro = prender(alvo.y + alvo.altura / 2 - cartao.altura / 2, cartao.altura, tela.altura);
  const tentativas: Record<Lado, () => { x: number; y: number } | null> = {
    direita: () => {
      const x = alvo.x + alvo.largura + afastamento;
      return x + cartao.largura <= tela.largura - MARGEM ? { x, y: yCentro } : null;
    },
    esquerda: () => {
      const x = alvo.x - afastamento - cartao.largura;
      return x >= MARGEM ? { x, y: yCentro } : null;
    },
    baixo: () => {
      const y = alvo.y + alvo.altura + afastamento;
      return y + cartao.altura <= tela.altura - MARGEM ? { x: xCentro, y } : null;
    },
    cima: () => {
      const y = alvo.y - afastamento - cartao.altura;
      return y >= MARGEM ? { x: xCentro, y } : null;
    },
  };
  const oposto: Record<Lado, Lado> = {
    direita: "esquerda",
    esquerda: "direita",
    baixo: "cima",
    cima: "baixo",
  };
  const ordem: Lado[] = [
    lado,
    oposto[lado],
    ...(["baixo", "cima", "direita", "esquerda"] as Lado[]),
  ];
  for (const l of ordem) {
    const p = tentativas[l]();
    if (p) return p;
  }
  return { x: meio.x, y: Math.max(MARGEM, tela.altura - cartao.altura - MARGEM) };
}

/** O pedaço do alvo que aparece na janela (null se está todo fora). */
function medir(el: Element): Retangulo | null {
  const r = el.getBoundingClientRect();
  const x = Math.max(r.left, 0);
  const y = Math.max(r.top, 0);
  const largura = Math.min(r.right, window.innerWidth) - x;
  const altura = Math.min(r.bottom, window.innerHeight) - y;
  if (largura <= 0 || altura <= 0)
    return { x: r.left, y: r.top, largura: r.width, altura: r.height };
  return { x, y, largura, altura };
}

const buscarAlvo = (alvo: string) => document.querySelector(`[data-tutorial="${alvo}"]`);

interface Etapa {
  capitulo: Capitulo;
  passo: Passo;
  /** Posição do capítulo no roteiro desta sessão. */
  indiceCapitulo: number;
  indicePasso: number;
}

interface Sessao {
  modo: "completo" | "capitulo";
  capitulos: Capitulo[];
  etapas: Etapa[];
  indice: number;
  /** Para onde a pessoa estava indo: um alvo que não aparece é pulado nessa direção. */
  sentido: 1 | -1;
}

interface ContextoTutorial {
  /** Sem capítulo, o tutorial completo; com, só o capítulo daquela tela. */
  iniciar: (capituloId?: string) => void;
  ativo: boolean;
}

const Contexto = createContext<ContextoTutorial | null>(null);

/** Fora do casco (entrada, painel) não há tutorial: devolve null. */
export const useTutorial = () => useContext(Contexto);

const jaViu = (tutoriais: { id: string; versao: number }[]) =>
  tutoriais.some((t) => t.id === "console" && t.versao >= VERSAO_TUTORIAL_CONSOLE);

export function ProvedorTutorial({
  children,
  esperaMs = ESPERA_PADRAO_MS,
}: {
  children: ReactNode;
  esperaMs?: number;
}) {
  const { eu, pode, recarregar } = useSessao();
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const abriuSozinho = useRef(false);

  const iniciar = useCallback(
    (capituloId?: string) => {
      const todos = roteiroPara(pode);
      const capitulos = capituloId ? todos.filter((c) => c.id === capituloId) : todos;
      const etapas = capitulos.flatMap((capitulo, indiceCapitulo) =>
        capitulo.passos.map((passo, indicePasso) => ({
          capitulo,
          passo,
          indiceCapitulo,
          indicePasso,
        })),
      );
      if (!etapas.length) return;
      setSessao({
        modo: capituloId ? "capitulo" : "completo",
        capitulos,
        etapas,
        indice: 0,
        sentido: 1,
      });
    },
    [pode],
  );

  // primeiro acesso (ou roteiro novo): abre sozinho, uma vez
  useEffect(() => {
    if (!eu || abriuSozinho.current || jaViu(eu.tutoriais)) return;
    abriuSozinho.current = true;
    iniciar();
  }, [eu, iniciar]);

  // os efeitos (a chamada à API) ficam fora do setState, que o React pode rodar duas vezes
  const encerrar = (pulado: boolean) => {
    if (sessao?.modo === "completo") {
      void cliente
        .chamar(endpoints.marcarTutorial, {
          params: { id: "console" },
          corpo: { versao: VERSAO_TUTORIAL_CONSOLE, pulado },
        })
        .then(recarregar)
        .catch(() => undefined); // sem rede: abre de novo no próximo acesso, sem prejuízo
    }
    setSessao(null);
  };

  const ir = (sentido: 1 | -1) => {
    if (!sessao) return;
    const indice = sessao.indice + sentido;
    if (indice < 0) return;
    if (indice >= sessao.etapas.length) return encerrar(false);
    setSessao({ ...sessao, indice, sentido });
  };

  const valor = useMemo(() => ({ iniciar, ativo: !!sessao }), [iniciar, sessao]);
  return (
    <Contexto.Provider value={valor}>
      {children}
      {sessao && (
        <Veu
          sessao={sessao}
          esperaMs={esperaMs}
          avancar={() => ir(1)}
          voltar={() => ir(-1)}
          pular={() => encerrar(true)}
        />
      )}
    </Contexto.Provider>
  );
}

function Veu({
  sessao,
  esperaMs,
  avancar,
  voltar,
  pular,
}: {
  sessao: Sessao;
  esperaMs: number;
  avancar: () => void;
  voltar: () => void;
  pular: () => void;
}) {
  const etapa = sessao.etapas[sessao.indice]!;
  const { passo, capitulo } = etapa;
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const id = useId();
  const cartaoRef = useRef<HTMLDivElement>(null);
  const principalRef = useRef<HTMLButtonElement>(null);
  const [foco, setFoco] = useState<Retangulo | null>(null);
  /** O alvo deste passo já foi achado (ou o passo não tem alvo). */
  const [pronto, setPronto] = useState(!passo.alvo);
  const [altura, setAltura] = useState(200);
  const [tela, setTela] = useState({ largura: window.innerWidth, altura: window.innerHeight });
  const chave = `${sessao.indice}:${passo.alvo ?? ""}`;

  // abre a tela do capítulo
  useEffect(() => {
    if (capitulo.tela && pathname !== capitulo.tela) void navegar(capitulo.tela);
  }, [capitulo.tela, pathname, navegar]);

  // procura o alvo; se não aparecer a tempo, pula o passo no sentido em que a pessoa ia
  useEffect(() => {
    setFoco(null);
    if (!passo.alvo) {
      setPronto(true);
      return;
    }
    setPronto(false);
    const inicio = Date.now();
    let parar = false;
    const procurar = () => {
      if (parar) return;
      const el = buscarAlvo(passo.alvo!);
      if (el) {
        // um alvo mais alto que a janela aparece a partir do topo; os outros, no meio
        const alto = el.getBoundingClientRect().height > window.innerHeight * 0.6;
        el.scrollIntoView?.({ block: alto ? "start" : "center", inline: "nearest" });
        setFoco(medir(el));
        setPronto(true);
        return;
      }
      if (Date.now() - inicio >= esperaMs) {
        if (sessao.sentido === 1 || sessao.indice === 0) avancar();
        else voltar();
        return;
      }
      setTimeout(procurar, 50);
    };
    procurar();
    return () => {
      parar = true;
    };
    // a chave muda a cada passo; avançar e voltar mudam a cada render e não devem reiniciar a busca
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  // acompanha o alvo quando a janela muda de tamanho, rola ou a tela termina de carregar
  useEffect(() => {
    if (!passo.alvo || !pronto) return;
    const atualizar = () => {
      setTela({ largura: window.innerWidth, altura: window.innerHeight });
      const el = buscarAlvo(passo.alvo!);
      setFoco((antes) => {
        const novo = el ? medir(el) : null;
        const igual =
          antes &&
          novo &&
          antes.x === novo.x &&
          antes.y === novo.y &&
          antes.largura === novo.largura &&
          antes.altura === novo.altura;
        return igual ? antes : novo;
      });
    };
    window.addEventListener("resize", atualizar);
    window.addEventListener("scroll", atualizar, true);
    const intervalo = setInterval(atualizar, 300);
    return () => {
      window.removeEventListener("resize", atualizar);
      window.removeEventListener("scroll", atualizar, true);
      clearInterval(intervalo);
    };
  }, [passo.alvo, pronto]);

  useLayoutEffect(() => {
    if (cartaoRef.current?.offsetHeight) setAltura(cartaoRef.current.offsetHeight);
  }, [chave, pronto]);

  // o foco vai para o botão principal a cada passo, e volta para onde estava ao fechar
  useEffect(() => {
    if (pronto) principalRef.current?.focus();
  }, [chave, pronto]);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    return () => antes?.focus?.();
  }, []);

  // teclado: setas, Esc e o Tab preso no cartão
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        pular();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        avancar();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        voltar();
      } else if (e.key === "Tab" && cartaoRef.current) {
        const focaveis = [...cartaoRef.current.querySelectorAll<HTMLElement>("button")];
        if (!focaveis.length) return;
        const primeiro = focaveis[0]!;
        const ultimo = focaveis[focaveis.length - 1]!;
        const atual = document.activeElement;
        const dentro = cartaoRef.current.contains(atual);
        if (e.shiftKey && (!dentro || atual === primeiro)) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && (!dentro || atual === ultimo)) {
          e.preventDefault();
          primeiro.focus();
        }
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [avancar, voltar, pular]);

  const largura = Math.min(LARGURA_CARTAO, tela.largura - 2 * MARGEM);
  const posicao = posicionar(foco, { largura, altura }, tela, passo.lado);
  const ultimo = sessao.indice === sessao.etapas.length - 1;
  const completo = sessao.modo === "completo";
  const passosDoCapitulo = capitulo.passos.length;

  return (
    <div className="tutorial" data-testid="tutorial">
      <svg className="tutorial-veu" width="100%" height="100%" aria-hidden="true">
        <defs>
          <mask id={`${id}-mascara`}>
            <rect width="100%" height="100%" fill="white" />
            {foco && (
              <rect
                x={foco.x - FOLGA_DO_FOCO}
                y={foco.y - FOLGA_DO_FOCO}
                width={foco.largura + 2 * FOLGA_DO_FOCO}
                height={foco.altura + 2 * FOLGA_DO_FOCO}
                rx={12}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect className="tutorial-sombra" width="100%" height="100%" mask={`url(#${id}-mascara)`} />
      </svg>
      {foco && (
        <div
          className="tutorial-foco"
          style={{
            left: foco.x - FOLGA_DO_FOCO,
            top: foco.y - FOLGA_DO_FOCO,
            width: foco.largura + 2 * FOLGA_DO_FOCO,
            height: foco.altura + 2 * FOLGA_DO_FOCO,
          }}
        />
      )}
      <div
        ref={cartaoRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        aria-describedby={`${id}-texto`}
        className="card tutorial-cartao"
        style={{ left: posicao.x, top: posicao.y, width: largura, opacity: pronto ? 1 : 0 }}
      >
        <span className="t-legenda">
          {completo
            ? `Parte ${etapa.indiceCapitulo + 1} de ${sessao.capitulos.length} · ${capitulo.titulo}`
            : capitulo.titulo}
        </span>
        <h2 className="t-titulo" id={`${id}-titulo`}>
          {passo.titulo}
        </h2>
        <p className="t-corpo-sm" id={`${id}-texto`}>
          {passo.texto}
        </p>
        {passo.dicas && (
          <ul className="t-corpo-sm suave tutorial-dicas">
            {passo.dicas.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
        {passosDoCapitulo > 1 && (
          <div
            className="tutorial-passos"
            aria-label={`Passo ${etapa.indicePasso + 1} de ${passosDoCapitulo}`}
          >
            {capitulo.passos.map((p, i) => (
              <i key={p.titulo + i} className={i <= etapa.indicePasso ? "on" : undefined} />
            ))}
          </div>
        )}
        <div className="topo">
          <button type="button" className="btn btn-suave" onClick={pular}>
            {completo ? "Pular tutorial" : "Fechar"}
          </button>
          <div className="acoes">
            {sessao.indice > 0 && (
              <button type="button" className="btn" onClick={voltar}>
                Voltar
              </button>
            )}
            <button ref={principalRef} type="button" className="btn btn-primario" onClick={avancar}>
              {ultimo ? "Concluir" : "Próximo"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** O "?" ao lado do título: explica só a tela aberta. */
export function BotaoAjuda() {
  const tutorial = useTutorial();
  const { pode } = useSessao();
  const { pathname } = useLocation();
  const capitulo = capituloDaTela(pathname, pode);
  if (!tutorial || !capitulo) return null;
  return (
    <button
      type="button"
      className="btn btn-icone btn-suave"
      aria-label={`Como usar a tela ${capitulo.titulo}`}
      title="Como usar esta tela"
      data-tutorial="ajuda-tela"
      onClick={() => tutorial.iniciar(capitulo.id)}
    >
      ?
    </button>
  );
}
