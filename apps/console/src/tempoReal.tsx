// Tempo real: cada evento do WebSocket invalida as consultas que ele afeta, e cada tela busca de
// novo o que mostra. O servidor só manda eventos das áreas da pessoa; aqui nada é filtrado.
import { abrirTempoReal, type EstadoConexao } from "@botoeira/cliente-api";
import type { TipoEvento } from "@botoeira/contrato";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { cliente, invalidarPrefixos } from "./api";

const CHAMADOS = ["/operacao", "/chamados", "/painel", "/analise/visao-geral"];

/** Que consultas cada evento invalida (pelo começo da URL do endpoint). */
export const INVALIDA: Record<TipoEvento, string[]> = {
  conectado: [],
  "chamado.novo": CHAMADOS,
  "chamado.atualizado": CHAMADOS,
  "chamado.cancelado": CHAMADOS,
  // o chamado saiu da area (transferido): os avisos dele tambem saem
  "chamado.removido": [...CHAMADOS, "/avisos"],
  "botoeira.atualizada": ["/operacao", "/botoeiras", "/sistema", "/painel"],
  "aviso.novo": ["/avisos", "/operacao"],
  "aviso.atualizado": ["/avisos"],
  "aviso.resolvido": ["/avisos", "/operacao"],
  "turno.atualizado": ["/operacao", "/eu/turno"],
  "painel.atualizado": ["/painel"],
};

const Contexto = createContext<EstadoConexao>("conectando");

export function ProvedorTempoReal({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [estado, setEstado] = useState<EstadoConexao>("conectando");
  useEffect(
    () =>
      abrirTempoReal({
        url: () => cliente.urlTempoReal(),
        aoEvento: (e) => void invalidarPrefixos(qc, INVALIDA[e.tipo] ?? []),
        aoEstado: (s) => {
          setEstado(s);
          // voltou depois de cair: o que mudou nesse meio tempo não chegou por evento
          if (s === "conectado") void qc.invalidateQueries();
        },
      }),
    [qc],
  );
  return <Contexto.Provider value={estado}>{children}</Contexto.Provider>;
}

export const useConexao = () => useContext(Contexto);
