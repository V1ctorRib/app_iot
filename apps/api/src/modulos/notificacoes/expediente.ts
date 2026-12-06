// Expediente (puro): o instante esta dentro do horario de atendimento da area? No fuso da operacao.
import type { Configuracoes } from "@botoeira/contrato";
import { minutosDe, noFuso } from "../../compartilhado/tempo.js";

/**
 * `dias: null` e 24 horas, todos os dias (como hoje). Dia ausente: sem expediente nesse dia. Uma
 * faixa que vira a meia-noite (22:00 a 06:00) vale no dia em que comeca, ate a meia-noite, e no dia
 * seguinte, da meia-noite ao fim.
 */
export function dentroDoExpediente(
  e: Configuracoes["expediente"],
  agora: Date,
  fuso: string,
): boolean {
  if (e.dias === null) return true;
  const l = noFuso(agora, fuso);
  const hoje = e.dias[l.dia] ?? [];
  if (
    hoje.some((f) => {
      const ini = minutosDe(f.inicio);
      const fim = minutosDe(f.fim);
      return ini < fim ? l.minutos >= ini && l.minutos < fim : l.minutos >= ini;
    })
  )
    return true;
  // a faixa da noite anterior que passou da meia-noite
  const ontem = noFuso(new Date(agora.getTime() - 24 * 3600_000), fuso).dia;
  return (e.dias[ontem] ?? []).some((f) => {
    const ini = minutosDe(f.inicio);
    const fim = minutosDe(f.fim);
    return ini >= fim && l.minutos < fim;
  });
}
