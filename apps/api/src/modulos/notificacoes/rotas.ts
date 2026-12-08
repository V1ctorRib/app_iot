import type { FastifyInstance } from "fastify";
import type { Db } from "../../compartilhado/db.js";
import { usuarioDoToken } from "../autenticacao/plugin.js";
import type { HubTempoReal } from "./hub.js";

/**
 * WebSocket /ws?token=<tokenAcesso>
 * O servidor inscreve o usuario SOMENTE nas areas dele (secao 8, item 3).
 * Eventos: chamado.novo, chamado.atualizado, chamado.cancelado, chamado.removido,
 *          botoeira.atualizada, aviso.* (estes so para gestao).
 */
export function rotasTempoReal(app: FastifyInstance, db: Db, hub: HubTempoReal) {
  app.get("/ws", { websocket: true }, async (socket, req) => {
    const token = (req.query as { token?: string }).token ?? "";
    let remover: (() => void) | undefined;
    socket.on("close", () => remover?.());
    try {
      const u = await usuarioDoToken(app, db, token);
      // fechou enquanto o token era conferido: o "close" ja passou, nao registra uma conexao morta
      if (socket.readyState !== socket.OPEN) return;
      remover = hub.registrar(
        { usuarioId: u.id, sessaoId: u.sessaoId, permissoes: u.permissoes, escopo: u.escopo },
        socket,
      );
      socket.send(
        JSON.stringify({ tipo: "conectado", dados: { usuario: u.nome, areas: u.areaIds.length } }),
      );
    } catch {
      socket.close(4001, "nao_autenticado");
      return;
    }
    socket.on("message", (m: Buffer) => {
      if (m.toString() === "ping") socket.send("pong");
    });
  });
}
