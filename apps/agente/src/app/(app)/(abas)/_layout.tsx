// Abas do app: Fila, Meus chamados e Perfil (o resto da gestão fica no console).
import type { NomeIcone } from "@botoeira/design-system/nativo";
import { Tabs } from "expo-router";
import type { ColorValue } from "react-native";
import { useMeusChamados } from "../../../api/consultas";
import { estiloTexto } from "../../../logica/texto";
import { useSessao } from "../../../sessao/SessaoContext";
import { Icone } from "../../../ui/componentes";
import { useTema } from "../../../ui/tema";

const icone =
  (nome: NomeIcone) =>
  ({ color }: { color: ColorValue }) => <Icone nome={nome} tamanho={22} cor={String(color)} />;

export default function Abas() {
  const { c } = useTema();
  const { pode } = useSessao();
  const atende = pode("chamados.atender");
  const meus = useMeusChamados(atende);
  const emAndamento = meus.data?.emAndamento.length ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.ink,
        tabBarInactiveTintColor: c.inkMuted,
        tabBarLabelStyle: estiloTexto("label"),
        tabBarStyle: {
          backgroundColor: c.canvas,
          borderTopColor: c.line,
          minHeight: 60,
          paddingTop: 6,
        },
        tabBarBadgeStyle: { backgroundColor: c.orange, color: c.onInk, ...estiloTexto("label") },
        sceneStyle: { backgroundColor: c.canvas },
      }}
    >
      <Tabs.Screen name="fila" options={{ title: "Fila", tabBarIcon: icone("lista") }} />
      <Tabs.Screen
        name="meus"
        options={{
          title: "Meus",
          tabBarIcon: icone("check"),
          tabBarBadge: emAndamento || undefined,
          href: atende ? undefined : null,
        }}
      />
      <Tabs.Screen name="perfil" options={{ title: "Perfil", tabBarIcon: icone("pessoa") }} />
    </Tabs>
  );
}
