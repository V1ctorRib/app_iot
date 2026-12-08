// Regras de tela do app do agente, sem React: o que mostrar na fila, no detalhe e em Meus
// chamados. Os testes (src/logica/*.test.ts) rodam no Node com o Vitest.
import type { ChamadoDto, EuDto } from "@botoeira/contrato";
import type { NomeIcone } from "@botoeira/design-system/nativo";

/** Meta de resposta quando o chamado não trouxe a sua (10 min, a meta padrão das áreas). */
export const META_PADRAO_SEG = 600;

export function segundosEntre(deIso: string, ate: number | string): number {
  const fim = typeof ate === "number" ? ate : new Date(ate).getTime();
  return Math.max(0, Math.floor((fim - new Date(deIso).getTime()) / 1000));
}

/** "40 s", "8 min", "1 h 05", "2 d 3 h". */
export function duracao(seg: number): string {
  const s = Math.max(0, Math.floor(seg));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${String(min % 60).padStart(2, "0")}`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

export type SituacaoMeta = "dentro" | "perto" | "estourou";

/** Dentro até 70% da meta, perto até 100%, estourou depois. */
export function situacaoMeta(esperaSeg: number, metaSeg: number): SituacaoMeta {
  if (esperaSeg > metaSeg) return "estourou";
  return esperaSeg >= metaSeg * 0.7 ? "perto" : "dentro";
}

/** A barra de traços mostra até o dobro da meta, com a marca no meio. */
export function fracaoDaBarra(esperaSeg: number, metaSeg: number): number {
  return Math.max(0, Math.min(1, esperaSeg / (2 * metaSeg)));
}

/** "primeiro pedido hoje" ou "2º pedido hoje" (na sala). */
export function pedidosHojeNaSala(totalHoje: number): string {
  return totalHoje <= 1 ? "primeiro pedido hoje" : `${totalHoje}º pedido hoje`;
}

export const localDaSala = (s: { nome: string; andar: string | null; bloco: string | null }) =>
  [s.nome, s.andar, s.bloco && `bloco ${s.bloco}`].filter(Boolean).join(" · ");

export function saudacao(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function inicioDoDia(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.toISOString();
}

export function iniciais(nome: string) {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** "Carla", "Carla e Marcos", "Carla, Marcos e Joana". */
export function listaHumana(itens: string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/** "da Segurança", "da Limpeza e Manutenção" (os nomes das áreas do Hub são femininos). */
export function daArea(nomes: string[]): string {
  return nomes.length ? `da ${listaHumana(nomes)}` : "da área";
}

export interface ResumoDoDia {
  atendidos: number;
  /** Mediana do tempo até alguém assumir, em segundos (nulo sem dados). */
  respostaMedianaSeg: number | null;
  naMeta: number;
  comMeta: number;
}

/** Os números do topo de Meus chamados, a partir do que a pessoa concluiu hoje. */
export function resumoDoDia(concluidos: ChamadoDto[]): ResumoDoDia {
  const respostas = concluidos
    .filter((c) => c.assumidoEm)
    .map((c) => ({ seg: segundosEntre(c.recebidoEm, c.assumidoEm!), meta: c.metaRespostaSeg }));
  const ordenadas = respostas.map((r) => r.seg).sort((a, b) => a - b);
  const meio = Math.floor(ordenadas.length / 2);
  const mediana = !ordenadas.length
    ? null
    : ordenadas.length % 2
      ? ordenadas[meio]!
      : Math.round((ordenadas[meio - 1]! + ordenadas[meio]!) / 2);
  const comMeta = respostas.filter((r) => r.meta !== null);
  return {
    atendidos: concluidos.length,
    respostaMedianaSeg: mediana,
    naMeta: comMeta.filter((r) => r.seg <= r.meta!).length,
    comMeta: comMeta.length,
  };
}

/** Os pedidos da sala nos últimos dias, contados ("Ar-condicionado: mais frio 3×"). */
export function contarPedidos(
  ultimos: { descricao: string }[],
): { descricao: string; vezes: number }[] {
  const mapa = new Map<string, number>();
  for (const u of ultimos) mapa.set(u.descricao, (mapa.get(u.descricao) ?? 0) + 1);
  return [...mapa.entries()]
    .map(([descricao, vezes]) => ({ descricao, vezes }))
    .sort((a, b) => b.vezes - a.vezes || a.descricao.localeCompare(b.descricao));
}

/** Atalhos ao concluir: viram etiquetas do chamado (o servidor guarda em minúsculas). */
export const ATALHOS_CONCLUIR = ["Resolvido no local", "Precisa de peça", "Sem defeito"] as const;

/** Monta o corpo de "concluir": só manda o que foi preenchido. */
export function corpoConcluir(etiquetas: string[], observacao: string) {
  const obs = observacao.trim();
  return {
    ...(etiquetas.length ? { etiquetas: etiquetas.map((e) => e.toLowerCase()) } : {}),
    ...(obs ? { observacao: obs } : {}),
  };
}

export type Destino = "/login" | "/boas-vindas" | "/fila";

type EuMinimo = Pick<EuDto, "aprovacao" | "perfil" | "areas" | "areaSolicitada" | "permissoes">;

/** O que a tela de boas-vindas mostra; "pronto" quando a pessoa já pode ver a fila. */
export function etapaBoasVindas(
  eu: EuMinimo,
): "questionario" | "aguardando" | "recusado" | "sem_acesso" | "pronto" {
  if (eu.aprovacao === "recusado") return "recusado";
  if (eu.perfil === "agente" && eu.areas.length === 0 && !eu.areaSolicitada) return "questionario";
  if (eu.aprovacao === "pendente") return "aguardando";
  if (!eu.permissoes.includes("chamados.ver")) return "sem_acesso";
  return "pronto";
}

/**
 * Para onde a pessoa vai ao abrir o app. Quem ainda não escolheu a área, quem espera aprovação e
 * quem foi recusado ficam nas boas-vindas; o servidor não deixa ver chamados de qualquer forma.
 */
export function destinoInicial(eu: EuMinimo | null): Destino {
  if (!eu) return "/login";
  return etapaBoasVindas(eu) === "pronto" ? "/fila" : "/boas-vindas";
}

/** Ícone de cada pedido da botoeira (o traço do design system; o texto vem junto, sempre). */
export function iconePedido(pedido: string): NomeIcone {
  if (pedido === "emergencia") return "alerta";
  if (pedido === "apoio") return "escudo";
  if (pedido === "manut_projetor") return "tv";
  if (pedido === "manut_porta") return "chave";
  if (pedido === "ti") return "celular";
  if (pedido === "limpeza") return "alvo";
  if (pedido.startsWith("manut") || pedido.startsWith("ar_")) return "ajustes";
  return "avisos";
}
