import { Figtree_400Regular } from "@expo-google-fonts/figtree/400Regular";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_600SemiBold } from "@expo-google-fonts/figtree/600SemiBold";
import { Figtree_700Bold } from "@expo-google-fonts/figtree/700Bold";
import { JetBrainsMono_400Regular } from "@expo-google-fonts/jetbrains-mono/400Regular";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ErroRequisicao } from "../api/cliente";
import { FAMILIAS } from "../logica/texto";
import { SessaoProvider } from "../sessao/SessaoContext";
import { Carregando } from "../ui/componentes";
import { ProvedorTema, useTema } from "../ui/tema";

function Raiz() {
  const { c, escuro } = useTema();
  return (
    <>
      <StatusBar style={escuro ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.canvas } }} />
    </>
  );
}

export default function RootLayout() {
  const [fontes, erroFontes] = useFonts({
    [FAMILIAS[400]]: Figtree_400Regular,
    [FAMILIAS[500]]: Figtree_500Medium,
    [FAMILIAS[600]]: Figtree_600SemiBold,
    [FAMILIAS[700]]: Figtree_700Bold,
    [FAMILIAS.mono]: JetBrainsMono_400Regular,
    [FAMILIAS.monoMedio]: JetBrainsMono_500Medium,
  });
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // 401/403/404 não adianta repetir
            retry: (n, e) =>
              !(e instanceof ErroRequisicao && [401, 403, 404].includes(e.status)) && n < 2,
            staleTime: 5_000,
          },
        },
      }),
  );
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={qc}>
        <ProvedorTema>
          {/* sem as fontes, segue com a do sistema em vez de travar a tela */}
          {fontes || erroFontes ? (
            <SessaoProvider>
              <Raiz />
            </SessaoProvider>
          ) : (
            <Carregando />
          )}
        </ProvedorTema>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
