// Consultas e acoes da API com React Query (cache + atualizacao pelo WebSocket).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./cliente";
import type { AreaResumo, Botoeira, Chamado, ChamadoDetalhe, StatusChamado } from "./tipos";

export interface FiltroChamados {
  status?: StatusChamado[];
  de?: string;
  ate?: string;
  sala?: string;
  area?: string;
  ordem?: "fila" | "recentes";
}

function querystring(f: FiltroChamados) {
  const p = new URLSearchParams();
  if (f.status?.length) p.set("status", f.status.join(","));
  if (f.de) p.set("de", f.de);
  if (f.ate) p.set("ate", f.ate);
  if (f.sala) p.set("sala", f.sala);
  if (f.area) p.set("area", f.area);
  if (f.ordem) p.set("ordem", f.ordem);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function useChamados(f: FiltroChamados, opcoes: { refetchInterval?: number } = {}) {
  return useQuery({
    queryKey: ["chamados", f],
    queryFn: () => api.get<Chamado[]>(`/chamados${querystring(f)}`),
    // reserva caso o WebSocket caia (consulta periodica - secao 9)
    refetchInterval: opcoes.refetchInterval ?? 30_000,
  });
}

export function useChamado(id: string) {
  return useQuery({
    queryKey: ["chamado", id],
    queryFn: () => api.get<ChamadoDetalhe>(`/chamados/${id}`),
  });
}

export function useAreas() {
  return useQuery({
    queryKey: ["areas"],
    queryFn: () => api.get<AreaResumo[]>("/areas"),
    staleTime: 5 * 60_000,
  });
}

export function useBotoeiras() {
  return useQuery({
    queryKey: ["botoeiras"],
    queryFn: () => api.get<Botoeira[]>("/botoeiras"),
    refetchInterval: 30_000,
  });
}

export interface ResultadoAcao {
  chamado: Chamado;
  respostaEnviada: boolean;
}

export function useAcaoChamado() {
  const qc = useQueryClient();
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["chamados"] });
    qc.invalidateQueries({ queryKey: ["chamado"] });
  };
  return {
    aCaminho: useMutation({
      mutationFn: (id: string) => api.post<ResultadoAcao>(`/chamados/${id}/a-caminho`),
      onSettled: atualizar,
    }),
    concluir: useMutation({
      mutationFn: (id: string) => api.post<ResultadoAcao>(`/chamados/${id}/concluir`),
      onSettled: atualizar,
    }),
    transferir: useMutation({
      mutationFn: (v: { id: string; area: string }) =>
        api.post<Chamado>(`/chamados/${v.id}/transferir`, { area: v.area }),
      onSettled: atualizar,
    }),
  };
}
