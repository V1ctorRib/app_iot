import { PADROES_DE_CONFIGURACAO as P } from "@botoeira/contrato";
import { describe, expect, it } from "vitest";
import {
  escolherDestinatarios,
  type Candidato,
  type EntradaDestinatarios,
} from "../../src/modulos/notificacoes/destinatarios.js";

const pessoa = (id: string, perfil: Candidato["perfil"], areaIds: string[], emServico = false) => ({
  id,
  perfil,
  areaIds,
  emServico,
});
const base = (over: Partial<EntradaDestinatarios> = {}, regras = {}): EntradaDestinatarios => ({
  prioridade: "normal",
  areaIds: ["limpeza"],
  emergencia: P.emergencia,
  regras: () => ({
    dentroDoExpediente: true,
    expediente: P.expediente,
    notificacao: P.notificacao,
    ...regras,
  }),
  candidatos: [
    pessoa("ana", "agente", ["limpeza"], true),
    pessoa("bia", "agente", ["limpeza"]),
    pessoa("lia", "lider", ["limpeza"]),
    pessoa("rui", "agente", ["ti"], true),
    pessoa("gil", "gestor", ["gestao"]),
    pessoa("adm", "administrador", []),
  ],
  ...over,
});

describe("escolherDestinatarios", () => {
  it("normal: so quem esta em servico na area", () => {
    expect(escolherDestinatarios(base()).usuarioIds).toEqual(["ana"]);
  });

  it("ninguem em servico: a area toda (padrao, como antes dos turnos)", () => {
    const r = escolherDestinatarios(
      base({ candidatos: base().candidatos.map((c) => ({ ...c, emServico: false })) }),
    );
    expect(r.usuarioIds).toEqual(["ana", "bia", "lia"]);
    expect(r.ninguemEmServico).toEqual(["limpeza"]);
  });

  it("ninguem em servico com a reserva nos lideres; sem lider, vai para a gestao", () => {
    const fora = base().candidatos.map((c) => ({ ...c, emServico: false }));
    const regra = {
      notificacao: { respeitarTurnos: true, semNinguemEmServico: "lideres" as const },
    };
    expect(escolherDestinatarios(base({ candidatos: fora }, regra)).usuarioIds).toEqual(["lia"]);
    const semLider = fora.filter((c) => c.id !== "lia");
    expect(escolherDestinatarios(base({ candidatos: semLider }, regra)).usuarioIds).toEqual([
      "adm",
      "gil",
    ]);
  });

  it("sem respeitar turnos: a area toda", () => {
    const r = escolherDestinatarios(
      base({}, { notificacao: { respeitarTurnos: false, semNinguemEmServico: "todos" } }),
    );
    expect(r.usuarioIds).toEqual(["ana", "bia", "lia"]);
  });

  it.each([
    ["normal", ["ana"]],
    ["lideres", ["lia"]],
    ["gestao", ["adm", "gil"]],
    ["ninguem", []],
  ] as const)("fora do expediente, %s", (fora, esperado) => {
    const r = escolherDestinatarios(
      base({}, { dentroDoExpediente: false, expediente: { dias: {}, foraDoExpediente: fora } }),
    );
    expect(r.usuarioIds).toEqual(esperado);
    expect(r.foraDoExpediente).toEqual(["limpeza"]);
  });

  it("emergencia ignora o expediente e vai para quem esta em servico", () => {
    const r = escolherDestinatarios(
      base(
        { prioridade: "alta" },
        { dentroDoExpediente: false, expediente: { dias: {}, foraDoExpediente: "ninguem" } },
      ),
    );
    expect(r.usuarioIds).toEqual(["ana"]);
  });

  it("emergencia sem ninguem em servico, ou com todosDaAreaSempre: a area toda", () => {
    const fora = base().candidatos.map((c) => ({ ...c, emServico: false }));
    expect(
      escolherDestinatarios(base({ prioridade: "alta", candidatos: fora })).usuarioIds,
    ).toEqual(["ana", "bia", "lia"]);
    expect(
      escolherDestinatarios(
        base({
          prioridade: "alta",
          emergencia: { metaRespostaMin: null, todosDaAreaSempre: true },
        }),
      ).usuarioIds,
    ).toEqual(["ana", "bia", "lia"]);
  });

  it("varias areas: cada uma com a propria regra, sem repetir pessoa", () => {
    const r = escolherDestinatarios(base({ areaIds: ["limpeza", "ti"] }));
    expect(r.usuarioIds).toEqual(["ana", "rui"]);
  });
});
