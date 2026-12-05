// Sistema visual: moderno e claro, legivel em pe e sob luz forte (secao 7).
import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";
import { useWindowDimensions, type ViewStyle } from "react-native";

export type NomeIcone = ComponentProps<typeof Ionicons>["name"];

export const cores = {
  fundo: "#F1F5F9",
  cartao: "#FFFFFF",
  texto: "#0F172A",
  suave: "#64748B",
  borda: "#E2E8F0",
  primaria: "#0E7490",
  primariaEscura: "#155E75",
  primariaClara: "#E0F2FE",
  primariaTexto: "#FFFFFF",
  perigo: "#DC2626",
  perigoFundo: "#FEE2E2",
  sucesso: "#16A34A",
  sucessoFundo: "#DCFCE7",
  aviso: "#D97706",
  avisoFundo: "#FEF3C7",
  info: "#2563EB",
  infoFundo: "#DBEAFE",
  emergencia: "#DC2626",
  neutroFundo: "#F1F5F9",
};

export const espaco = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 };
export const raio = 16;
export const fonte = { pequena: 13, normal: 15, media: 17, grande: 20, titulo: 26 };

export const sombra: ViewStyle = {
  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.05), 0 6px 16px rgba(15, 23, 42, 0.06)",
};
export const sombraForte: ViewStyle = { boxShadow: "0 10px 30px rgba(15, 23, 42, 0.12)" };

/** Identidade de cada area: cor + icone (nao depende so da cor - acessibilidade). */
const AREAS: Record<string, { cor: string; fundo: string; icone: NomeIcone }> = {
  seguranca: { cor: "#2563EB", fundo: "#DBEAFE", icone: "shield-checkmark" },
  manutencao: { cor: "#EA580C", fundo: "#FFEDD5", icone: "construct" },
  limpeza: { cor: "#16A34A", fundo: "#DCFCE7", icone: "sparkles" },
  ti: { cor: "#7C3AED", fundo: "#EDE9FE", icone: "wifi" },
  gestao: { cor: "#334155", fundo: "#E2E8F0", icone: "briefcase" },
  triagem: { cor: "#CA8A04", fundo: "#FEF9C3", icone: "help-buoy" },
};
export const visualArea = (codigo?: string) =>
  AREAS[codigo ?? ""] ?? {
    cor: cores.primaria,
    fundo: cores.primariaClara,
    icone: "grid" as NomeIcone,
  };

/** Icone de cada pedido da botoeira. */
export function iconePedido(pedido: string): NomeIcone {
  if (pedido === "emergencia") return "warning";
  if (pedido.startsWith("ar_")) return "snow";
  if (pedido === "manut_luz") return "bulb";
  if (pedido === "manut_projetor") return "tv";
  if (pedido === "manut_energia") return "flash";
  if (pedido === "manut_porta") return "key";
  if (pedido.startsWith("manut")) return "construct";
  if (pedido === "limpeza") return "sparkles";
  if (pedido === "ti") return "wifi";
  if (pedido === "apoio") return "shield-checkmark";
  return "notifications";
}

/** Layout responsivo: no computador vira painel com menu lateral e grade. */
export function useLayout() {
  const { width } = useWindowDimensions();
  const largo = width >= 900;
  return { largo, colunas: width >= 1350 ? 3 : largo ? 2 : 1, largura: width };
}

export const LARGURA_MAXIMA = 1400;
