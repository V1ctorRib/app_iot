import type { Aprovacao, Escopo, Perfil, Permissao } from "@botoeira/contrato";
import type { Origem } from "./contexto.js";

export { STATUS_ABERTOS, type Perfil, type StatusChamado } from "@botoeira/contrato";

/** Usuario autenticado, recarregado do banco a cada requisicao (desativacao vale na hora). */
export interface UsuarioAtual {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  aprovacao: Aprovacao;
  areaIds: string[];
  permissoes: ReadonlySet<Permissao>;
  escopo: Escopo;
  /** A sessao do aparelho (familia), do JWT. */
  sessaoId: string;
  origem: Origem;
}
