// O motor do tutorial do app (ADR-0010): escurece a tela, recorta um buraco no elemento explicado
// (máscara do react-native-svg) e mostra um cartão acima ou abaixo dele. Abre sozinho no primeiro
// acesso; depois, pelo "Rever tutorial" do Perfil e pelo botão de ajuda da fila e do chamado.
// Quem viu ou pulou fica registrado no servidor, por pessoa: vale no APK e no navegador.
import type { ChamadoDto } from "@botoeira/contrato";
import { endpoints } from "@botoeira/contrato";
import { usePathname, useRouter } from "expo-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Mask, Rect } from "react-native-svg";
import { api } from "../api/cliente";
import { CartaoAberto, FaixaEmergencia } from "../componentes/chamados";
import { testarAviso } from "../notificacoes/teste";
import { useSessao } from "../sessao/SessaoContext";
import { Banner, Botao, Card, T } from "../ui/componentes";
import { useTema } from "../ui/tema";
import {
  jaViuOApp,
  roteiroAppPara,
  VERSAO_TUTORIAL_APP,
  type CapituloApp,
  type PassoApp,
} from "./roteiro";

const FOLGA = 8;
const DISTANCIA = 14;
const MARGEM = 16;
const ESPERA_MS = 2500;
/** O véu é sempre escuro, nos dois temas (como a gaveta do console). */
const VEU = "rgb(15, 8, 22)";

/** O que o tutorial precisa de um alvo: medir onde ele está na janela. */
interface ElementoAlvo {
  measureInWindow: (
    callback: (x: number, y: number, largura: number, altura: number) => void,
  ) => void;
}

