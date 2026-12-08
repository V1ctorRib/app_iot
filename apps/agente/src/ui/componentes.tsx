// Componentes da Base Nuvem para o React Native, no desenho do protótipo (ag-*.dc.html): os mesmos
// nomes e regras do console (Botao, Chip, Ponto, Card, Painel, Caixa, Tracos...), com as cores do
// tema e o texto em Figtree.
import {
  tracos,
  type EstiloTexto,
  type NomeCor,
  type NomeIcone,
} from "@botoeira/design-system/nativo";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { estiloTexto, type Peso } from "../logica/texto";
import { iniciais } from "../logica/chamados";
import { BRANCO, useTema } from "./tema";

export type { NomeIcone };
export type Cor = "azul" | "verde" | "laranja" | "vermelho" | "roxo" | "rosa" | "cinza" | "tinta";

const FORTE: Record<Cor, NomeCor> = {
  azul: "blue",
  verde: "green",
  laranja: "orange",
  vermelho: "red",
  roxo: "purple",
  rosa: "pink",
  cinza: "lineStrong",
  tinta: "ink",
};
const SUAVE: Record<Cor, [NomeCor, NomeCor]> = {
  azul: ["blueSoft", "blueInk"],
  verde: ["greenSoft", "greenInk"],
  laranja: ["orangeSoft", "orangeInk"],
  vermelho: ["redSoft", "redInk"],
  roxo: ["purpleSoft", "purpleInk"],
  rosa: ["pinkSoft", "pinkInk"],
  cinza: ["panelStrong", "ink"],
  tinta: ["ink", "onInk"],
};

export const SOMBRA: ViewStyle = { boxShadow: "0 1px 2px rgba(15, 8, 22, 0.06)" };

// ---- Texto e ícone ----

export function T({
  v = "body",
  peso,
  mono,
  numeros,
  cor = "ink",
  style,
  ...resto
}: TextProps & {
  v?: EstiloTexto;
  peso?: Peso;
  mono?: boolean;
  numeros?: boolean;
  /** Um nome da paleta ou uma cor pronta. */
  cor?: NomeCor | (string & {});
}) {
  const { c } = useTema();
  const corFinal = cor in c ? c[cor as NomeCor] : cor;
  return (
    <Text
      style={[estiloTexto(v, { peso, mono, numeros }) as TextStyle, { color: corFinal }, style]}
      {...resto}
    />
  );
}

export function Icone({
  nome,
  tamanho = 20,
  cor,
  espessura = 1.5,
}: {
  nome: NomeIcone;
  tamanho?: number;
  cor?: string;
  espessura?: number;
}) {
  const { c } = useTema();
  const traco = cor ?? c.ink;
  return (
    <Svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke={traco}
      strokeWidth={espessura}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {tracos(nome).map((t, i) =>
        t.tipo === "path" ? (
          <Path key={i} d={t.d} />
        ) : t.tipo === "rect" ? (
          <Rect key={i} x={t.x} y={t.y} width={t.w} height={t.h} rx={t.r} />
        ) : (
          <Circle key={i} cx={t.cx} cy={t.cy} r={t.r} />
        ),
      )}
    </Svg>
  );
}

// ---- Botão ----

export type VarianteBotao = "padrao" | "primario" | "suave" | "perigo" | "emergencia" | "fantasma";

