import type { ChamadoDto } from "./chamados.js";
import type { TurnoDto } from "./autenticacao.js";
import type { AvisoDto } from "./avisos.js";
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
  "aviso.novo": AvisoDto;
  "aviso.atualizado": AvisoDto;
  "aviso.resolvido": AvisoDto;
  /** Para a própria pessoa (os outros aparelhos dela). */
  "turno.atualizado": TurnoDto;
  /** Para o painel de parede: algo mudou, busque /painel/estado de novo. Nunca leva dados. */
  "painel.atualizado": { em: string };
}

export type TipoEvento = keyof EventosTempoReal;

/** Mensagem do WebSocket: { tipo, dados }, com os dados tipados pelo tipo. */
export type EventoTempoReal = {
  [T in TipoEvento]: { tipo: T; dados: EventosTempoReal[T] };
}[TipoEvento];
