import type { DiaSemana } from "@botoeira/contrato";

const DIAS: DiaSemana[] = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const formatadores = new Map<string, Intl.DateTimeFormat>();

function formatador(fuso: string): Intl.DateTimeFormat {
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    });
    formatadores.set(fuso, f);
  }
  return f;
}

const SEMANA_EN: Record<string, DiaSemana> = {
  Sun: "dom",
  Mon: "seg",
  Tue: "ter",
  Wed: "qua",
  Thu: "qui",
  Fri: "sex",
  Sat: "sab",
};

export interface Local {
  /** AAAA-MM-DD no fuso */
  data: string;
  dia: DiaSemana;
  hora: number;
  minuto: number;
  /** Minutos desde a meia-noite local */
  minutos: number;
}

/** A data e a hora no fuso da operacao (America/Sao_Paulo por padrao). */
export function noFuso(d: Date, fuso: string): Local {
  const p = Object.fromEntries(
    formatador(fuso)
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  const hora = Number(p.hour);
  const minuto = Number(p.minute);
  return {
    data: `${p.year}-${p.month}-${p.day}`,
    dia: SEMANA_EN[p.weekday!] ?? DIAS[d.getUTCDay()]!,
    hora,
    minuto,
    minutos: hora * 60 + minuto,
  };
}

/** "HH:MM" -> minutos desde a meia-noite. */
export const minutosDe = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
};