export function Botao(p: {
  titulo: string;
  aoTocar: () => void;
  variante?: VarianteBotao;
  grande?: boolean;
  altura?: number;
  icone?: NomeIcone;
  soIcone?: boolean;
  carregando?: boolean;
  desabilitado?: boolean;
  /** Rótulo para leitor de tela, quando o título não basta. */
  rotulo?: string;
  selecionado?: boolean;
  estilo?: StyleProp<ViewStyle>;
}) {
  const { c } = useTema();
  const v = p.variante ?? "padrao";
  const [fundo, borda, texto] = {
    padrao: [c.surface, c.line, c.ink],
    primario: [c.ink, c.ink, c.onInk],
    suave: [c.panelStrong, "transparent", c.ink],
    perigo: [c.redSoft, "transparent", c.redInk],
    emergencia: [c.red, c.red, BRANCO],
    fantasma: ["transparent", "transparent", c.ink],
  }[v];
  const off = p.desabilitado || p.carregando;
  const altura = p.altura ?? (p.grande ? 52 : 44);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={p.rotulo ?? p.titulo}
      accessibilityState={{ disabled: !!off, busy: !!p.carregando, selected: p.selecionado }}
      disabled={off}
      onPress={p.aoTocar}
      style={({ pressed }) => [
        {
          height: altura,
          minWidth: p.soIcone ? altura : undefined,
          paddingHorizontal: p.soIcone ? 0 : 14,
          borderRadius: p.grande ? 14 : 10,
          borderWidth: 1,
          borderColor: borda,
          backgroundColor: fundo,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          opacity: off ? 0.5 : pressed ? 0.82 : 1,
        },
        p.estilo,
      ]}
    >
      {p.carregando ? (
        <ActivityIndicator color={texto} />
      ) : (
        <>
          {p.icone && <Icone nome={p.icone} tamanho={18} cor={texto} />}
          {!p.soIcone && (
            <T v="button" cor={texto} style={p.grande ? { fontSize: 15, lineHeight: 20 } : null}>
              {p.titulo}
            </T>
          )}
        </>
      )}
    </Pressable>
  );
}

// ---- Marcadores ----

export function Ponto({ cor, tamanho = 8 }: { cor: Cor; tamanho?: number }) {
  const { c } = useTema();
  return (
    <View
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 4,
        backgroundColor: c[FORTE[cor]],
      }}
    />
  );
}

export function Chip({
  texto,
  cor = "cinza",
  ponto,
  icone,
  forte,
  estilo,
}: {
  texto: string;
  cor?: Cor;
  /** Quadradinho de situação antes do texto. */
  ponto?: boolean;
  icone?: NomeIcone;
  /** Fundo na cor cheia (a emergência). */
  forte?: boolean;
  estilo?: StyleProp<ViewStyle>;
}) {
  const { c } = useTema();
  const [fundo, tinta] = forte ? [c[FORTE[cor]], BRANCO] : [c[SUAVE[cor][0]], c[SUAVE[cor][1]]];
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 6,
          backgroundColor: fundo,
          alignSelf: "flex-start",
        },
        estilo,
      ]}
    >
      {ponto && <Ponto cor={cor} />}
      {icone && <Icone nome={icone} tamanho={14} cor={tinta} />}
      <T v="caption" cor={tinta} style={{ lineHeight: 18 }}>
        {texto}
      </T>
    </View>
  );
}

export function Contador({ valor, tinta }: { valor: number; tinta?: boolean }) {
  const { c } = useTema();
  return (
    <View
      style={{
        minWidth: 20,
        height: 20,
        paddingHorizontal: 6,
        borderRadius: 6,
        backgroundColor: tinta ? c.ink : c.panelStrong,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T v="label" numeros cor={tinta ? "onInk" : "ink"}>
        {valor}
      </T>
    </View>
  );
}

// ---- Superfícies ----

export function Card({
  children,
  estilo,
  aoTocar,
  rotulo,
}: {
  children: ReactNode;
  estilo?: StyleProp<ViewStyle>;
  aoTocar?: () => void;
  rotulo?: string;
}) {
  const { c } = useTema();
  const base: ViewStyle = {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 14,
    padding: 16,
    gap: 12,
    ...SOMBRA,
  };
  if (!aoTocar) return <View style={[base, estilo]}>{children}</View>;
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={({ pressed }) => [base, estilo, pressed && { opacity: 0.85 }]}
    >
      {children}
    </Pressable>
  );
}

export function Painel({
  children,
  estilo,
}: {
  children: ReactNode;
  estilo?: StyleProp<ViewStyle>;
}) {
  const { c } = useTema();
  return (
    <View style={[{ backgroundColor: c.panel, borderRadius: 20, padding: 8, gap: 8 }, estilo]}>
      {children}
    </View>
  );
}

export function Caixa({
  children,
  estilo,
}: {
  children: ReactNode;
  estilo?: StyleProp<ViewStyle>;
}) {
  const { c } = useTema();
  return (
    <View
      style={[
        {
          backgroundColor: c.surfaceInner,
          borderWidth: 1,
          borderColor: c.line,
          borderRadius: 14,
          padding: 12,
        },
        estilo,
      ]}
    >
      {children}
    </View>
  );
}

export function Divisor() {
  const { c } = useTema();
  return <View style={{ height: 1, backgroundColor: c.line }} />;
}

export function Tile({ icone, grande, cor }: { icone: NomeIcone; grande?: boolean; cor?: Cor }) {
  const { c } = useTema();
  const t = grande ? 44 : 36;
  const [fundo, tinta] = cor ? [c[SUAVE[cor][0]], c[SUAVE[cor][1]]] : [c.panelStrong, c.ink];
  return (
    <View
      style={{
        width: t,
        height: t,
        borderRadius: 10,
        backgroundColor: fundo,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icone nome={icone} tamanho={grande ? 22 : 18} cor={tinta} />
    </View>
  );
}

export function Avatar({ nome, tamanho = 32 }: { nome: string; tamanho?: number }) {
  const { c } = useTema();
  return (
    <View
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2,
        backgroundColor: c.sky,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T v="caption" peso={600} style={{ fontSize: tamanho * 0.36, lineHeight: tamanho * 0.5 }}>
        {iniciais(nome)}
      </T>
    </View>
  );
}

/** Linha "rótulo à esquerda, valor à direita", com altura de toque. */
export function Topo({ children, estilo }: { children: ReactNode; estilo?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        },
        estilo,
      ]}
    >
      {children}
    </View>
  );
}

