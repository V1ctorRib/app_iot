/** Junta classes, ignorando vazias. */
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export type Cor = "azul" | "verde" | "laranja" | "vermelho" | "roxo" | "rosa" | "tinta" | "cinza";
