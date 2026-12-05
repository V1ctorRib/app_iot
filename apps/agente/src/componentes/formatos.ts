import { useEffect, useState } from "react";
import type { StatusChamado } from "@botoeira/contrato";
import { cores, type NomeIcone } from "../tema";

export function decorrido(desdeIso: string, agora = Date.now(), ateIso?: string | null): string {
  const fim = ateIso ? new Date(ateIso).getTime() : agora;
  const seg = Math.max(0, Math.floor((fim - new Date(desdeIso).getTime()) / 1000));
  if (seg < 60) return `${seg}s`;
  const min = Math.floor(seg / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h}h ${min % 60}min` : `${Math.floor(h / 24)}d ${h % 24}h`;
}

export const hora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "--:--";

export const dataHora = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";

/** Atualiza a tela periodicamente (tempo decorrido). */
export function useAgora(intervaloMs = 15_000): number {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), intervaloMs);
    return () => clearInterval(t);
  }, [intervaloMs]);
  return agora;
}

export const STATUS: Record<
  StatusChamado,
  { rotulo: string; cor: string; fundo: string; icone: NomeIcone }
> = {
  aguardando: {
    rotulo: "Aguardando",
    cor: cores.aviso,
    fundo: cores.avisoFundo,
    icone: "hourglass-outline",
  },
  a_caminho: { rotulo: "A caminho", cor: cores.info, fundo: cores.infoFundo, icone: "walk" },
  atendido: {
    rotulo: "Atendido",
    cor: cores.sucesso,
    fundo: cores.sucessoFundo,
    icone: "checkmark-circle",
  },
  cancelado: { rotulo: "Cancelado", cor: cores.suave, fundo: "#E2E8F0", icone: "close-circle" },
};

export const EVENTO: Record<string, { rotulo: string; icone: NomeIcone; cor: string }> = {
  criado: { rotulo: "Enviado pela sala", icone: "radio-button-on", cor: cores.primaria },
  reenviado: { rotulo: "Reenviado pela botoeira", icone: "repeat", cor: cores.aviso },
  sem_rota: { rotulo: "Sem rota: foi para a Triagem", icone: "help-buoy", cor: "#CA8A04" },
  a_caminho: { rotulo: "A caminho", icone: "walk", cor: cores.info },
  concluido: { rotulo: "Atendido", icone: "checkmark-circle", cor: cores.sucesso },
  cancelado: { rotulo: "Cancelado pela sala", icone: "close-circle", cor: cores.suave },
  transferido: { rotulo: "Transferido", icone: "swap-horizontal", cor: "#7C3AED" },
  encerrado_na_botoeira: { rotulo: "Encerrado na botoeira", icone: "power", cor: cores.suave },
  resposta_nao_enviada: {
    rotulo: "Botoeira não foi avisada",
    icone: "cloud-offline",
    cor: cores.perigo,
  },
  reenvio_ignorado: { rotulo: "Reenvio ignorado", icone: "repeat", cor: cores.suave },
  botoeira_desvinculada: {
    rotulo: "Botoeira deixou de acompanhar",
    icone: "unlink",
    cor: cores.aviso,
  },
  botoeira_revinculada: {
    rotulo: "Botoeira voltou a acompanhar",
    icone: "link",
    cor: cores.sucesso,
  },
};

/** Por que a botoeira deixou de acompanhar o chamado (detalhe do evento botoeira_desvinculada). */
export const MOTIVO_DESVINCULO: Record<string, string> = {
  reinicio: "a botoeira voltou à tela inicial (reinício ou cancelamento sem rede)",
  pedido_novo: "a sala fez outro pedido",
};

/** Selo para chamados que a botoeira nao acompanha mais (so enquanto o chamado esta aberto). */
export const SELO_DESVINCULADO = {
  texto: "Botoeira não acompanha mais",
  icone: "unlink" as NomeIcone,
  cor: cores.aviso,
  fundo: cores.avisoFundo,
};
export const ROTULO_EVENTO: Record<string, string> = Object.fromEntries(
  Object.entries(EVENTO).map(([k, v]) => [k, v.rotulo]),
);

export function saudacao(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function inicioDoDia(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.toISOString();
}
