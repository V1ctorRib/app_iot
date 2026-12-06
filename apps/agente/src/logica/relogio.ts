// Hora e relógio da tela. O relógio atualiza o tempo de espera dos cartões sem buscar nada.
import { useEffect, useState } from "react";

export const hora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "--:--";

/** "hoje, 18:40", "ontem, 18:40" ou "12/03, 18:40". */
export function quando(iso: string, agora = new Date()): string {
  const d = new Date(iso);
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(agora) - dia(d)) / 86_400_000);
  const h = hora(iso);
  if (dias === 0) return `hoje, ${h}`;
  if (dias === 1) return `ontem, ${h}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, ${h}`;
}

/** Atualiza a tela periodicamente (tempo decorrido). */
export function useAgora(intervaloMs = 15_000): number {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), intervaloMs);
    return () => clearInterval(t);
  }, [intervaloMs]);
  return agora;
}
