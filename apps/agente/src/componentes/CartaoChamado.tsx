import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ChamadoDto as Chamado } from "@botoeira/contrato";
import { cores, espaco, fonte, iconePedido, raio, sombra, visualArea } from "../tema";
import { decorrido, SELO_DESVINCULADO, STATUS } from "./formatos";
import { Icone, Medalhao, Selo } from "./ui";

/** Cartao da fila: sala, pedido, area, prioridade e tempo decorrido (secao 7). */
export function CartaoChamado({
  c,
  agora,
  aoTocar,
}: {
  c: Chamado;
  agora: number;
  aoTocar: () => void;
}) {
  const emergencia = c.prioridade === "alta";
  const st = STATUS[c.status];
  const aberto = c.status === "aguardando" || c.status === "a_caminho";
  const area = visualArea(c.areas[0]?.codigo);
  const corBarra = emergencia ? cores.emergencia : area.cor;
  const minutos = (agora - new Date(c.recebidoEm).getTime()) / 60000;
  const atrasado = c.status === "aguardando" && minutos >= 5;

  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={`${emergencia ? "Emergência. " : ""}${c.sala.nome}, ${c.descricao}, ${st.rotulo}`}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        s.cartao,
        sombra,
        emergencia && s.emergencia,
        hovered && { boxShadow: "0 12px 28px rgba(15,23,42,0.12)" },
        pressed && { transform: [{ scale: 0.985 }] },
      ]}
    >
      <View style={[s.barra, { backgroundColor: corBarra }]} />
      <View style={s.corpo}>
        <View style={s.topo}>
          <Medalhao
            icone={iconePedido(c.pedido)}
            cor={emergencia ? "#FFF" : area.cor}
            fundo={emergencia ? cores.emergencia : area.fundo}
            tamanho={46}
          />
          <View style={{ flex: 1 }}>
            <Text style={[s.sala, emergencia && { color: cores.emergencia }]} numberOfLines={1}>
              {c.sala.nome}
            </Text>
            <Text style={s.pedido} numberOfLines={2}>
              {c.descricao}
            </Text>
          </View>
          <View style={[s.tempo, atrasado && { backgroundColor: cores.perigoFundo }]}>
            <Icone nome="time-outline" tamanho={14} cor={atrasado ? cores.perigo : cores.suave} />
            <Text style={[s.tempoTexto, atrasado && { color: cores.perigo }]}>
              {aberto
                ? decorrido(c.recebidoEm, agora)
                : decorrido(c.recebidoEm, agora, c.concluidoEm ?? c.canceladoEm)}
            </Text>
          </View>
        </View>

        <View style={s.selos}>
          {emergencia && (
            <Selo texto="EMERGÊNCIA" icone="warning" cor="#FFFFFF" fundo={cores.emergencia} />
          )}
          <Selo texto={st.rotulo} icone={st.icone} cor={st.cor} fundo={st.fundo} />
          {c.areas.map((a) => {
            const v = visualArea(a.codigo);
            return <Selo key={a.id} texto={a.nome} icone={v.icone} cor={v.cor} fundo={v.fundo} />;
          })}
          {c.tentativas > 1 && (
            <Selo
              texto={`${c.tentativas}ª tentativa`}
              icone="repeat"
              cor={cores.aviso}
              fundo={cores.avisoFundo}
            />
          )}
          {aberto && c.botoeiraDesvinculadaEm && <Selo {...SELO_DESVINCULADO} />}
        </View>

        {c.assumidoPor && (
          <View style={s.assumido}>
            <Icone nome="walk" tamanho={16} cor={cores.info} />
            <Text style={s.assumidoTexto}>
              {c.status === "a_caminho" ? "A caminho" : "Atendido por"}: {c.assumidoPor.nome}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  cartao: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: cores.cartao,
    borderRadius: raio,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#EEF2F7",
  },
  emergencia: { borderColor: cores.emergencia, borderWidth: 2, backgroundColor: "#FFF7F7" },
  barra: { width: 5 },
  corpo: { flex: 1, padding: espaco.l, gap: espaco.m },
  topo: { flexDirection: "row", alignItems: "center", gap: espaco.m },
  sala: { fontSize: fonte.grande, fontWeight: "800", color: cores.texto, letterSpacing: -0.2 },
  pedido: { fontSize: fonte.normal, color: cores.suave, marginTop: 1 },
  tempo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: cores.neutroFundo,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignSelf: "flex-start",
  },
  tempoTexto: { fontSize: fonte.pequena, fontWeight: "800", color: cores.suave },
  selos: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  assumido: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: cores.infoFundo,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: "flex-start",
  },
  assumidoTexto: { fontSize: fonte.pequena, color: cores.info, fontWeight: "700" },
});
