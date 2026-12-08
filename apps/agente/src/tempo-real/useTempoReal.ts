// WebSocket com o backend: atualiza a fila na hora (RF02). O servidor só manda eventos das áreas
// do usuário; o app não filtra nada. Reconecta sozinho (@botoeira/cliente-api); push e consulta
// periódica são a reserva.
import { abrirTempoReal, type EstadoConexao } from "@botoeira/cliente-api";
import type { ChamadoDto as Chamado, EventoTempoReal } from "@botoeira/contrato";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createAudioPlayer } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { api } from "../api/cliente";
import { CHAVES_DE_CHAMADO } from "../api/consultas";
import { notificarChamadoLocal } from "../notificacoes/push";
import { preferencias } from "../sessao/preferencias";

export type { EstadoConexao };

let somAviso: ReturnType<typeof createAudioPlayer> | null = null;

/**
 * Chamado novo da área do usuário:
 *  - celular: notificação do sistema (som + vibração + banner), via canal Android;
 *    emergência sempre notifica, mesmo com som/vibração desligados no Perfil;
 *  - web: bipe curto (o navegador não tem notificação deste app).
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
      void somAviso.seekTo(0);
      somAviso.play();
    } catch {
      /* o navegador pode bloquear áudio sem interação */
    }
  }
}

const atualizarChamados = (qc: QueryClient) => {
  for (const k of CHAVES_DE_CHAMADO) void qc.invalidateQueries({ queryKey: [...k] });
};

/** O que cada evento muda no app. Avisos abertos aparecem numa faixa no topo. */
export function tratarEvento(qc: QueryClient, e: EventoTempoReal, aoAviso: (t: string) => void) {
  switch (e.tipo) {
    case "chamado.novo":
      atualizarChamados(qc);
      avisarChamadoNovo(e.dados);
      return;
    case "chamado.atualizado":
    case "chamado.cancelado":
      atualizarChamados(qc);
      return;
    case "chamado.removido":
      // transferido para outra area: os avisos dele tambem saem
      atualizarChamados(qc);
      void qc.invalidateQueries({ queryKey: ["avisos"] });
      return;
    case "aviso.novo":
      void qc.invalidateQueries({ queryKey: ["avisos"] });
      aoAviso(`${e.dados.titulo}: ${e.dados.texto}`);
      return;
    case "aviso.atualizado":
    case "aviso.resolvido":
      void qc.invalidateQueries({ queryKey: ["avisos"] });
      return;
    case "turno.atualizado":
      qc.setQueryData(["turno"], e.dados);
      void qc.invalidateQueries({ queryKey: ["eu"] });
      return;
    default:
      return;
  }
}

export function useTempoReal(ativo: boolean, aoAviso: (texto: string) => void): EstadoConexao {
  const qc = useQueryClient();
  const [estado, setEstado] = useState<EstadoConexao>("conectando");
  const avisoRef = useRef(aoAviso);
  avisoRef.current = aoAviso;
  const [geracao, setGeracao] = useState(0);

  // Voltando do segundo plano, refaz a conexão na hora (o sistema pode ter fechado o socket)
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") setGeracao((g) => g + 1);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!ativo) return;
    return abrirTempoReal({
      url: () => api.urlTempoReal(),
      aoEvento: (e) => tratarEvento(qc, e, (t) => avisoRef.current(t)),
      aoEstado: (s) => {
        setEstado(s);
        if (s === "conectado") {
          // pega o que mudou enquanto estava desconectado (e permissões trocadas no servidor)
          atualizarChamados(qc);
          void qc.invalidateQueries({ queryKey: ["eu"] });
          void qc.invalidateQueries({ queryKey: ["turno"] });
        }
      },
    });
  }, [ativo, qc, geracao]);

  return estado;
}
