// Area logada: protege as rotas, liga o tempo real, o push e o alerta de emergencia.
import { Redirect, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AlertaEmergencia } from "../../emergencia/AlertaEmergencia";
import { registrarPush, useAbrirChamadoPeloPush } from "../../notificacoes/push";
import { useSessao } from "../../sessao/SessaoContext";
import { useTempoReal } from "../../tempo-real/useTempoReal";
import { cores, espaco, fonte } from "../../tema";

export default function AreaLogada() {
  const { usuario, carregando, precisaQuestionario } = useSessao();
  const [aviso, setAviso] = useState<string | null>(null);
  const conexao = useTempoReal(!!usuario, setAviso);

  // Push: pede permissao na primeira entrada e registra o aparelho no backend
  useEffect(() => {
    if (!usuario) return;
    registrarPush().then((r) => {
      if (!r.ok && r.motivo) console.log(`[push] ${r.motivo}`);
    });
  }, [usuario?.id]);

  // Toque na notificacao abre o chamado
  useAbrirChamadoPeloPush();

  if (carregando) return null;
  if (!usuario) return <Redirect href="/login" />;
  if (precisaQuestionario) return <Redirect href="/boas-vindas" />;

  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      {(conexao === "desconectado" || aviso) && (
        <SafeAreaView
          edges={["top"]}
          style={{ backgroundColor: aviso ? cores.avisoFundo : cores.perigoFundo }}
        >
          {conexao === "desconectado" && (
            <Text style={[s.faixa, { color: cores.perigo }]}>
              Sem conexão em tempo real. Tentando reconectar…
            </Text>
          )}
          {aviso && (
            <Pressable
              onPress={() => setAviso(null)}
              accessibilityRole="button"
              accessibilityLabel={`${aviso}. Toque para fechar`}
            >
              <Text style={[s.faixa, { color: cores.aviso }]}>{aviso} ✕</Text>
            </Pressable>
          )}
        </SafeAreaView>
      )}
      <Stack
        screenOptions={{ headerTintColor: cores.primaria, headerTitleStyle: { fontWeight: "700" } }}
      >
        <Stack.Screen name="(abas)" options={{ headerShown: false }} />
        <Stack.Screen name="chamado/[id]" options={{ title: "Chamado" }} />
      </Stack>
      <AlertaEmergencia />
    </View>
  );
}

const s = StyleSheet.create({
  faixa: {
    paddingHorizontal: espaco.l,
    paddingVertical: espaco.s,
    fontSize: fonte.pequena,
    fontWeight: "700",
  },
});
