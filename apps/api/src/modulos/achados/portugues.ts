// Pequenas funcoes de portugues para as frases dos achados (ADR-0008). Puras e testadas: a frase
// final de cada regra tem teste de texto exato.

/** "1 pessoa", "2 pessoas"; o plural padrao acrescenta "s". */
export const plural = (n: number, singular: string, pluralForma = `${singular}s`) =>
  `${formatarNumero(n)} ${n === 1 ? singular : pluralForma}`;

/** "1 vez", "3 vezes". */
export const vezes = (n: number) => plural(n, "vez", "vezes");

/** "a", "a e b", "a, b e c". */
export function lista(itens: readonly string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

const DIAS_PLURAL = [
  "",
  "segundas",
  "terças",
  "quartas",
  "quintas",
  "sextas",
  "sábados",
  "domingos",
];

/** Dias da semana ISO (1 = segunda): [2, 4] -> "terças e quintas"; os 5 uteis -> "dias úteis". */
export function listaDias(dias: readonly number[]): string {
  const ordenados = [...new Set(dias)].sort((a, b) => a - b);
  if (ordenados.length === 7) return "todos os dias";
  if (ordenados.join() === "1,2,3,4,5") return "dias úteis";
  if (ordenados.join() === "6,7") return "fins de semana";
  return lista(ordenados.map((d) => DIAS_PLURAL[d]!));
}

/** (14, 16) -> "das 14h às 16h"; (0, 2) -> "da 0h às 2h"; ate 24 -> "à meia-noite". */
export function faixaHoras(de: number, ate: number): string {
  const inicio = de === 0 ? "da 0h" : de === 1 ? "da 1h" : `das ${de}h`;
  const fim = ate === 24 || ate === 0 ? "à meia-noite" : ate === 1 ? "à 1h" : `às ${ate}h`;
  return `${inicio} ${fim}`;
}

/** 45 -> "45 s"; 1080 -> "18 min"; 5400 -> "1 h 30"; 7200 -> "2 h". */
export function duracao(segundos: number): string {
  const s = Math.round(segundos);
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${String(resto).padStart(2, "0")}` : `${h} h`;
}

/** 1.5 -> "1,5"; 2 -> "2". */
export function formatarNumero(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",").replace(/,0$/, "");
}

/** Quantas vezes a meta: 1.8 -> "quase 2×"; 2.1 -> "2×"; 1.5 -> "1,5×"; 3.4 -> "3,5×". */
export function fator(x: number): string {
  const inteiro = Math.round(x);
  if (inteiro > x && inteiro - x <= 0.25 && inteiro >= 2) return `quase ${inteiro}×`;
  const meio = Math.round(x * 2) / 2;
  return `${formatarNumero(meio)}×`;
}

/** 25 -> "1 em cada 4"; 40 -> "4 em cada 10". */
export function proporcao(pct: number): string {
  const umEmCada = Math.round(100 / pct);
  if (umEmCada >= 2 && Math.abs(100 / umEmCada - pct) <= 2) return `1 em cada ${umEmCada}`;
  return `${Math.round(pct / 10)} em cada 10`;
}

/** Mediana de uma lista de numeros (nulo se vazia). */
export function mediana(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
}
