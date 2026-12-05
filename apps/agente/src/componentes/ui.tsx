// Componentes visuais: botoes grandes com icone, cartoes com sombra, indicadores.
import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { cores, espaco, fonte, LARGURA_MAXIMA, raio, sombra, type NomeIcone } from "../tema";

type Variante = "primaria" | "perigo" | "sucesso" | "secundaria" | "fantasma";

export function Icone({
  nome,
  tamanho = 20,
  cor = cores.texto,
}: {
  nome: NomeIcone;
  tamanho?: number;
  cor?: string;
}) {
  return (
    <Ionicons
      name={nome}
      size={tamanho}
      color={cor}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

export function Botao(p: {
  titulo: string;
  onPress: () => void;
  variante?: Variante;
  carregando?: boolean;
  desabilitado?: boolean;
  grande?: boolean;
  estilo?: ViewStyle;
  acessivel?: string;
  icone?: NomeIcone;
  expandir?: boolean;
}) {
  const v = p.variante ?? "primaria";
  const fundo = {
    primaria: cores.primaria,
    perigo: cores.perigo,
    sucesso: cores.sucesso,
    secundaria: cores.cartao,
    fantasma: "transparent",
  }[v];
  const corTexto = v === "secundaria" || v === "fantasma" ? cores.primaria : cores.primariaTexto;
  const off = p.desabilitado || p.carregando;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={p.acessivel ?? p.titulo}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={p.onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        s.botao,
        { backgroundColor: fundo, minHeight: p.grande ? 60 : 46 },
        v === "secundaria" && { borderWidth: 1.5, borderColor: cores.borda },
        (v === "primaria" || v === "perigo" || v === "sucesso") && sombra,
        p.expandir && { alignSelf: "stretch" },
        {
          opacity: off ? 0.55 : pressed ? 0.85 : hovered ? 0.93 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        p.estilo,
      ]}
    >
      {p.carregando ? (
        <ActivityIndicator color={corTexto} />
      ) : (
        <View style={s.botaoConteudo}>
          {p.icone && <Icone nome={p.icone} tamanho={p.grande ? 24 : 19} cor={corTexto} />}
          <Text
            style={[
              s.botaoTexto,
              { color: corTexto, fontSize: p.grande ? fonte.media : fonte.normal },
            ]}
          >
            {p.titulo}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Selo({
  texto,
  cor,
  fundo,
  icone,
}: {
  texto: string;
  cor: string;
  fundo: string;
  icone?: NomeIcone;
}) {
  return (
    <View style={[s.selo, { backgroundColor: fundo }]}>
      {icone && <Icone nome={icone} tamanho={13} cor={cor} />}
      <Text style={[s.seloTexto, { color: cor }]}>{texto}</Text>
    </View>
  );
}

export function Cartao({
  children,
  estilo,
}: {
  children: ReactNode;
  estilo?: ViewStyle | (ViewStyle | undefined | false)[];
}) {
  return <View style={[s.cartao, sombra, estilo]}>{children}</View>;
}

/** Bolinha com icone (identidade visual de area/pedido). */
export function Medalhao({
  icone,
  cor,
  fundo,
  tamanho = 44,
}: {
  icone: NomeIcone;
  cor: string;
  fundo: string;
  tamanho?: number;
}) {
  return (
    <View
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2.6,
        backgroundColor: fundo,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icone nome={icone} tamanho={tamanho * 0.5} cor={cor} />
    </View>
  );
}

export function Avatar({ nome, tamanho = 48 }: { nome: string; tamanho?: number }) {
  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  return (
    <View
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2,
        backgroundColor: cores.primaria,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: "#FFF", fontWeight: "800", fontSize: tamanho * 0.38 }}>{iniciais}</Text>
    </View>
  );
}

/** Indicador numerico (painel). Tocavel quando recebe onPress. */
export function Estatistica(p: {
  rotulo: string;
  valor: number | string;
  icone: NomeIcone;
  cor: string;
  fundo: string;
  ativo?: boolean;
  onPress?: () => void;
  destaque?: boolean;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      disabled={!p.onPress}
      accessibilityRole={p.onPress ? "button" : "summary"}
      accessibilityLabel={`${p.rotulo}: ${p.valor}`}
      style={({ pressed }) => [
        s.estat,
        sombra,
        p.ativo && { borderColor: p.cor, borderWidth: 2 },
        p.destaque && { backgroundColor: p.cor },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Medalhao
        icone={p.icone}
        cor={p.destaque ? p.cor : p.cor}
        fundo={p.destaque ? "#FFFFFF" : p.fundo}
        tamanho={40}
      />
      <View style={{ flexShrink: 1 }}>
        <Text style={[s.estatValor, p.destaque && { color: "#FFF" }]}>{p.valor}</Text>
        <Text style={[s.estatRotulo, p.destaque && { color: "#FFF" }]} numberOfLines={2}>
          {p.rotulo}
        </Text>
      </View>
    </Pressable>
  );
}

export function Campo(p: TextInputProps & { rotulo: string; icone?: NomeIcone }) {
  const { rotulo, style, icone, ...resto } = p;
  return (
    <View style={{ marginBottom: espaco.m }}>
      <Text style={s.rotulo}>{rotulo}</Text>
      <View style={s.campoCaixa}>
        {icone && <Icone nome={icone} tamanho={19} cor={cores.suave} />}
        <TextInput placeholderTextColor="#94A3B8" style={[s.campo, style]} {...resto} />
      </View>
    </View>
  );
}

export function Interruptor({
  rotulo,
  valor,
  aoMudar,
  icone,
}: {
  rotulo: string;
  valor: boolean;
  aoMudar: (v: boolean) => void;
  icone?: NomeIcone;
}) {
  return (
    <View style={s.linhaInterruptor}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: espaco.m }}>
        {icone && <Icone nome={icone} cor={cores.suave} />}
        <Text style={estilos.textoNormal}>{rotulo}</Text>
      </View>
      <Switch
        value={valor}
        onValueChange={aoMudar}
        trackColor={{ true: cores.primaria }}
        accessibilityLabel={rotulo}
      />
    </View>
  );
}

/** Seletor em pilulas (ex.: Abertos | Em atendimento | Concluidos hoje). */
export function Segmentos<T extends string>({
  opcoes,
  valor,
  aoMudar,
}: {
  opcoes: { valor: T; rotulo: string; icone?: NomeIcone; contagem?: number }[];
  valor: T;
  aoMudar: (v: T) => void;
}) {
  return (
    <View style={s.segmentos} accessibilityRole="tablist">
      {opcoes.map((o) => {
        const ativo = o.valor === valor;
        return (
          <Pressable
            key={o.valor}
            onPress={() => aoMudar(o.valor)}
            accessibilityRole="tab"
            accessibilityState={{ selected: ativo }}
            style={[s.segmento, ativo && [{ backgroundColor: cores.cartao }, sombra]]}
          >
            {o.icone && (
              <Icone nome={o.icone} tamanho={16} cor={ativo ? cores.primaria : cores.suave} />
            )}
            <Text style={[s.segmentoTexto, ativo && { color: cores.primaria }]} numberOfLines={1}>
              {o.rotulo}
            </Text>
            {o.contagem !== undefined && o.contagem > 0 && (
              <View style={[s.contagem, ativo && { backgroundColor: cores.primaria }]}>
                <Text style={[s.contagemTexto, ativo && { color: "#FFF" }]}>{o.contagem}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Mensagem({
  texto,
  tipo = "erro",
}: {
  texto?: string | null;
  tipo?: "erro" | "aviso" | "sucesso" | "info";
}) {
  if (!texto) return null;
  const c = {
    erro: [cores.perigo, cores.perigoFundo, "alert-circle"],
    aviso: [cores.aviso, cores.avisoFundo, "warning"],
    sucesso: [cores.sucesso, cores.sucessoFundo, "checkmark-circle"],
    info: [cores.info, cores.infoFundo, "information-circle"],
  }[tipo] as [string, string, NomeIcone];
  return (
    <View style={[s.mensagem, { backgroundColor: c[1] }]} accessibilityLiveRegion="polite">
      <Icone nome={c[2]} cor={c[0]} />
      <Text style={{ color: c[0], fontSize: fonte.normal, flex: 1, fontWeight: "500" }}>
        {texto}
      </Text>
    </View>
  );
}

export function Vazio({
  texto,
  icone = "checkmark-done-circle",
  subtitulo,
}: {
  texto: string;
  icone?: NomeIcone;
  subtitulo?: string;
}) {
  return (
    <View style={s.vazio}>
      <Medalhao icone={icone} cor={cores.primaria} fundo={cores.primariaClara} tamanho={72} />
      <Text style={s.vazioTexto}>{texto}</Text>
      {subtitulo && <Text style={estilos.textoSuave}>{subtitulo}</Text>}
    </View>
  );
}

export function Titulo({ children, subtitulo }: { children: ReactNode; subtitulo?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={s.titulo} accessibilityRole="header">
        {children}
      </Text>
      {subtitulo && (
        <Text style={[estilos.textoSuave, { fontSize: fonte.normal }]}>{subtitulo}</Text>
      )}
    </View>
  );
}

/** Centraliza o conteudo e limita a largura no computador. */
export const conteudoCentral: ViewStyle = {
  width: "100%",
  maxWidth: LARGURA_MAXIMA,
  alignSelf: "center",
};

export const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  conteudo: {
    padding: espaco.l,
    gap: espaco.m,
    paddingBottom: 48,
    width: "100%",
    maxWidth: LARGURA_MAXIMA,
    alignSelf: "center",
  },
  linha: { flexDirection: "row", alignItems: "center", gap: espaco.s, flexWrap: "wrap" },
  textoSuave: { color: cores.suave, fontSize: fonte.pequena },
  textoNormal: { color: cores.texto, fontSize: fonte.normal },
  textoForte: { color: cores.texto, fontSize: fonte.media, fontWeight: "700" },
  secao: {
    color: cores.suave,
    fontSize: fonte.pequena,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
});

const s = StyleSheet.create({
  botao: {
    borderRadius: 12,
    paddingHorizontal: espaco.l,
    alignItems: "center",
    justifyContent: "center",
  },
  botaoConteudo: { flexDirection: "row", alignItems: "center", gap: espaco.s },
  botaoTexto: { fontWeight: "700" },
  selo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  seloTexto: { fontSize: 12, fontWeight: "700" },
  cartao: {
    backgroundColor: cores.cartao,
    borderRadius: raio,
    padding: espaco.l,
    gap: espaco.s,
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  estat: {
    flex: 1,
    minWidth: 140,
    flexDirection: "row",
    alignItems: "center",
    gap: espaco.m,
    backgroundColor: cores.cartao,
    borderRadius: raio,
    padding: espaco.l,
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  estatValor: { fontSize: 26, fontWeight: "800", color: cores.texto, lineHeight: 30 },
  estatRotulo: { fontSize: fonte.pequena, color: cores.suave, fontWeight: "600" },
  rotulo: { color: cores.texto, fontSize: fonte.pequena, fontWeight: "600", marginBottom: 6 },
  campoCaixa: {
    flexDirection: "row",
    alignItems: "center",
    gap: espaco.s,
    borderWidth: 1.5,
    borderColor: cores.borda,
    borderRadius: 12,
    backgroundColor: cores.cartao,
    paddingHorizontal: espaco.m,
  },
  campo: {
    flex: 1,
    minHeight: 48,
    fontSize: fonte.normal,
    color: cores.texto,
    outlineStyle: "none",
  } as never,
  linhaInterruptor: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 52,
  },
  segmentos: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segmento: {
    flex: 1,
    minHeight: 44,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    flexDirection: "row",
    gap: 6,
  },
  segmentoTexto: { color: cores.suave, fontWeight: "700", fontSize: fonte.pequena },
  contagem: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  contagemTexto: { fontSize: 12, fontWeight: "800", color: cores.texto },
  mensagem: {
    borderRadius: 12,
    padding: espaco.m,
    flexDirection: "row",
    alignItems: "center",
    gap: espaco.s,
  },
  vazio: { alignItems: "center", paddingVertical: 48, gap: espaco.m },
  vazioTexto: { color: cores.texto, fontSize: fonte.media, fontWeight: "600", textAlign: "center" },
  titulo: { color: cores.texto, fontSize: fonte.titulo, fontWeight: "800", letterSpacing: -0.3 },
});