// ---- Controles ----

export function Segmentos<V extends string>({
  opcoes,
  valor,
  aoMudar,
  rotulo,
}: {
  opcoes: { valor: V; rotulo: string; contagem?: number }[];
  valor: V;
  aoMudar: (v: V) => void;
  rotulo: string;
}) {
  const { c } = useTema();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={rotulo}
      style={{
        flexDirection: "row",
        gap: 4,
        backgroundColor: c.panelStrong,
        borderRadius: 10,
        padding: 3,
      }}
    >
      {opcoes.map((o) => {
        const ativo = o.valor === valor;
        return (
          <Pressable
            key={o.valor}
            onPress={() => aoMudar(o.valor)}
            accessibilityRole="tab"
            accessibilityState={{ selected: ativo }}
            accessibilityLabel={o.contagem !== undefined ? `${o.rotulo}, ${o.contagem}` : o.rotulo}
            style={[
              {
                flex: 1,
                height: 38,
                borderRadius: 8,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              },
              ativo && { backgroundColor: c.surface, ...SOMBRA },
            ]}
          >
            <T v="button" cor={ativo ? "ink" : "inkMuted"}>
              {o.rotulo}
            </T>
            {o.contagem !== undefined && <Contador valor={o.contagem} tinta={ativo} />}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Interruptor({
  ligado,
  aoMudar,
  rotulo,
  desabilitado,
}: {
  ligado: boolean;
  aoMudar: (v: boolean) => void;
  rotulo: string;
  desabilitado?: boolean;
}) {
  const { c } = useTema();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={rotulo}
      accessibilityState={{ checked: ligado, disabled: desabilitado }}
      disabled={desabilitado}
      onPress={() => aoMudar(!ligado)}
      hitSlop={8}
      style={{
        width: 52,
        height: 32,
        borderRadius: 999,
        padding: 3,
        flexDirection: "row",
        justifyContent: ligado ? "flex-end" : "flex-start",
        backgroundColor: ligado ? c.green : c.tickOff,
        opacity: desabilitado ? 0.5 : 1,
      }}
    >
      <View
        style={{ width: 26, height: 26, borderRadius: 999, backgroundColor: BRANCO, ...SOMBRA }}
      />
    </Pressable>
  );
}

/** A barra de traços: quanto da meta passou. Depois da marca, os traços ficam laranja. */
export function Tracos({
  valor,
  total = 20,
  marca,
  altura = 14,
  rotulo,
}: {
  valor: number;
  total?: number;
  marca?: number;
  altura?: number;
  rotulo?: string;
}) {
  const { c } = useTema();
  const acesos = Math.round(Math.max(0, Math.min(1, valor)) * total);
  const limite = marca === undefined ? total : Math.round(marca * total);
  return (
    <View
      accessible={!!rotulo}
      accessibilityLabel={rotulo}
      accessibilityRole={rotulo ? "image" : undefined}
      style={{ flexDirection: "row", gap: 3, height: altura }}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            borderRadius: 1,
            backgroundColor: i < acesos ? (i < limite ? c.blue : c.orange) : c.tickOff,
          }}
        />
      ))}
    </View>
  );
}

