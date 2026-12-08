// O roteiro do tutorial do app (ADR-0010): cada perfil e cada aparelho veem só o que vale para eles,
// e todo alvo do roteiro está marcado em alguma tela.
import type { Permissao } from "@botoeira/contrato";
import { describe, expect, it } from "vitest";
import { jaViuOApp, ROTEIRO_APP, roteiroAppPara, VERSAO_TUTORIAL_APP } from "./roteiro";

// o Vite (no Vitest) troca esta chamada pelo texto de cada tela
declare global {
  interface ImportMeta {
    glob(
      padrao: string,
      opcoes: { query: "?raw"; import: "default"; eager: true },
    ): Record<string, string>;
  }
}

const AGENTE: Permissao[] = ["chamados.ver", "chamados.atender", "turnos.registrar"];
const LIDER: Permissao[] = [...AGENTE, "operacao.ver", "avisos.receber", "usuarios.aprovar"];
const ADMIN: Permissao[] = ["chamados.ver", "operacao.ver", "avisos.receber"];
const pode = (ps: Permissao[]) => (p: Permissao) => ps.includes(p);
const passos = (ps: Permissao[], nativo: boolean) =>
  roteiroAppPara(pode(ps), nativo).flatMap((c) => c.passos.map((p) => p.titulo));

describe("roteiro do tutorial do app", () => {
  it("o agente no APK aprende a fila, atender, a emergência e termina testando o alarme", () => {
    const capitulos = roteiroAppPara(pode(AGENTE), true).map((c) => c.id);
    expect(capitulos).toEqual(["inicio", "fila", "atender", "emergencia", "perfil", "fim"]);
    const p = passos(AGENTE, true);
    expect(p).toContain("Em serviço");
    expect(p).not.toContain("A gestão fica no console");
    expect(p.at(-1)).toBe("Teste o alarme agora");
  });

  it("no navegador não há teste de alarme, e o fim lembra de instalar o app", () => {
    const p = passos(AGENTE, false);
    expect(p).not.toContain("Teste o alarme agora");
    expect(p.at(-1)).toBe("Tudo pronto");
  });

  it("o líder também vê que a gestão fica no console", () => {
    expect(passos(LIDER, true)).toContain("A gestão fica no console");
  });

  it("quem não atende não vê como atender nem o teste do alarme", () => {
    const capitulos = roteiroAppPara(pode(ADMIN), true).map((c) => c.id);
    expect(capitulos).not.toContain("atender");
    expect(passos(ADMIN, true)).not.toContain("Teste o alarme agora");
    expect(passos(ADMIN, true)).not.toContain("Em serviço");
  });

  it("abre sozinho só para quem não viu esta versão", () => {
    expect(jaViuOApp([])).toBe(false);
    expect(jaViuOApp([{ id: "console", versao: 99 }])).toBe(false);
    expect(jaViuOApp([{ id: "app", versao: VERSAO_TUTORIAL_APP }])).toBe(true);
  });

  it("todo alvo do roteiro está marcado numa tela", () => {
    const fontes = Object.values(
      import.meta.glob("../**/*.tsx", { query: "?raw", import: "default", eager: true }),
    );
    expect(fontes.length).toBeGreaterThan(5);
    const marcados = new Set(
      fontes.flatMap((f) => [...f.matchAll(/useAlvo\("([^"]+)"\)/g)].map((m) => m[1]!)),
    );
    const alvos = ROTEIRO_APP.flatMap((c) => c.passos).flatMap((p) => (p.alvo ? [p.alvo] : []));
    expect(alvos.filter((a) => !marcados.has(a))).toEqual([]);
  });
});
