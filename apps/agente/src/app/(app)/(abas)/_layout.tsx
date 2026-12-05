// Navegacao principal: abas embaixo no celular, menu lateral no computador.
import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Text, View } from "react-native";
import { Avatar } from "../../../componentes/ui";
import { useSessao } from "../../../sessao/SessaoContext";
import { cores, useLayout, type NomeIcone } from "../../../tema";

const icone =
  (ativo: NomeIcone, inativo: NomeIcone) =>
  ({
    color,
    focused,
    size,
  }: {
    color: import("react-native").ColorValue;
    focused: boolean;
    size: number;
  }) => <Ionicons name={focused ? ativo : inativo} size={size ?? 22} color={color as string} />;

export default function Abas() {
  const { usuario } = useSessao();
  const { largo } = useLayout();
  const gestao = usuario?.perfil === "gestor" || usuario?.perfil === "administrador";
  const admin = usuario?.perfil === "administrador";

  return (
    <Tabs
      screenOptions={{
        tabBarPosition: largo ? "left" : "bottom",
        tabBarVariant: largo ? "material" : "uikit",
        tabBarActiveTintColor: cores.primaria,
        tabBarInactiveTintColor: "#94A3B8",
        tabBarLabelStyle: { fontSize: 12, fontWeight: "700" },
        tabBarStyle: largo
          ? {
              backgroundColor: cores.cartao,
              borderRightColor: cores.borda,
              minWidth: 220,
              paddingTop: 8,
            }
          : {
              backgroundColor: cores.cartao,
              borderTopColor: cores.borda,
              height: 64,
              paddingTop: 6,
            },
        tabBarActiveBackgroundColor: largo ? cores.primariaClara : undefined,
        headerStyle: { backgroundColor: cores.cartao },
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: "800", fontSize: 19, color: cores.texto },
        headerLeft: largo
          ? () => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingLeft: 20,
                  paddingRight: 12,
                }}
              >
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    backgroundColor: cores.primaria,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="notifications" size={18} color="#FFF" />
                </View>
                <Text style={{ fontWeight: "800", color: cores.primariaEscura, fontSize: 16 }}>
                  Botoeira
                </Text>
              </View>
            )
          : undefined,
        headerRight: usuario
          ? () => (
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingRight: 16 }}
              >
                {largo && (
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={{ fontWeight: "700", color: cores.texto }}>{usuario.nome}</Text>
                    <Text style={{ fontSize: 12, color: cores.suave }}>
                      {usuario.areas.map((a) => a.nome).join(", ") || usuario.perfil}
                    </Text>
                  </View>
                )}
                <Avatar nome={usuario.nome} tamanho={34} />
              </View>
            )
          : undefined,
      }}
    >
      <Tabs.Screen
        name="fila"
        options={{ title: "Chamados", tabBarIcon: icone("notifications", "notifications-outline") }}
      />
      <Tabs.Screen
        name="historico"
        options={{ title: "Histórico", tabBarIcon: icone("time", "time-outline") }}
      />
      <Tabs.Screen
        name="botoeiras"
        options={{
          title: "Botoeiras",
          tabBarIcon: icone("hardware-chip", "hardware-chip-outline"),
          href: gestao ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="admin"
        options={{
          title: "Cadastros",
          tabBarIcon: icone("people", "people-outline"),
          href: admin ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="ajustes"
        options={{ title: "Ajustes", tabBarIcon: icone("settings", "settings-outline") }}
      />
    </Tabs>
  );
}
