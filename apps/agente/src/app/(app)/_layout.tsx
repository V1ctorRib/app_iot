// Área logada: protege as rotas, liga o tempo real, o push e o alerta de emergência.
import { Redirect, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AlertaEmergencia } from "../../emergencia/AlertaEmergencia";
import { etapaBoasVindas } from "../../logica/chamados";
import { registrarPush, useAbrirChamadoPeloPush } from "../../notificacoes/push";
import { useSessao } from "../../sessao/SessaoContext";
import { useTempoReal } from "../../tempo-real/useTempoReal";
import { ProvedorTutorial } from "../../tutorial/Tutorial";
import { Carregando, Icone, LARGURA, T } from "../../ui/componentes";
import { useTema } from "../../ui/tema";

export default function AreaLogada() {
  const { usuario, eu, carregando } = useSessao();
  const { c } = useTema();
  const [aviso, setAviso] = useState<string | null>(null);
  const pronto = !!eu && etapaBoasVindas(eu) === "pronto";
  const conexao = useTempoReal(!!usuario && pronto, setAviso);

  // Push: pede permissão na primeira entrada e registra o aparelho no backend
  useEffect(() => {
    if (!usuario || !pronto) return;
    void registrarPush().then((r) => {
      if (!r.ok && r.motivo) console.log(`[push] ${r.motivo}`);
    });
  }, [usuario?.id, pronto]);

  // Toque na notificação abre o chamado
  useAbrirChamadoPeloPush();

  if (carregando) return <Carregando />;
  if (!usuario) return <Redirect href="/login" />;
  if (eu && !pronto) return <Redirect href="/boas-vindas" />;

  return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      {(conexao === "desconectado" || aviso) && (
        <SafeAreaView edges={["top"]} style={{ backgroundColor: aviso ? c.orangeSoft : c.redSoft }}>
          <Pressable
            disabled={!aviso}
            onPress={() => setAviso(null)}
            accessibilityRole={aviso ? "button" : "text"}
            accessibilityLabel={aviso ? `${aviso}. Toque para fechar` : undefined}
            style={[LARGURA, { flexDirection: "row", gap: 8, padding: 10, alignItems: "center" }]}
          >
            <Icone nome="alerta" tamanho={16} cor={aviso ? c.orangeInk : c.redInk} />
            <T v="bodySm" cor={aviso ? "orangeInk" : "redInk"} style={{ flex: 1 }}>
              {aviso ?? "Sem conexão em tempo real. Tentando reconectar…"}
            </T>
            {aviso && <Icone nome="fechar" tamanho={16} cor={c.orangeInk} />}
          </Pressable>
        </SafeAreaView>
      )}
      <ProvedorTutorial>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.canvas } }}>
          <Stack.Screen name="(abas)" />
          <Stack.Screen name="chamado/[id]" />
        </Stack>
      </ProvedorTutorial>
      {pronto && <AlertaEmergencia />}
    </View>
  );
}
