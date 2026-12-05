import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ErroRequisicao } from "../api/cliente";
import { SessaoProvider } from "../sessao/SessaoContext";

export default function RootLayout() {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // 401/404 nao adianta repetir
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
        <SessaoProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }} />
        </SessaoProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
