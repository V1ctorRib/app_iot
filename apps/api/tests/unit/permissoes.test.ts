import { PERFIS, PERMISSOES } from "@botoeira/contrato";
import { describe, expect, it } from "vitest";
import {
  PERMISSOES_DO_PERFIL,
  perfisCom,
  permissoesDe,
} from "../../src/modulos/permissoes/catalogo.js";
import { alcanca, areasDoEscopo, escopoDe } from "../../src/modulos/permissoes/escopo.js";

describe("catalogo de permissoes", () => {
  it("toda permissao do catalogo e de algum perfil", () => {
    for (const p of PERMISSOES) expect(perfisCom(p).length, p).toBeGreaterThan(0);
  });

  it("segue a tabela do desenho do backend", () => {
    expect(perfisCom("chamados.ver_todas_areas")).toEqual(["gestor", "administrador"]);
    expect(perfisCom("chamados.concluir_de_outros")).toEqual(["lider", "gestor", "administrador"]);
    expect(perfisCom("usuarios.aprovar")).toEqual(["lider", "administrador"]);
    expect(perfisCom("usuarios.gerir")).toEqual(["administrador"]);
    expect(perfisCom("turnos.registrar")).toEqual(["agente", "lider", "gestor"]);
    expect(perfisCom("painel.ver")).toEqual(["gestor", "administrador", "painel"]);
    expect([...PERMISSOES_DO_PERFIL.painel]).toEqual(["painel.ver"]);
  });

  it("quem nao foi aprovado fica sem permissoes", () => {
    for (const perfil of PERFIS) {
      expect(permissoesDe(perfil, "pendente").size).toBe(0);
      expect(permissoesDe(perfil, "recusado").size).toBe(0);
    }
  });

  it("escopo: a gestao ve todas as areas, o lider so as dele", () => {
    const gestor = { escopo: escopoDe(PERMISSOES_DO_PERFIL.gestor, ["a"]) };
    const lider = { escopo: escopoDe(PERMISSOES_DO_PERFIL.lider, ["a"]) };
    expect(areasDoEscopo(gestor)).toBeNull();
    expect(areasDoEscopo(lider)).toEqual(["a"]);
    expect(alcanca(lider, ["b", "a"])).toBe(true);
    expect(alcanca(lider, ["b"])).toBe(false);
    expect(alcanca(gestor, ["b"])).toBe(true);
  });
});
