import { describe, expect, it, vi } from "vitest";
import { abrirTempoReal, type EstadoConexao } from "../src/tempoReal.js";

/** Socket de mentira: o teste decide quando ele abre, o que chega e quando fecha. */
class SocketFalso {
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  send = vi.fn();
  close = vi.fn();
  abrir() {
    this.readyState = 1;
    this.onopen?.();
  }
  receber(dados: unknown) {
    this.onmessage?.({ data: typeof dados === "string" ? dados : JSON.stringify(dados) });
  }
}

async function conectar() {
  const sockets: SocketFalso[] = [];
  const estados: EstadoConexao[] = [];
  const eventos: string[] = [];
  const encerrar = abrirTempoReal({
    url: () => Promise.resolve("ws://teste/ws?token=x"),
    criarSocket: () => {
      const s = new SocketFalso();
      sockets.push(s);
      return s as unknown as WebSocket;
    },
    aoEvento: (e) => eventos.push(e.tipo),
    aoEstado: (s) => estados.push(s),
  });
  await vi.waitFor(() => expect(sockets).toHaveLength(1));
  return { socket: sockets[0]!, estados, eventos, encerrar };
}

describe("abrirTempoReal", () => {
  it("só fica conectado quando o servidor confirma a inscrição, não quando o socket abre", async () => {
    const { socket, estados, encerrar } = await conectar();

    // O socket abriu, mas o servidor ainda confere o token: um evento agora não chegaria, então
    // quem busca tudo de novo ao conectar não pode buscar ainda
    socket.abrir();
    expect(estados).toEqual(["conectando"]);

    socket.receber({ tipo: "conectado", dados: { usuario: "Gestor", areas: 0 } });
    expect(estados).toEqual(["conectando", "conectado"]);
    encerrar();
  });

  it("entrega os eventos, o de conexão inclusive, e ignora o pong e o que não é JSON", async () => {
    const { socket, eventos, encerrar } = await conectar();
    socket.abrir();
    socket.receber({ tipo: "conectado", dados: { usuario: "Gestor", areas: 0 } });
    socket.receber("pong");
    socket.receber("{quebrado");
    socket.receber({ tipo: "chamado.novo", dados: {} });
    expect(eventos).toEqual(["conectado", "chamado.novo"]);
    encerrar();
  });
});
