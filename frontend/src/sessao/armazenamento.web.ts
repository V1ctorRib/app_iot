// Web: expo-secure-store nao existe no navegador; usa localStorage.
// (Para producao web, preferir cookies HttpOnly no backend.)
export const armazenamento = {
  ler: async (chave: string) => globalThis.localStorage?.getItem(chave) ?? null,
  gravar: async (chave: string, valor: string) => globalThis.localStorage?.setItem(chave, valor),
  apagar: async (chave: string) => globalThis.localStorage?.removeItem(chave),
};