export function Campo({
  rotulo,
  legenda,
  erro,
  style,
  ...resto
}: TextInputProps & { rotulo: string; legenda?: boolean; erro?: string | null }) {
  const { c } = useTema();
  return (
    <View style={{ gap: 6 }}>
      <T
        v={legenda ? "caption" : "bodySm"}
        peso={legenda ? 400 : 500}
        cor={legenda ? "inkMuted" : "ink"}
      >
        {rotulo}
      </T>
      <TextInput
        accessibilityLabel={rotulo}
        placeholderTextColor={c.inkSubtle}
        style={[
          estiloTexto("body") as TextStyle,
          {
            height: 48,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: erro ? c.red : c.line,
            backgroundColor: c.surface,
            paddingHorizontal: 12,
            color: c.ink,
          },
          style,
        ]}
        {...resto}
      />
      {erro ? (
        <T v="caption" cor="redInk">
          {erro}
        </T>
      ) : null}
    </View>
  );
}

// ---- Mensagens ----

export function Banner({
  texto,
  tipo = "info",
  titulo,
  acao,
}: {
  texto: string | null | undefined;
  tipo?: "info" | "aviso" | "erro" | "sucesso";
  titulo?: string;
  acao?: { titulo: string; aoTocar: () => void };
}) {
  const { c } = useTema();
  if (!texto) return null;
  const [fundo, tinta, icone] = {
    info: [c.surfaceInner, c.ink, "info"],
    aviso: [c.orangeSoft, c.orangeInk, "alerta"],
    erro: [c.redSoft, c.redInk, "alerta"],
    sucesso: [c.greenSoft, c.greenInk, "check"],
  }[tipo] as [string, string, NomeIcone];
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        backgroundColor: fundo,
        borderRadius: 14,
        borderWidth: tipo === "info" ? 1 : 0,
        borderColor: c.line,
        padding: 12,
        flexDirection: "row",
        gap: 10,
        alignItems: "flex-start",
      }}
    >
      <Icone nome={icone} tamanho={18} cor={tinta} />
      <View style={{ flex: 1, gap: 2 }}>
        {titulo && (
          <T v="bodySm" peso={500} cor={tinta}>
            {titulo}
          </T>
        )}
        <T v="bodySm" cor={tipo === "info" ? "inkMuted" : tinta}>
          {texto}
        </T>
        {acao && (
          <Pressable onPress={acao.aoTocar} accessibilityRole="link" hitSlop={8}>
            <T v="bodySm" peso={500} cor={tinta} style={{ textDecorationLine: "underline" }}>
              {acao.titulo}
            </T>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function Vazio({ titulo, texto }: { titulo: string; texto?: string }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 40, paddingHorizontal: 24, gap: 6 }}>
      <Tile icone="check" grande />
      <T v="titleSm" style={{ textAlign: "center", marginTop: 6 }}>
        {titulo}
      </T>
      {texto && (
        <T v="bodySm" cor="inkMuted" style={{ textAlign: "center" }}>
          {texto}
        </T>
      )}
    </View>
  );
}

export function Carregando() {
  const { c } = useTema();
  return (
    <View
      style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.canvas }}
    >
      <ActivityIndicator color={c.ink} />
    </View>
  );
}

/** Rótulo de seção ("Em andamento", "Avisos"). */
export function Secao({ children }: { children: ReactNode }) {
  return (
    <T v="caption" cor="inkMuted" style={{ paddingHorizontal: 4 }} accessibilityRole="header">
      {children}
    </T>
  );
}

/** Página rolável com largura máxima de celular, centralizada no computador. */
export function Pagina({
  children,
  cabecalho,
  rodape,
  atualizar,
}: {
  children: ReactNode;
  cabecalho?: ReactNode;
  rodape?: ReactNode;
  atualizar?: ReactNode;
}) {
  const { c } = useTema();
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      {cabecalho && <View style={LARGURA}>{cabecalho}</View>}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[LARGURA, { padding: 12, gap: 12, paddingBottom: 32 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={atualizar as never}
      >
        {children}
      </ScrollView>
      {rodape && (
        <View style={{ borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.canvas }}>
          <View style={[LARGURA, { padding: 12, paddingBottom: 16 }]}>{rodape}</View>
        </View>
      )}
    </View>
  );
}

export const LARGURA: ViewStyle = { width: "100%", maxWidth: 640, alignSelf: "center" };
