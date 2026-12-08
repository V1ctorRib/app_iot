// O roteiro do tutorial do console (ADR-0010): um capítulo por tela, na ordem do menu. Cada
// capítulo e cada passo dizem quais permissões precisam (basta uma); a pessoa só vê o que pode
// abrir. O servidor recusa o resto de qualquer forma: o tutorial só explica.
import type { Permissao } from "@botoeira/contrato";

/**
 * Suba quando o roteiro mudar o bastante para valer mostrar de novo a quem já viu. Quem viu uma
 * versão menor vê o tutorial outra vez no próximo login.
 */
export const VERSAO_TUTORIAL_CONSOLE = 1;

export type Lado = "direita" | "esquerda" | "baixo" | "cima";

export interface Passo {
  /** O elemento com data-tutorial="alvo". Sem alvo, o cartão aparece no meio da tela. */
  alvo?: string;
  titulo: string;
  texto: string;
  dicas?: string[];
  /** De que lado do alvo o cartão prefere ficar. */
  lado?: Lado;
  /** Basta uma. Sem a lista, vale para todos que veem o capítulo. */
  permissoes?: Permissao[];
}

export interface Capitulo {
  id: string;
  titulo: string;
  /** A tela que o capítulo explica: o tutorial abre essa tela, e o "?" dela roda só o capítulo. */
  tela?: string;
  permissoes?: Permissao[];
  passos: Passo[];
}

/** O alvo do item do menu que abre a tela ("/analise/quando" vira "menu-analise-quando"). */
export const alvoDoMenu = (para: string) => `menu${para.replaceAll("/", "-")}`;

