export type Perfil = 'agente' | 'gestor' | 'administrador';

/** Usuario autenticado, recarregado do banco a cada requisicao (desativacao vale na hora). */
export interface UsuarioAtual {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  areaIds: string[];
}

/** Gestor e administrador veem todas as areas (secao 8). */
export const veTodasAsAreas = (u: Pick<UsuarioAtual, 'perfil'>) => u.perfil !== 'agente';

export type StatusChamado = 'aguardando' | 'a_caminho' | 'atendido' | 'cancelado';
export const STATUS_ABERTOS: StatusChamado[] = ['aguardando', 'a_caminho'];