interface Retangulo {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

interface Etapa {
  capitulo: CapituloApp;
  passo: PassoApp;
  indicePasso: number;
}

interface Sessao {
  modo: "completo" | "capitulo";
  etapas: Etapa[];
  indice: number;
  sentido: 1 | -1;
}

interface ContextoTutorial {
  iniciar: (capituloId?: string) => void;
  ativo: boolean;
  registrar: (alvo: string, v: ElementoAlvo | null) => void;
}

const Contexto = createContext<ContextoTutorial | null>(null);

export const useTutorial = () => useContext(Contexto);

/** Marca um elemento como alvo do tutorial: ponha o ref numa View (com collapsable={false}). */
export function useAlvo(alvo: string) {
  const registrar = useContext(Contexto)?.registrar;
  return useCallback(
    (v: ElementoAlvo | null) => {
      registrar?.(alvo, v);
    },
    [registrar, alvo],
  );
}

const medir = (v: ElementoAlvo) =>
  new Promise<Retangulo | null>((ok) => {
    try {
      v.measureInWindow((x, y, largura, altura) =>
        ok(largura > 0 && altura > 0 ? { x, y, largura, altura } : null),
      );
    } catch {
      ok(null);
    }
  });

export function ProvedorTutorial({ children }: { children: ReactNode }) {
  const { eu, pode, recarregarEu } = useSessao();
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const alvos = useRef(new Map<string, ElementoAlvo>());
  const abriuSozinho = useRef(false);
  const nativo = Platform.OS !== "web";

  const iniciar = useCallback(
    (capituloId?: string) => {
      const todos = roteiroAppPara(pode, nativo);
      const capitulos = capituloId ? todos.filter((c) => c.id === capituloId) : todos;
      const etapas = capitulos.flatMap((capitulo) =>
        capitulo.passos.map((passo, indicePasso) => ({ capitulo, passo, indicePasso })),
      );
      if (etapas.length)
        setSessao({ modo: capituloId ? "capitulo" : "completo", etapas, indice: 0, sentido: 1 });
    },
    [pode, nativo],
  );

  // primeiro acesso (ou roteiro novo): abre sozinho, uma vez
  useEffect(() => {
    if (!eu || abriuSozinho.current || !pode("chamados.ver") || jaViuOApp(eu.tutoriais)) return;
    abriuSozinho.current = true;
    iniciar();
  }, [eu, pode, iniciar]);

  const registrar = useCallback((alvo: string, v: ElementoAlvo | null) => {
    if (v) alvos.current.set(alvo, v);
    else alvos.current.delete(alvo);
  }, []);

  const encerrar = (pulado: boolean) => {
    if (sessao?.modo === "completo") {
      void api
        .chamar(endpoints.marcarTutorial, {
          params: { id: "app" },
          corpo: { versao: VERSAO_TUTORIAL_APP, pulado },
        })
        .then(() => recarregarEu())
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

  const valor = useMemo(
    () => ({ iniciar, ativo: !!sessao, registrar }),
    [iniciar, sessao, registrar],
  );
  return (
    <Contexto.Provider value={valor}>
      {children}
      {sessao && (
        <Veu
          sessao={sessao}
          alvos={alvos.current}
          avancar={() => ir(1)}
          voltar={() => ir(-1)}
          pular={() => encerrar(true)}
          concluir={() => encerrar(false)}
        />
      )}
    </Contexto.Provider>
  );
}

function Veu({
  sessao,
  alvos,
  avancar,
  voltar,
  pular,
  concluir,
}: {
  sessao: Sessao;
  alvos: Map<string, ElementoAlvo>;
  avancar: () => void;
  voltar: () => void;
  pular: () => void;
  concluir: () => void;
}) {
  const { c } = useTema();
  const router = useRouter();
  const caminho = usePathname();
  const margens = useSafeAreaInsets();
  const etapa = sessao.etapas[sessao.indice]!;
  const { passo, capitulo } = etapa;
  const [tela, setTela] = useState({ largura: 0, altura: 0 });
  const [foco, setFoco] = useState<Retangulo | null>(null);
  const [pronto, setPronto] = useState(!passo.alvo);
  const [alturaCartao, setAlturaCartao] = useState(0);
  const [teste, setTeste] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const [testando, setTestando] = useState(false);
  const chave = `${sessao.indice}:${passo.alvo ?? ""}`;

  // abre a aba do capítulo
  useEffect(() => {
    if (capitulo.tela && caminho !== capitulo.tela) router.navigate(capitulo.tela);
  }, [capitulo.tela, caminho, router]);

  // procura o alvo; se não aparecer a tempo, pula o passo no sentido em que a pessoa ia
  useEffect(() => {
    setFoco(null);
    setTeste(null);
    if (!passo.alvo) {
      setPronto(true);
      return;
    }
    setPronto(false);
    const inicio = Date.now();
    let parar = false;
    const procurar = async () => {
      const v = alvos.get(passo.alvo!);
      const r = v ? await medir(v) : null;
      if (parar) return;
      if (r) {
        setFoco(r);
        setPronto(true);
      } else if (Date.now() - inicio >= ESPERA_MS) {
        if (sessao.sentido === 1 || sessao.indice === 0) avancar();
        else voltar();
      } else setTimeout(() => void procurar(), 100);
    };
    // espera a aba abrir e a tela assentar antes de medir
    const t = setTimeout(() => void procurar(), 250);
    return () => {
      parar = true;
      clearTimeout(t);
    };
    // a chave muda a cada passo; avançar e voltar mudam a cada render e não devem reiniciar a busca
  }, [chave]);

  const largura = Math.min(tela.largura - 2 * MARGEM, 440);
  const esquerda = Math.max(MARGEM, (tela.largura - largura) / 2);
  const topo = (() => {
    const h = alturaCartao || 240;
    if (!foco) return Math.max(margens.top + MARGEM, (tela.altura - h) / 2);
    const abaixo = foco.y + foco.altura + FOLGA + DISTANCIA;
    if (abaixo + h <= tela.altura - margens.bottom - MARGEM) return abaixo;
    const acima = foco.y - FOLGA - DISTANCIA - h;
    if (acima >= margens.top + MARGEM) return acima;
    return tela.altura - margens.bottom - MARGEM - h;
  })();

  const ultimo = sessao.indice === sessao.etapas.length - 1;
  const completo = sessao.modo === "completo";
  const total = capitulo.passos.length;

  async function testarAlarme() {
    setTestando(true);
    try {
      setTeste(await testarAviso(true));
    } finally {
      setTestando(false);
    }
  }

  return (
    <Modal
      transparent
      visible
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={pular}
    >
      <View
        style={{ flex: 1 }}
        onLayout={(e) =>
          setTela({ largura: e.nativeEvent.layout.width, altura: e.nativeEvent.layout.height })
        }
      >
        {tela.largura > 0 && (
          <Svg width={tela.largura} height={tela.altura} style={StyleSheet.absoluteFill}>
            <Defs>
              <Mask
                id="tutorial-buraco"
                x={0}
                y={0}
                width={tela.largura}
                height={tela.altura}
                maskUnits="userSpaceOnUse"
              >
                <Rect x={0} y={0} width={tela.largura} height={tela.altura} fill="white" />
                {foco && (
                  <Rect
                    x={foco.x - FOLGA}
                    y={foco.y - FOLGA}
                    width={foco.largura + 2 * FOLGA}
                    height={foco.altura + 2 * FOLGA}
                    rx={12}
                    fill="black"
                  />
                )}
              </Mask>
            </Defs>
            <Rect
              x={0}
              y={0}
              width={tela.largura}
              height={tela.altura}
              fill={VEU}
              fillOpacity={0.6}
              mask="url(#tutorial-buraco)"
            />
          </Svg>
        )}
        {/* o véu segura os toques: durante o tutorial, nada atrás dele responde */}
        <Pressable
          style={StyleSheet.absoluteFill}
          accessible={false}
          importantForAccessibility="no"
          onPress={() => undefined}
        />
        {foco && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: foco.x - FOLGA,
              top: foco.y - FOLGA,
              width: foco.largura + 2 * FOLGA,
              height: foco.altura + 2 * FOLGA,
              borderRadius: 12,
              borderWidth: 2,
              borderColor: c.surface,
            }}
          />
        )}
        {tela.largura > 0 && (
          <View
            role="dialog"
            aria-modal
            accessibilityLabel={passo.titulo}
            accessibilityViewIsModal
            onLayout={(e) => setAlturaCartao(e.nativeEvent.layout.height)}
            style={{
              position: "absolute",
              left: esquerda,
              top: topo,
              width: largura,
              opacity: pronto ? 1 : 0,
            }}
          >
            <Card estilo={{ padding: 16, gap: 10, boxShadow: "0 24px 64px rgba(15, 8, 22, 0.25)" }}>
              <T v="caption" cor="inkMuted">
                {total > 1
                  ? `${capitulo.titulo} · ${etapa.indicePasso + 1} de ${total}`
                  : capitulo.titulo}
              </T>
              {passo.exemplo && <Exemplo tipo={passo.exemplo} />}
              <T v="titleSm" accessibilityRole="header">
                {passo.titulo}
              </T>
              <T v="bodySm" cor="inkMuted">
                {passo.texto}
              </T>
              {passo.acao === "testar-alarme" && (
                <>
                  <Banner tipo={teste?.ok ? "sucesso" : "aviso"} texto={teste?.mensagem} />
                  {!teste?.ok && (
                    <Botao
                      titulo="Testar o alarme"
                      icone="som"
                      variante="emergencia"
                      carregando={testando}
                      aoTocar={() => void testarAlarme()}
                    />
                  )}
                </>
              )}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
                {passo.acao === "testar-alarme" && !teste?.ok ? (
                  <Botao titulo="Agora não" variante="suave" aoTocar={concluir} />
                ) : (
                  <Botao
                    titulo={completo ? "Pular" : "Fechar"}
                    variante="suave"
                    rotulo={completo ? "Pular o tutorial" : "Fechar a ajuda"}
                    aoTocar={pular}
                  />
                )}
                <View style={{ flex: 1 }} />
                {sessao.indice > 0 && <Botao titulo="Voltar" aoTocar={voltar} />}
                {!(passo.acao === "testar-alarme" && !teste?.ok) && (
                  <Botao
                    titulo={ultimo ? "Concluir" : "Próximo"}
                    variante="primario"
                    aoTocar={avancar}
                  />
                )}
              </View>
            </Card>
          </View>
        )}
      </View>
    </Modal>
  );
}

