// O roteiro do tutorial do app (ADR-0010): o que o agente precisa saber no primeiro dia. Cada
// capítulo e passo dizem quais permissões pedem (basta uma). O servidor recusa o resto de qualquer
// forma: o tutorial só explica. Só tipos aqui, para o Vitest testar sem o React Native.
import type { Permissao } from "@botoeira/contrato";

/** Suba quando o roteiro mudar o bastante para valer mostrar de novo a quem já viu. */
export const VERSAO_TUTORIAL_APP = 1;

export interface PassoApp {
  /** O elemento marcado com useAlvo(alvo). Sem alvo, o cartão aparece no meio da tela. */
  alvo?: string;
  titulo: string;
  texto: string;
  /** Um exemplo desenhado com os componentes de verdade, para telas que ainda não têm chamado. */
  exemplo?: "chamado" | "emergencia";
  /** O passo final que oferece testar o alarme deste celular. */
  acao?: "testar-alarme";
  permissoes?: Permissao[];
  /** Só no APK (o navegador não toca alarme com a tela bloqueada) ou só na web. */
  plataforma?: "nativo" | "web";
}

export interface CapituloApp {
  id: string;
  titulo: string;
  /** A aba que o capítulo explica: o tutorial abre essa aba antes. */
  tela?: "/fila" | "/perfil";
  permissoes?: Permissao[];
  passos: PassoApp[];
}

export const ROTEIRO_APP: CapituloApp[] = [
  {
    id: "inicio",
    titulo: "Boas-vindas",
    passos: [
      {
        titulo: "Bem-vindo à Botoeira",
        texto:
          "Quando alguém aperta a botoeira de uma sala, o chamado chega aqui, só para quem é da área. Em um minuto você aprende o caminho todo.",
      },
    ],
  },
  {
    id: "fila",
    titulo: "A fila",
    tela: "/fila",
    passos: [
      {
        alvo: "fila-servico",
        titulo: "Em serviço",
        texto:
          "Com o selo verde, o celular avisa dos chamados da sua área. Fora de serviço, os chamados continuam na fila, mas o celular só toca na emergência, e só se ninguém da área estiver em serviço.",
        permissoes: ["turnos.registrar"],
      },
      {
        alvo: "fila-abas",
        titulo: "Abertos, Meus e Hoje",
        texto:
          "Abertos são os que esperam alguém, do mais antigo para o mais novo. Meus são os que você assumiu. Hoje são os concluídos do dia.",
      },
      {
        alvo: "fila-console",
        titulo: "A gestão fica no console",
        texto:
          "Você vê a fila de todas as suas áreas aqui. Avisos, análise e cadastros ficam no console, pelo navegador do computador.",
        permissoes: ["operacao.ver"],
      },
    ],
  },
  {
    id: "atender",
    titulo: "Atender",
    permissoes: ["chamados.atender"],
    passos: [
      {
        exemplo: "chamado",
        titulo: "Toque em A caminho",
        texto:
          "A tela da botoeira na sala mostra que alguém está indo. A barra mostra quanto da meta de resposta já passou.",
      },
      {
        titulo: "Chegou e resolveu? Conclua",
        texto:
          "Abra o chamado e toque em Concluir. Dá para escolher um atalho e escrever uma observação. Se não for com a sua área, transfira e diga o motivo.",
      },
    ],
  },
  {
    id: "emergencia",
    titulo: "Emergência",
    passos: [
      {
        exemplo: "emergencia",
        titulo: "Emergência toca até alguém assumir",
        texto:
          "O celular toca um alarme e vibra, mesmo no silencioso, e a faixa vermelha fica no topo da fila até alguém tocar em A caminho.",
      },
    ],
  },
  {
    id: "perfil",
    titulo: "Seu perfil",
    tela: "/perfil",
    passos: [
      {
        alvo: "perfil-avisos",
        titulo: "Som, vibração e testes",
        texto:
          "Aqui você liga e desliga o som dos chamados comuns. A emergência sempre toca. Também dá para mudar a aparência, ver onde a conta está aberta e rever este tutorial.",
      },
    ],
  },
  {
    id: "fim",
    titulo: "Pronto",
    passos: [
      {
        acao: "testar-alarme",
        titulo: "Teste o alarme agora",
        texto:
          "Vale conferir se este celular toca de verdade. Se o Android pedir, permita as notificações da Botoeira.",
        permissoes: ["chamados.atender"],
        plataforma: "nativo",
      },
      {
        titulo: "Tudo pronto",
        texto:
          "Para receber emergências com o celular bloqueado, instale o app no Android. Quando quiser, reveja este tutorial no Perfil.",
        plataforma: "web",
      },
    ],
  },
];

/** Os capítulos e passos para quem tem essas permissões, neste tipo de aparelho. */
export function roteiroAppPara(
  pode: (p: Permissao) => boolean,
  nativo: boolean,
  roteiro = ROTEIRO_APP,
): CapituloApp[] {
  const permite = (ps?: Permissao[]) => !ps || ps.some(pode);
  const nestaPlataforma = (p: PassoApp) => !p.plataforma || (p.plataforma === "nativo") === nativo;
  return roteiro
    .filter((c) => permite(c.permissoes))
    .map((c) => ({
      ...c,
      passos: c.passos.filter((p) => permite(p.permissoes) && nestaPlataforma(p)),
    }))
    .filter((c) => c.passos.length > 0);
}

/** Abre sozinho para quem ainda não viu esta versão (ou uma maior). */
export const jaViuOApp = (tutoriais: { id: string; versao: number }[]) =>
  tutoriais.some((t) => t.id === "app" && t.versao >= VERSAO_TUTORIAL_APP);
