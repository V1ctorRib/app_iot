// Consultas e ações da API com React Query (cache + atualização pelo WebSocket).
// Cada chamada usa o endpoint do contrato: caminho, entrada e resposta tipados num lugar só.
import { endpoints, type ArgumentosDe } from "@botoeira/contrato";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./cliente";

export type FiltroChamados = NonNullable<ArgumentosDe<typeof endpoints.listarChamados>["consulta"]>;

export function useChamados(f: FiltroChamados, opcoes: { refetchInterval?: number } = {}) {
  return useQuery({
    queryKey: ["chamados", f],
    queryFn: () => api.chamar(endpoints.listarChamados, { consulta: f }),
    // reserva caso o WebSocket caia (consulta periódica, seção 9)
    refetchInterval: opcoes.refetchInterval ?? 30_000,
  });
}

export function useChamado(id: string) {
  return useQuery({
    queryKey: ["chamado", id],
    queryFn: () => api.chamar(endpoints.detalharChamado, { params: { id } }),
  });
}

export function useAreas() {
  return useQuery({
    queryKey: ["areas"],
    queryFn: () => api.chamar(endpoints.listarAreas),
    staleTime: 5 * 60_000,
  });
}

export function useBotoeiras() {
  return useQuery({
    queryKey: ["botoeiras"],
    queryFn: () => api.chamar(endpoints.listarBotoeiras),
    refetchInterval: 30_000,
  });
}

export type { ResultadoAcaoDto as ResultadoAcao } from "@botoeira/contrato";

export function useAcaoChamado() {
  const qc = useQueryClient();
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["chamados"] });
    qc.invalidateQueries({ queryKey: ["chamado"] });
  };
  return {
    aCaminho: useMutation({
      mutationFn: (id: string) => api.chamar(endpoints.aCaminho, { params: { id } }),
      onSettled: atualizar,
    }),
    concluir: useMutation({
      mutationFn: (id: string) => api.chamar(endpoints.concluir, { params: { id }, corpo: {} }),
      onSettled: atualizar,
    }),
    transferir: useMutation({
      mutationFn: (v: { id: string; area: string }) =>
        api.chamar(endpoints.transferir, { params: { id: v.id }, corpo: { area: v.area } }),
      onSettled: atualizar,
    }),
  };
}
