import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { cliente } from "../src/api";
import { criarRotasEmMemoria } from "../src/rotas";
import { ProvedorSessao } from "../src/sessao";

/** Abre o console numa rota, como no navegador (sessão, consultas e rotas de verdade). */
export async function abrir(rota: string) {
  await cliente.carregar();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = criarRotasEmMemoria(rota);
  const tela = render(
    <QueryClientProvider client={qc}>
      <ProvedorSessao>
        <RouterProvider router={router} />
      </ProvedorSessao>
    </QueryClientProvider>,
  );
  return { ...tela, router };
}
