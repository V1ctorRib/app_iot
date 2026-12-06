// Estilos de texto da Base Nuvem no React Native. No celular cada peso da Figtree é um arquivo (e
// uma família) separado, então o peso vira o nome da família, e não fontWeight. Módulo puro:
// nada de react-native aqui, para os testes rodarem no Node.
import { texto, type EstiloTexto } from "@botoeira/design-system/nativo";

export type Peso = 400 | 500 | 600 | 700;

/** Nome com que cada arquivo de fonte é carregado (useFonts) e usado no fontFamily. */
export const FAMILIAS = {
  400: "Figtree_400Regular",
  500: "Figtree_500Medium",
  600: "Figtree_600SemiBold",
  700: "Figtree_700Bold",
  mono: "JetBrainsMono_400Regular",
  monoMedio: "JetBrainsMono_500Medium",
} as const;

const PESOS: Peso[] = [400, 500, 600, 700];

/** O peso carregado mais próximo do pedido. */
export function pesoMaisProximo(peso: number): Peso {
  return PESOS.reduce((a, b) => (Math.abs(b - peso) < Math.abs(a - peso) ? b : a));
}

/** "-0.02em" vira pixels no tamanho dado; "normal" vira 0. */
export function espacamento(valor: string, tamanho: number): number {
  const m = /^(-?\d*\.?\d+)em$/.exec(valor.trim());
  return m ? Math.round(Number(m[1]) * tamanho * 100) / 100 : 0;
}

export interface EstiloDeTexto {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  fontVariant?: "tabular-nums"[];
}

/** Estilo pronto para o <Text>: tamanho, altura e espaçamento do token, família pelo peso. */
export function estiloTexto(
  nome: EstiloTexto,
  opcoes: { peso?: number; mono?: boolean; numeros?: boolean } = {},
): EstiloDeTexto {
  const t = texto[nome];
  const peso = pesoMaisProximo(opcoes.peso ?? t.peso);
  const mono = opcoes.mono || t.familia === "mono";
  const fontFamily = mono ? (peso >= 500 ? FAMILIAS.monoMedio : FAMILIAS.mono) : FAMILIAS[peso];
  const tabular = opcoes.numeros || nome.startsWith("number");
  return {
    fontFamily,
    fontSize: t.tamanho,
    lineHeight: t.altura,
    letterSpacing: espacamento(t.espacamento, t.tamanho),
    ...(tabular ? { fontVariant: ["tabular-nums"] } : {}),
  };
}
