// RF07: alerta persistente de emergencia em tela cheia, com som e vibracao continuos
// ate alguem tocar "Estou a caminho". Comandado pelo estado do SERVIDOR: some sozinho
// quando qualquer pessoa assume o chamado. Nao depende so da cor (texto + simbolo).
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, Platform, StyleSheet, Text, Vibration, View } from "react-native";
import { mensagemDeErro } from "../api/cliente";
import { useAcaoChamado, useChamados } from "../api/consultas";
import { decorrido, hora, useAgora } from "../componentes/formatos";
import { Botao, Icone } from "../componentes/ui";
import { fonte } from "../tema";

// Vibra 1 s a cada 1,6 s ate alguem assumir. Um timer e mais confiavel que o padrao
// repetido do Android, que varios aparelhos ignoram.
const VIBRACAO_MS = 1000;
const INTERVALO_VIBRACAO_MS = 1600;

export function AlertaEmergencia() {
  // A API so devolve emergencias das areas do usuario (Seguranca/Gestao)
  const { data } = useChamados(
    { status: ["aguardando"], ordem: "fila" },
    { refetchInterval: 10_000 },
  );
  const emergencia = data?.find((c) => c.prioridade === "alta");
  const { aCaminho } = useAcaoChamado();
  const [erro, setErro] = useState<string | null>(null);
  const player = useAudioPlayer(require("../../assets/sons/alarme.wav"));
  const { isLoaded } = useAudioPlayerStatus(player);
  const router = useRouter();
  const agora = useAgora(5_000);

  useEffect(() => {
    // toca mesmo com o celular no silencioso e nao mistura com outros sons
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "doNotMix" }).catch(
      () => undefined,
    );
  }, []);

  // Vibracao continua enquanto houver emergencia aguardando
  useEffect(() => {
    if (!emergencia || Platform.OS === "web") return;
    Vibration.vibrate(VIBRACAO_MS);
    const t = setInterval(() => Vibration.vibrate(VIBRACAO_MS), INTERVALO_VIBRACAO_MS);
    return () => {
      clearInterval(t);
      Vibration.cancel();
    };
  }, [emergencia?.id]);

  // Alarme em loop. So toca depois que o som terminou de carregar
  // (antes disso, play() era ignorado e o alarme ficava mudo).
  useEffect(() => {
    if (!emergencia || !isLoaded) return;
    setErro(null);
    player.loop = true;
    player.volume = 1;
    player.seekTo(0);
    player.play();
    return () => {
      player.pause();
    };
  }, [emergencia?.id, isLoaded, player]);

  if (!emergencia) return null;

  async function estouACaminho() {
    try {
      await aCaminho.mutateAsync(emergencia!.id);
      router.push(`/chamado/${emergencia!.id}`);
    } catch (e) {
      setErro(mensagemDeErro(e)); // ex.: outra pessoa ja assumiu
    }
  }

  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      <View style={s.fundo} accessibilityRole="alert" accessibilityLiveRegion="assertive">
        <View style={s.anel}>
          <Icone nome="warning" tamanho={64} cor="#FFFFFF" />
        </View>
        <Text style={s.titulo}>EMERGÊNCIA</Text>
        <Text style={s.sala}>{emergencia.sala.nome}</Text>
        <Text style={s.texto}>{emergencia.descricao}</Text>
        <Text style={s.texto}>
          Recebida às {hora(emergencia.recebidoEm)} • há {decorrido(emergencia.recebidoEm, agora)}
        </Text>
        {erro && <Text style={s.erro}>{erro}</Text>}
        <Botao
          titulo="ESTOU A CAMINHO"
          icone="walk"
          onPress={estouACaminho}
          carregando={aCaminho.isPending}
          grande
          variante="secundaria"
          estilo={s.botao}
          acessivel="Estou a caminho da emergência"
        />
        <Text style={s.rodape}>O alarme para quando alguém assumir o chamado.</Text>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: {
    flex: 1,
    backgroundColor: "#B01212",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  anel: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.5)",
  },
  titulo: { fontSize: 40, fontWeight: "900", color: "#FFFFFF", letterSpacing: 2 },
  sala: { fontSize: 34, fontWeight: "800", color: "#FFFFFF" },
  texto: { fontSize: fonte.grande, color: "#FFFFFF", textAlign: "center" },
  erro: {
    fontSize: fonte.normal,
    color: "#B01212",
    backgroundColor: "#FFFFFF",
    padding: 10,
    borderRadius: 8,
  },
  botao: {
    alignSelf: "stretch",
    width: "100%",
    maxWidth: 520,
    marginTop: 24,
    minHeight: 80,
    borderColor: "#FFFFFF",
  },
  rodape: { color: "#FFE4E4", fontSize: fonte.pequena, marginTop: 8 },
});
