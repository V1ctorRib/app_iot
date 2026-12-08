// RF07: alerta persistente de emergencia em tela cheia (ag-emergencia), com som e vibracao
// continuos ate alguem tocar "Estou indo". Comandado pelo estado do SERVIDOR: some sozinho
// quando qualquer pessoa assume o chamado. Nao depende so da cor (texto + simbolo).
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, Platform, ScrollView, Vibration, View } from "react-native";
import { mensagemDeErro } from "../api/cliente";
import { useAcaoChamado, useChamados } from "../api/consultas";
import { daArea, duracao, localDaSala, segundosEntre } from "../logica/chamados";
import { hora, useAgora } from "../logica/relogio";
import { Banner, Botao, Card, Chip, Divisor, Icone, T, Topo } from "../ui/componentes";
import { BRANCO, useTema } from "../ui/tema";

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
  const { c } = useTema();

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
  const e = emergencia;
  const quem = daArea(e.areas.map((a) => a.nome));

  async function estouIndo() {
    try {
      await aCaminho.mutateAsync(e.id);
      router.push(`/chamado/${e.id}`);
    } catch (err) {
      setErro(mensagemDeErro(err)); // ex.: outra pessoa já assumiu
    }
  }

  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.redSoft }}
        contentContainerStyle={{
          flexGrow: 1,
          width: "100%",
          maxWidth: 520,
          alignSelf: "center",
          paddingHorizontal: 24,
          paddingTop: 72,
          paddingBottom: 40,
          gap: 28,
        }}
      >
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={{ alignItems: "center", gap: 20 }}
        >
          <View
            style={{
              width: 96,
              height: 96,
              borderRadius: 28,
              backgroundColor: c.red,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icone nome="alerta" tamanho={48} cor={BRANCO} espessura={2} />
          </View>
          <Chip texto="Emergência" cor="vermelho" forte estilo={{ alignSelf: "center" }} />
          <T v="headline" style={{ textAlign: "center" }} accessibilityRole="header">
            {localDaSala(e.sala)}
          </T>
          <T v="statement" cor="redInk" style={{ textAlign: "center" }}>
            A sala pediu ajuda há {duracao(segundosEntre(e.recebidoEm, agora))}. Ninguém {quem}{" "}
            assumiu ainda.
          </T>
        </View>

        <Card estilo={{ gap: 10 }}>
          <Linha rotulo="Pedido" valor={e.descricao} />
          <Divisor />
          <Linha rotulo="Recebida às" valor={hora(e.recebidoEm)} />
          <Divisor />
          <Linha
            rotulo="Botoeira"
            valor={e.tentativas > 1 ? `${e.tentativas} envios` : "1 envio"}
          />
        </Card>

        <View style={{ marginTop: "auto", gap: 10 }}>
          <Banner tipo="erro" texto={erro} />
          <Botao
            titulo="Estou indo"
            variante="primario"
            grande
            altura={60}
            aoTocar={() => void estouIndo()}
            carregando={aCaminho.isPending}
            rotulo="Estou indo para a emergência"
          />
          <T v="caption" cor="inkMuted" style={{ textAlign: "center" }}>
            O alarme toca e vibra até alguém {quem} assumir.
          </T>
        </View>
      </ScrollView>
    </Modal>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <Topo estilo={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
      <T v="caption" cor="inkMuted" style={{ width: 110 }}>
        {rotulo}
      </T>
      <T v="bodySm" style={{ flex: 1 }}>
        {valor}
      </T>
    </Topo>
  );
}
