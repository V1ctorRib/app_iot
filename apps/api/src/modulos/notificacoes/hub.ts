import type { Perfil } from "../../compartilhado/tipos.js";

/** Evento enviado ao app pelo WebSocket. */
export interface EventoTempoReal {
  tipo:
    | "chamado.novo"
    | "chamado.atualizado"
    | "chamado.cancelado"
    | "chamado.removido"
    | "botoeira.atualizada"
    | "aviso.sem_rota"
    | "aviso.botoeira_offline"
    | "aviso.broker"
    | "aviso.novo_usuario"
    | "aviso.botoeira_desvinculada"
    | "aviso.sala_sem_chamado";
  dados: unknown;
}

interface SocketMinimo {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readyState: number;
}

interface Conexao {
  usuarioId: string;
  perfil: Perfil;
  areaIds: Set<string>;
  socket: SocketMinimo;
}

const ABERTO = 1;

/**
 * Entrega eventos em tempo real SOMENTE para quem tem a area (secao 8, item 3).
 * Gestor e administrador recebem tudo.
 */
export class HubTempoReal {
  private conexoes = new Set<Conexao>();

  registrar(
    usuarioId: string,
    perfil: Perfil,
    areaIds: string[],
    socket: SocketMinimo,
  ): () => void {
    const c: Conexao = { usuarioId, perfil, areaIds: new Set(areaIds), socket };
    this.conexoes.add(c);
    return () => this.conexoes.delete(c);
  }

  /** Envia para quem tem pelo menos uma das areas (e para gestao). */
  enviarParaAreas(areaIds: string[], evento: EventoTempoReal): void {
    const msg = JSON.stringify(evento);
    for (const c of this.conexoes) {
      if (c.perfil !== "agente" || areaIds.some((a) => c.areaIds.has(a))) this.enviar(c, msg);
    }
  }

  /** Envia so para quem tem perfil gestor/administrador. */
  enviarParaGestao(evento: EventoTempoReal): void {
    const msg = JSON.stringify(evento);
    for (const c of this.conexoes) if (c.perfil !== "agente") this.enviar(c, msg);
  }

  /** Derruba as conexoes do usuario (logout, desativacao, mudanca de areas). */
  desconectarUsuario(usuarioId: string, motivo = "sessao_encerrada"): void {
    for (const c of this.conexoes) {
      if (c.usuarioId === usuarioId) {
        c.socket.close(4001, motivo);
        this.conexoes.delete(c);
      }
    }
  }

  get total(): number {
    return this.conexoes.size;
  }

  private enviar(c: Conexao, msg: string): void {
    if (c.socket.readyState === ABERTO) c.socket.send(msg);
  }
}
