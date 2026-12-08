import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "./estilos.css";
import { criarRotas } from "./rotas";
import { ProvedorSessao } from "./sessao";

const qc = new QueryClient({
  defaultOptions: {
    // o tempo real invalida o que mudou; sem ele, uma busca nova a cada minuto
    queries: { staleTime: 30_000, refetchInterval: 60_000, retry: 1 },
  },
});

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <ProvedorSessao>
        <RouterProvider router={criarRotas()} />
      </ProvedorSessao>
    </QueryClientProvider>
  </StrictMode>,
);
