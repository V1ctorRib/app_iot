// Formatação para a tela, em português e no fuso de quem usa o console.

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

/** 45 s, 4 min, 1 h 20, 3 d. */
export function duracao(seg: number | null | undefined): string {
  if (seg === null || seg === undefined) return "—";
  const s = Math.max(0, Math.round(seg));
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  if (h < 24) return resto ? `${h} h ${String(resto).padStart(2, "0")}` : `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} ${plural(d, "dia", "dias")}`;
}

/** Segundos entre um instante e agora. */
export const segundosDesde = (iso: string, agora = Date.now()) =>
  Math.max(0, (agora - new Date(iso).getTime()) / 1000);

/** "há 3 min", "agora". */
export function ha(iso: string | null | undefined, agora = Date.now()): string {
  if (!iso) return "—";
  const s = segundosDesde(iso, agora);
  return s < 45 ? "agora" : `há ${duracao(s)}`;
}

const fmtHora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const fmtData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const fmtDataHora = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export const hora = (iso: string | null | undefined) => (iso ? fmtHora.format(new Date(iso)) : "—");
export const data = (iso: string | null | undefined) => (iso ? fmtData.format(new Date(iso)) : "—");
export const dataHora = (iso: string | null | undefined) =>
  iso ? fmtDataHora.format(new Date(iso)).replace(",", "") : "—";

/** "Sala 03 · Térreo". */
export const nomeSala = (s: { nome: string; andar?: string | null; bloco?: string | null }) =>
  [s.nome, s.andar, s.bloco && `Bloco ${s.bloco}`].filter(Boolean).join(" · ");

export const numero = (n: number | null | undefined, casas = 0) =>
  n === null || n === undefined
    ? "—"
    : n.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: 0 });

/** A API manda porcentagens de 0 a 100: 73,4 → "73%". */
export const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : `${Math.round(v)}%`;

export const contagem = (n: number, um: string, varios: string) =>
  `${numero(n)} ${plural(n, um, varios)}`;

/** Data local (YYYY-MM-DD) para os campos de data. */
export function diaLocal(d: Date) {
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export const STATUS: Record<string, string> = {
  aguardando: "Aguardando",
  a_caminho: "A caminho",
  atendido: "Concluído",
  cancelado: "Cancelado",
};

export const PERFIS: Record<string, string> = {
  agente: "Agente",
  lider: "Líder de área",
  gestor: "Gestor",
  administrador: "Administrador",
  painel: "Painel",
};
