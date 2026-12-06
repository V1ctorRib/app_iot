import type { Escopo, EventoTempoReal, Permissao } from "@botoeira/contrato";

export type { EventoTempoReal } from "@botoeira/contrato";

interface SocketMinimo {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readyState: number;
}

/** O que a conexao guarda de quem conectou (permissoes e escopo no momento da conexao). */
export interface Assinante {
  usuarioId: string;
  /** A sessao do aparelho: encerrar a sessao derruba a conexao. */
  sessaoId?: string;
  permissoes: ReadonlySet<Permissao>;
  escopo: Escopo;
}

interface Conexao extends Assinante {
  socket: SocketMinimo;
}

const ABERTO = 1;

const alcanca = (c: Conexao, areaIds: readonly string[]) =>
  c.escopo.todas || areaIds.some((a) => (c.escopo as { areaIds: string[] }).areaIds.includes(a));

/**
 * Entrega eventos em tempo real SOMENTE para quem pode ver (regra 1 do projeto). Quem muda de
 * permissao ou de area e desconectado e reconecta ja com o escopo novo.
 */
export class HubTempoReal {
  private conexoes = new Set<Conexao>();

  /** Para a Saude: conexoes abertas e pessoas distintas. */
  estatisticas(): { conexoes: number; pessoas: number } {
    return {
      conexoes: this.conexoes.size,
      pessoas: new Set([...this.conexoes].map((c) => c.usuarioId)).size,
    };
  }

  registrar(a: Assinante, socket: SocketMinimo): () => void {
    const c: Conexao = { ...a, socket };
    this.conexoes.add(c);
    return () => this.conexoes.delete(c);
  }

  /** Chamados: para quem ve chamados e tem pelo menos uma das areas no escopo. */
  enviarParaAreas(areaIds: string[], evento: EventoTempoReal): void {
    const msg = JSON.stringify(evento);
    // O painel de parede so fica sabendo que algo mudou: o evento nunca leva dados (nem nomes)
    const painel = evento.tipo.startsWith("chamado.")
      ? JSON.stringify({ tipo: "painel.atualizado", dados: { em: new Date().toISOString() } })
      : null;
    for (const c of this.conexoes) {
      if (!alcanca(c, areaIds)) continue;
      if (c.permissoes.has("chamados.ver")) this.enviar(c, msg);
      else if (painel && c.permissoes.has("painel.ver")) this.enviar(c, painel);
    }
  }

  /** Avisos de toda a operacao: so para quem recebe avisos e ve todas as areas. */
  enviarParaGestao(evento: EventoTempoReal): void {
    const msg = JSON.stringify(evento);
    for (const c of this.conexoes)
      if (c.permissoes.has("avisos.receber") && c.escopo.todas) this.enviar(c, msg);
  }

  /**
   * Avisos: para quem recebe avisos e alcanca alguma area do aviso. Aviso sem area e da operacao
   * toda: so para quem ve todas as areas.
   */
  enviarAviso(areaIds: readonly string[], evento: EventoTempoReal): void {
    const msg = JSON.stringify(evento);
    for (const c of this.conexoes)
      if (
        c.permissoes.has("avisos.receber") &&
        (areaIds.length === 0 ? c.escopo.todas : alcanca(c, areaIds))
      )
        this.enviar(c, msg);
  }

  /** Para os aparelhos da propria pessoa (ex.: o turno mudou em outro aparelho). */
  enviarParaUsuario(usuarioId: string, evento: EventoTempoReal): void {
    const msg = JSON.stringify(evento);
    for (const c of this.conexoes) if (c.usuarioId === usuarioId) this.enviar(c, msg);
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

  /** Derruba as conexoes das sessoes encerradas (sem derrubar os outros aparelhos da pessoa). */
  desconectarSessoes(sessaoIds: string[], motivo = "sessao_encerrada"): void {
    const alvo = new Set(sessaoIds);
    for (const c of this.conexoes) {
      if (c.sessaoId && alvo.has(c.sessaoId)) {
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
