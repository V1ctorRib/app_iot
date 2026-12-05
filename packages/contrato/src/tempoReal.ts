import type { ChamadoDto } from "./chamados.js";
import type { BotoeiraDto } from "./salas.js";

/**
 * Eventos que o servidor manda pelo WebSocket (/ws?token=). O servidor só entrega a quem pode ver
 * as áreas do evento (regra 1 do projeto); o app nunca filtra por conta própria.
 */
export interface EventosTempoReal {
  conectado: { usuario: string; areas: number };
  "chamado.novo": ChamadoDto;
  "chamado.atualizado": ChamadoDto;
  "chamado.cancelado": ChamadoDto;
  "chamado.removido": { id: string };
  "botoeira.atualizada": BotoeiraDto;
  "aviso.sem_rota": { pedido: string; chamadoId: string };
  "aviso.botoeira_offline": { sala: { codigo: string; nome: string } };
  "aviso.sala_sem_chamado": { sala: { codigo: string; nome: string }; minutos: number };
  "aviso.broker": { conectado: boolean };
  "aviso.novo_usuario": { nome: string; email: string; area: string };
  "aviso.botoeira_desvinculada": {
    chamadoId: string;
    sala: { codigo: string; nome: string };
    descricao: string;
    prioridade: "normal" | "alta";
    motivo: "reinicio" | "pedido_novo";
  };
}

export type TipoEvento = keyof EventosTempoReal;

/** Mensagem do WebSocket: { tipo, dados }, com os dados tipados pelo tipo. */
export type EventoTempoReal = {
  [T in TipoEvento]: { tipo: T; dados: EventosTempoReal[T] };
}[TipoEvento];
