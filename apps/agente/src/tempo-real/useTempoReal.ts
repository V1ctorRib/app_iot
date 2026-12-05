// WebSocket com o backend: atualiza a fila na hora (RF02). O servidor so manda
// eventos das areas do usuario. Reconecta sozinho; push e consulta periodica sao a reserva.
import { useQueryClient } from "@tanstack/react-query";
import { createAudioPlayer } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { api } from "../api/cliente";
import type { ChamadoDto as Chamado } from "@botoeira/contrato";
import { notificarChamadoLocal } from "../notificacoes/push";
import { preferencias } from "../sessao/preferencias";

export type EstadoConexao = "conectando" | "conectado" | "desconectado";

let somAviso: ReturnType<typeof createAudioPlayer> | null = null;

/**
 * Chamado novo da area do usuario:
 *  - celular: notificacao do sistema (som + vibracao + banner), via canal Android;
 *    emergencia sempre notifica, mesmo com som/vibracao desligados em Ajustes;
 *  - web: bipe curto (o navegador nao tem notificacao deste app).
 */
function avisarChamadoNovo(c: Chamado) {
  const p = preferencias();
  const emergencia = c.prioridade === "alta";
  if (Platform.OS !== "web") {
    if (emergencia || p.som || p.vibracao) void notificarChamadoLocal(c);
    return;
  }
  if (p.som && !emergencia) {
    try {
      somAviso ??= createAudioPlayer(require("../../assets/sons/aviso.wav"));
      somAviso.seekTo(0);
      somAviso.play();
    } catch {
      /* navegador pode bloquear audio sem interacao */
    }
  }
}

export function useTempoReal(ativo: boolean, aoAviso: (texto: string) => void): EstadoConexao {
  const qc = useQueryClient();
  const [estado, setEstado] = useState<EstadoConexao>("conectando");
  const avisoRef = useRef(aoAviso);
  avisoRef.current = aoAviso;

  useEffect(() => {
    if (!ativo) return;
    let ws: WebSocket | null = null;
    let encerrado = false;
    let tentativas = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const atualizarChamados = () => {
      qc.invalidateQueries({ queryKey: ["chamados"] });
      qc.invalidateQueries({ queryKey: ["chamado"] });
    };

    async function conectar() {
      if (encerrado) return;
      setEstado("conectando");
      const url = await api.urlTempoReal();
      if (!url || encerrado) {
        setEstado("desconectado");
        return;
      }
      ws = new WebSocket(url);
      ws.onopen = () => {
        tentativas = 0;
        setEstado("conectado");
        atualizarChamados(); // pega o que chegou enquanto estava desconectado
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data !== "string" || ev.data === "pong") return;
        let msg: { tipo: string; dados: unknown };
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.tipo.startsWith("chamado.")) {
          atualizarChamados();
          const c = msg.dados as Chamado;
          if (msg.tipo === "chamado.novo") avisarChamadoNovo(c);
        } else if (msg.tipo === "botoeira.atualizada") {
          qc.invalidateQueries({ queryKey: ["botoeiras"] });
        } else if (msg.tipo === "aviso.sem_rota") {
          const d = msg.dados as { pedido: string };
          avisoRef.current(`Pedido "${d.pedido}" sem rota foi para a Triagem. Cadastre a rota.`);
        } else if (msg.tipo === "aviso.botoeira_offline") {
          const d = msg.dados as { sala: { nome: string } };
          avisoRef.current(`Botoeira da ${d.sala.nome} está offline.`);
          qc.invalidateQueries({ queryKey: ["botoeiras"] });
        } else if (msg.tipo === "aviso.novo_usuario") {
          const d = msg.dados as { nome: string; area: string };
          avisoRef.current(`Novo usuário: ${d.nome} entrou na área ${d.area}.`);
        } else if (msg.tipo === "aviso.botoeira_desvinculada") {
          const d = msg.dados as {
            sala: { nome: string };
            descricao: string;
            prioridade: string;
            motivo: string;
          };
          const porque = d.motivo === "reinicio" ? "voltou à tela inicial" : "recebeu outro pedido";
          avisoRef.current(
            `${d.prioridade === "alta" ? "EMERGÊNCIA: " : ""}a botoeira da ${d.sala.nome} ${porque} e não acompanha mais "${d.descricao}". O chamado continua aberto.`,
          );
        } else if (msg.tipo === "aviso.sala_sem_chamado") {
          const d = msg.dados as { sala: { nome: string } };
          avisoRef.current(
            `${d.sala.nome} mostra "aguardando", mas não há chamado aberto da sala: o pedido não chegou ou a botoeira não soube do fim. Vá até a sala.`,
          );
          qc.invalidateQueries({ queryKey: ["botoeiras"] });
        } else if (msg.tipo === "aviso.broker") {
          const d = msg.dados as { conectado: boolean };
          avisoRef.current(
            d.conectado
              ? "Servidor reconectado às botoeiras."
              : "Servidor perdeu a conexão com as botoeiras!",
          );
        }
      };
      ws.onclose = () => {
        setEstado("desconectado");
        if (encerrado) return;
        const espera = Math.min(30_000, 1000 * 2 ** tentativas++);
        timer = setTimeout(conectar, espera);
      };
      ws.onerror = () => ws?.close();
    }

    conectar();
    const ping = setInterval(() => {
      if (ws?.readyState === WebSocket.OPEN) ws.send("ping");
    }, 25_000);
    // voltando do segundo plano: reconecta na hora
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active" && ws?.readyState !== WebSocket.OPEN) {
        clearTimeout(timer);
        tentativas = 0;
        if (ws) {
          ws.onclose = null;
          ws.close();
        }
        conectar();
      }
    });

    return () => {
      encerrado = true;
      clearTimeout(timer);
      clearInterval(ping);
      sub.remove();
      ws?.close();
    };
  }, [ativo, qc]);

  return estado;
}
