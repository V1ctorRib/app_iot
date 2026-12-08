// Cliente da API do console. A sessão fica no localStorage com o prefixo "botoeira.console", para
// não se misturar com a do app do agente servido na mesma origem (/app).
import { ClienteApi, ErroRequisicao, type Armazenamento } from "@botoeira/cliente-api";
import type { ArgumentosDe, Endpoint, RespostaDe } from "@botoeira/contrato";
import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";

const armazenamento: Armazenamento = {
  ler: async (k) => localStorage.getItem(k),
  gravar: async (k, v) => localStorage.setItem(k, v),
  apagar: async (k) => localStorage.removeItem(k),
};

/** Servido pela API: a mesma origem. No Vite (pnpm dev): VITE_API_URL ou a API local. */
export const servidorPadrao =
  import.meta.env.VITE_API_URL ??
  (import.meta.env.DEV ? "http://localhost:3000" : window.location.origin);

export const cliente = new ClienteApi({
  armazenamento,
  prefixo: "botoeira.console",
  servidorPadrao,
});

/** A chave de cache é a URL do endpoint e os argumentos: o tempo real invalida pelo começo da URL. */
export const chaveDe = (e: Endpoint, args?: unknown) => [e.url, args ?? {}] as const;

/** Consulta tipada pelo contrato. */
export function useConsulta<E extends Endpoint>(
  e: E,
  args?: ArgumentosDe<E>,
  opcoes?: Omit<UseQueryOptions<RespostaDe<E>, ErroRequisicao>, "queryKey" | "queryFn">,
) {
  return useQuery<RespostaDe<E>, ErroRequisicao>({
    queryKey: chaveDe(e, args),
    queryFn: () => cliente.chamar(e, args),
    ...opcoes,
  });
}

/**
 * Ação tipada pelo contrato. Ao terminar, invalida as consultas cujas URLs começam com os prefixos
 * dados (ex.: ["/admin/usuarios"]).
 */
export function useAcao<E extends Endpoint>(e: E, invalidar: string[] = []) {
  const qc = useQueryClient();
  return useMutation<RespostaDe<E>, ErroRequisicao, ArgumentosDe<E>>({
    mutationFn: (args) => cliente.chamar(e, args),
    onSuccess: () => invalidarPrefixos(qc, invalidar),
  });
}

export function invalidarPrefixos(qc: ReturnType<typeof useQueryClient>, prefixos: string[]) {
  if (!prefixos.length) return Promise.resolve();
  return qc.invalidateQueries({
    predicate: (q) => prefixos.some((p) => String(q.queryKey[0]).startsWith(p)),
  });
}

/** Baixa um CSV de um endpoint autenticado (o token vai no cabeçalho, não na URL). */
export async function baixarCsv(caminho: string, nomeArquivo: string) {
  const token = await cliente.tokenValido();
  const r = await fetch(`${cliente.urlServidor}${caminho}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!r.ok) throw new Error(`Não foi possível exportar (erro ${r.status}).`);
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  a.click();
  URL.revokeObjectURL(url);
}
