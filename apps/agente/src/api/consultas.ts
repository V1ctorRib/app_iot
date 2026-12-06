// Consultas e ações da API com React Query (cache + atualização pelo WebSocket).
// Cada chamada usa o endpoint do contrato: caminho, entrada e resposta tipados num lugar só.
import { endpoints, type ArgumentosDe } from "@botoeira/contrato";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./cliente";

export type FiltroChamados = NonNullable<ArgumentosDe<typeof endpoints.listarChamados>["consulta"]>;

/** Prefixos que um evento de chamado invalida (o tempo real e as ações usam os mesmos). */
export const CHAVES_DE_CHAMADO = [["chamados"], ["chamado"], ["meus"]] as const;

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

export function useMeusChamados(ativo = true) {
  return useQuery({
    queryKey: ["meus"],
    queryFn: () => api.chamar(endpoints.meusChamados),
    enabled: ativo,
    refetchInterval: 60_000,
  });
}

export function useAreas() {
  return useQuery({
    queryKey: ["areas"],
    queryFn: () => api.chamar(endpoints.listarAreas),
    staleTime: 5 * 60_000,
  });
}

export function useTurno(ativo: boolean) {
  return useQuery({
    queryKey: ["turno"],
    queryFn: () => api.chamar(endpoints.meuTurno),
    enabled: ativo,
  });
}

export function useDefinirTurno() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (emServico: boolean) =>
      api.chamar(endpoints.definirTurno, { corpo: { emServico } }),
    onSuccess: (t) => qc.setQueryData(["turno"], t),
    onSettled: () => qc.invalidateQueries({ queryKey: ["eu"] }),
  });
}

export function useAvisosAbertos(ativo: boolean) {
  return useQuery({
    queryKey: ["avisos"],
    queryFn: () => api.chamar(endpoints.listarAvisos, { consulta: { estado: "abertos" } }),
    enabled: ativo,
    refetchInterval: 60_000,
  });
}

export function useMinhasSessoes() {
  return useQuery({ queryKey: ["sessoes"], queryFn: () => api.chamar(endpoints.minhasSessoes) });
}

export function useAcoesDeSessao() {
  const qc = useQueryClient();
  const atualizar = () => qc.invalidateQueries({ queryKey: ["sessoes"] });
  return {
    encerrar: useMutation({
      mutationFn: (id: string) => api.chamar(endpoints.encerrarMinhaSessao, { params: { id } }),
      onSettled: atualizar,
    }),
    encerrarOutras: useMutation({
      mutationFn: () =>
        api.chamar(endpoints.encerrarMinhasSessoes, { corpo: { manterAtual: true } }),
      onSettled: atualizar,
    }),
  };
}

export type { ResultadoAcaoDto as ResultadoAcao } from "@botoeira/contrato";

export function useAcaoChamado() {
  const qc = useQueryClient();
  const atualizar = () => {
    for (const k of CHAVES_DE_CHAMADO) void qc.invalidateQueries({ queryKey: [...k] });
  };
  return {
    aCaminho: useMutation({
      mutationFn: (id: string) => api.chamar(endpoints.aCaminho, { params: { id } }),
      onSettled: atualizar,
    }),
    concluir: useMutation({
      mutationFn: (v: { id: string; observacao?: string; etiquetas?: string[] }) =>
        api.chamar(endpoints.concluir, {
          params: { id: v.id },
          corpo: { observacao: v.observacao, etiquetas: v.etiquetas },
        }),
      onSettled: atualizar,
    }),
    transferir: useMutation({
      mutationFn: (v: { id: string; area: string; motivo?: string }) =>
        api.chamar(endpoints.transferir, {
          params: { id: v.id },
          corpo: { area: v.area, motivo: v.motivo },
        }),
      onSettled: atualizar,
    }),
  };
}
