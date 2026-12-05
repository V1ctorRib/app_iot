// Tipos do contrato da API do backend.
export type Perfil = "agente" | "gestor" | "administrador";
export type StatusChamado = "aguardando" | "a_caminho" | "atendido" | "cancelado";

export interface AreaResumo {
  id: string;
  codigo: string;
  nome: string;
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  ativo: boolean;
  areas: AreaResumo[];
}

export interface Chamado {
  id: string;
  origemId: string;
  sala: { codigo: string; nome: string };
  pedido: string;
  descricao: string;
  prioridade: "normal" | "alta";
  status: StatusChamado;
  tentativas: number;
  horaBotoeira: string | null;
  semRota: boolean;
  areas: AreaResumo[];
  recebidoEm: string;
  assumidoPor: { id: string; nome: string } | null;
  assumidoEm: string | null;
  concluidoEm: string | null;
  canceladoEm: string | null;
  /** A botoeira deixou de acompanhar o chamado (reiniciou ou a sala fez outro pedido). Ele continua valendo. */
  botoeiraDesvinculadaEm: string | null;
}

export interface EventoChamado {
  tipo: string;
  criadoEm: string;
  usuario: { id: string; nome: string } | null;
  area: { codigo: string; nome: string } | null;
  detalhe: Record<string, unknown> | null;
}

export type ChamadoDetalhe = Chamado & { eventos: EventoChamado[] };

export interface Botoeira {
  sala: { id: string; codigo: string; nome: string; ativa: boolean };
  status: "online" | "offline" | "desconhecido";
  estado: string | null;
  ultimoSinalEm: string | null;
}

export interface Sessao {
  tokenAcesso: string;
  tokenRenovacao: string;
  expiraEm: number; // epoch ms do token de acesso
  usuario: Usuario;
}

export interface ErroApi {
  codigo: string;
  mensagem: string;
  assumidoPor?: { nome: string };
}
