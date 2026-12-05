import type { Perfil } from "@botoeira/contrato";

export { STATUS_ABERTOS, type Perfil, type StatusChamado } from "@botoeira/contrato";

/** Usuario autenticado, recarregado do banco a cada requisicao (desativacao vale na hora). */
export interface UsuarioAtual {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  areaIds: string[];
}

/** Gestor e administrador veem todas as areas (secao 8). */
export const veTodasAsAreas = (u: Pick<UsuarioAtual, "perfil">) => u.perfil !== "agente";
