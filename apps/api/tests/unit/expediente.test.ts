import { describe, expect, it } from "vitest";
import { dentroDoExpediente } from "../../src/modulos/notificacoes/expediente.js";

const SP = "America/Sao_Paulo";
// 2026-03-10 e uma terca-feira; Sao Paulo esta em UTC-3
const em = (hhmm: string, dia = "2026-03-10") => new Date(`${dia}T${hhmm}:00-03:00`);

describe("dentroDoExpediente", () => {
  it("sem dias configurados: 24 horas", () => {
    expect(dentroDoExpediente({ dias: null, foraDoExpediente: "normal" }, em("03:00"), SP)).toBe(
      true,
    );
  });

  it("faixa do dia, com o fim fora", () => {
    const e = {
      dias: { ter: [{ inicio: "07:00", fim: "19:00" }] },
      foraDoExpediente: "normal" as const,
    };
    expect(dentroDoExpediente(e, em("06:59"), SP)).toBe(false);
    expect(dentroDoExpediente(e, em("07:00"), SP)).toBe(true);
    expect(dentroDoExpediente(e, em("18:59"), SP)).toBe(true);
    expect(dentroDoExpediente(e, em("19:00"), SP)).toBe(false);
  });

  it("dia sem faixa: fora do expediente", () => {
    const e = {
      dias: { seg: [{ inicio: "07:00", fim: "19:00" }] },
      foraDoExpediente: "normal" as const,
    };
    expect(dentroDoExpediente(e, em("10:00"), SP)).toBe(false);
  });

  it("faixa que vira a meia-noite vale ate o fim no dia seguinte", () => {
    const e = {
      dias: { seg: [{ inicio: "22:00", fim: "06:00" }] },
      foraDoExpediente: "normal" as const,
    };
    expect(dentroDoExpediente(e, em("23:00", "2026-03-09"), SP)).toBe(true); // segunda
    expect(dentroDoExpediente(e, em("05:59"), SP)).toBe(true); // terca de madrugada
    expect(dentroDoExpediente(e, em("06:00"), SP)).toBe(false);
    expect(dentroDoExpediente(e, em("23:00"), SP)).toBe(false); // terca a noite: sem faixa
  });
});