export const ROTEIRO: Capitulo[] = [
  {
    id: "boas-vindas",
    titulo: "Boas-vindas",
    passos: [
      {
        titulo: "Bem-vindo ao console da Botoeira",
        texto:
          "Em poucos passos você conhece cada tela. Quando a sala aperta a botoeira, o chamado chega ao celular de quem é da área, e aqui você acompanha tudo em tempo real.",
        dicas: [
          "Use as setas do teclado para avançar e voltar, e Esc para sair.",
          "Dá para rever o tutorial quando quiser, no menu.",
        ],
      },
      {
        alvo: "menu",
        lado: "direita",
        titulo: "O menu mostra o que é seu",
        texto:
          "Operação é o que acontece agora, Análise é o que aconteceu, e Administração são os cadastros. Você só vê as telas que o seu perfil pode abrir.",
      },
    ],
  },
  {
    id: "agora",
    titulo: "Agora",
    tela: "/agora",
    permissoes: ["operacao.ver"],
    passos: [
      {
        alvo: alvoDoMenu("/agora"),
        lado: "direita",
        titulo: "Agora: a operação ao vivo",
        texto:
          "É a tela para deixar aberta. O número ao lado é quantos chamados estão esperando alguém neste momento.",
      },
      {
        alvo: "agora-contadores",
        lado: "baixo",
        titulo: "Os números do momento",
        texto:
          "Quantos esperam, quantos estão a caminho, quantos foram concluídos hoje e se a equipe de alguma área está curta.",
        dicas: ["Em laranja: chamados que já passaram da meta de resposta."],
      },
      {
        alvo: "agora-colunas",
        lado: "cima",
        titulo: "Cada chamado, da botoeira à conclusão",
        texto:
          "Aguardando, a caminho e concluídos. A barra de cada cartão mostra quanto da meta já passou. Uma emergência aparece em vermelho, acima de tudo.",
        dicas: ["O sistema nunca encerra um chamado sozinho: quem atende é que conclui."],
      },
    ],
  },
  {
    id: "salas",
    titulo: "Salas",
    tela: "/salas",
    permissoes: ["operacao.ver"],
    passos: [
      {
        alvo: alvoDoMenu("/salas"),
        lado: "direita",
        titulo: "Salas: a botoeira de cada uma",
        texto:
          "Todas as salas por andar, com a situação de agora: livre, chamando, em atendimento ou com a botoeira offline.",
      },
      {
        alvo: "salas-legenda",
        lado: "baixo",
        titulo: "As cores de cada situação",
        texto:
          "Clique numa sala para ver os últimos chamados dela e quando a botoeira deu sinal pela última vez.",
        dicas: ["Botoeira offline por muito tempo vira um aviso."],
      },
    ],
  },
  {
    id: "avisos",
    titulo: "Avisos",
    tela: "/avisos",
    permissoes: ["avisos.receber"],
    passos: [
      {
        alvo: alvoDoMenu("/avisos"),
        lado: "direita",
        titulo: "Avisos: o que precisa de uma pessoa",
        texto:
          "Pedido sem área para receber, botoeira offline, cadastro novo esperando, chamado passando da meta. Nada some até alguém resolver.",
      },
      {
        alvo: "avisos-filtro",
        lado: "baixo",
        titulo: "Abertos e resolvidos",
        texto:
          "Ao resolver, escreva o que foi feito: fica registrado quem resolveu e quando. Alguns avisos fecham sozinhos quando a situação volta ao normal.",
        permissoes: ["avisos.resolver"],
      },
    ],
  },
  {
    id: "historico",
    titulo: "Histórico",
    tela: "/historico",
    permissoes: ["operacao.ver"],
    passos: [
      {
        alvo: alvoDoMenu("/historico"),
        lado: "direita",
        titulo: "Histórico: todos os chamados",
        texto:
          "Cada chamado com a linha do tempo completa: quando a sala pediu, quem foi, quanto demorou e a observação de quem atendeu.",
      },
      {
        alvo: "historico-filtros",
        lado: "baixo",
        titulo: "Filtre e exporte",
        texto:
          "Por período, área, sala e situação. Salve os filtros que você usa sempre e exporte o resultado em CSV para planilhas.",
      },
    ],
  },
  {
    id: "analise",
    titulo: "Análise",
    tela: "/analise",
    permissoes: ["analise.ver"],
    passos: [
      {
        alvo: alvoDoMenu("/analise"),
        lado: "direita",
        titulo: "Análise: onde estão os gargalos",
        texto:
          "Volume, tempo de resposta e quanto ficou dentro da meta, por área e por dia. Quando e capacidade mostra os horários de pico; Onde e por quê, as salas e os pedidos.",
      },
      {
        alvo: "analise-achados",
        lado: "baixo",
        titulo: "Achados automáticos",
        texto:
          "O sistema compara as semanas e aponta o que mudou, com uma sugestão do que fazer. São regras simples sobre os números, sem adivinhação.",
      },
      {
        titulo: "Nomes só para quem lidera",
        texto:
          "Na análise por pessoa, você vê só a sua equipe. É para organizar escalas, não para ranquear ninguém.",
        permissoes: ["analise.ver_pessoas"],
      },
    ],
  },
  {
    id: "pessoas",
    titulo: "Pessoas",
    tela: "/pessoas",
    permissoes: ["usuarios.gerir", "usuarios.aprovar"],
    passos: [
      {
        alvo: alvoDoMenu("/pessoas"),
        lado: "direita",
        titulo: "Pessoas e aprovações",
        texto:
          "Quem se cadastra pelo app espera a aprovação de um líder da área ou da administração. O número ao lado é quantos estão esperando.",
      },
      {
        alvo: "pessoas-lista",
        lado: "baixo",
        titulo: "Ficha de cada pessoa",
        texto:
          "Convide por link, mude perfil e áreas, gere o link para criar uma senha nova, desbloqueie ou desative. Tudo vai para a auditoria.",
        permissoes: ["usuarios.gerir"],
      },
    ],
  },
  {
    id: "acessos",
    titulo: "Acessos",
    tela: "/acessos",
    permissoes: ["usuarios.gerir"],
    passos: [
      {
        alvo: "acessos-sessoes",
        lado: "baixo",
        titulo: "Acessos e sessões",
        texto:
          "Quem está conectado e em qual aparelho, as senhas erradas e os acessos negados. Encerre a sessão de um celular perdido daqui.",
      },
    ],
  },
  {
    id: "rotas",
    titulo: "Rotas",
    tela: "/rotas",
    permissoes: ["rotas.gerir"],
    passos: [
      {
        alvo: alvoDoMenu("/rotas"),
        lado: "direita",
        titulo: "Rotas: quem recebe cada pedido",
        texto:
          "Cada pedido da botoeira vai para uma área. Uma sala pode ter exceções, e as botoeiras novas aparecem aqui para cadastrar.",
      },
      {
        alvo: "rotas-simulador",
        lado: "cima",
        titulo: "Teste antes de mudar",
        texto:
          "O simulador responde quem receberia um pedido de uma sala, com as mesmas regras do servidor. Use antes de mexer numa rota.",
      },
    ],
  },
  {
    id: "configuracoes",
    titulo: "Configurações",
    tela: "/configuracoes",
    permissoes: ["config.ver"],
    passos: [
      {
        alvo: "config-abas",
        lado: "baixo",
        titulo: "Metas, expediente e regras",
        texto:
          "As metas de resposta de cada área, o expediente, quem recebe no celular, a emergência e por quanto tempo guardar os dados.",
      },
      {
        alvo: "config-abas",
        lado: "baixo",
        titulo: "Toda mudança pede um motivo",
        texto:
          "Ao salvar, escreva o porquê. Se algo der errado, a mudança pode ser desfeita pela Auditoria.",
        permissoes: ["config.gerir"],
      },
    ],
  },
  {
    id: "auditoria",
    titulo: "Auditoria",
    tela: "/auditoria",
    permissoes: ["auditoria.ver"],
    passos: [
      {
        alvo: "auditoria-lista",
        lado: "cima",
        titulo: "Auditoria: quem mudou o quê",
        texto:
          "Toda mudança de cadastro, permissão, rota ou configuração, com o antes e o depois. Ninguém edita nem apaga. Abra uma linha para desfazer.",
      },
    ],
  },
  {
    id: "saude",
    titulo: "Saúde do sistema",
    tela: "/saude",
    permissoes: ["sistema.ver"],
    passos: [
      {
        alvo: alvoDoMenu("/saude"),
        lado: "direita",
        titulo: "Saúde do sistema",
        texto:
          "Broker, banco, notificações e botoeiras. Se os chamados pararam de chegar, comece por aqui.",
      },
    ],
  },
  {
    id: "fim",
    titulo: "Pronto",
    passos: [
      {
        alvo: "painel-tv",
        lado: "direita",
        titulo: "O painel de parede",
        texto:
          "Para a TV da sala da equipe: chamados e situação das áreas, sem nomes de pessoas. A administração gera o código para parear a TV, em Pessoas.",
        permissoes: ["painel.ver"],
      },
      {
        alvo: "rever-tutorial",
        lado: "direita",
        titulo: "Quando quiser, reveja",
        texto:
          "O tutorial completo fica aqui. Em cada tela, o botão de ajuda ao lado do título explica só aquela tela.",
      },
    ],
  },
];

/** Os capítulos e passos que a pessoa pode ver. Capítulo sem nenhum passo sai. */
export function roteiroPara(pode: (p: Permissao) => boolean, roteiro = ROTEIRO): Capitulo[] {
  const permite = (ps?: Permissao[]) => !ps || ps.some(pode);
  return roteiro
    .filter((c) => permite(c.permissoes))
    .map((c) => ({ ...c, passos: c.passos.filter((p) => permite(p.permissoes)) }))
    .filter((c) => c.passos.length > 0);
}

/** O capítulo da tela aberta, para o botão de ajuda do topo. */
export function capituloDaTela(
  caminho: string,
  pode: (p: Permissao) => boolean,
): Capitulo | undefined {
  return roteiroPara(pode).find((c) => c.tela === caminho);
}