/** Um chamado de mentira, desenhado com os componentes da fila, para explicar antes do primeiro. */
function exemploDeChamado(emergencia: boolean): ChamadoDto {
  const recebido = new Date(Date.now() - (emergencia ? 40 : 4 * 60) * 1000).toISOString();
  return {
    id: "exemplo",
    origemId: "exemplo",
    sala: {
      id: "exemplo",
      codigo: "sala-12",
      nome: "Sala 12",
      andar: "1º andar",
      bloco: "A",
    },
    pedido: emergencia ? "emergencia" : "limpeza",
    descricao: emergencia ? "Emergência" : "Limpeza",
    prioridade: emergencia ? "alta" : "normal",
    status: "aguardando",
    tentativas: 1,
    horaBotoeira: null,
    semRota: false,
    areas: [],
    recebidoEm: recebido,
    assumidoPor: null,
    assumidoEm: null,
    concluidoEm: null,
    canceladoEm: null,
    botoeiraDesvinculadaEm: null,
    metaRespostaSeg: emergencia ? 300 : 600,
    metaAtendimentoSeg: null,
    escalonamentoEtapa: null,
    observacao: null,
    etiquetas: [],
  };
}

function Exemplo({ tipo }: { tipo: "chamado" | "emergencia" }) {
  const agora = Date.now();
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={
        tipo === "chamado" ? "Exemplo de chamado aberto" : "Exemplo de faixa de emergência"
      }
    >
      {tipo === "chamado" ? (
        <CartaoAberto
          c={exemploDeChamado(false)}
          agora={agora}
          aoTocar={() => undefined}
          aCaminho={() => undefined}
        />
      ) : (
        <FaixaEmergencia c={exemploDeChamado(true)} agora={agora} aoTocar={() => undefined} />
      )}
    </View>
  );
}

/** O botão de ajuda do topo de uma tela: roda só o capítulo dela. */
export function BotaoAjuda({ capitulo, titulo }: { capitulo: string; titulo: string }) {
  const tutorial = useTutorial();
  if (!tutorial) return null;
  return (
    <Botao
      titulo="Ajuda"
      rotulo={`Como usar: ${titulo}`}
      soIcone
      icone="info"
      variante="suave"
      aoTocar={() => tutorial.iniciar(capitulo)}
    />
  );
}

/** Para as telas que mostram algo só depois do tutorial (a faixa do alarme). */
export const useTutorialAtivo = () => !!useTutorial()?.ativo;

export type { CapituloApp };
