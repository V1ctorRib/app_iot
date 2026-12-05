import { describe, expect, it } from "vitest";
import { interpretarTopico, mensagemDaBotoeira } from "../../src/integracoes/mqtt/contrato.js";
import { resolverAreas, type Rota } from "../../src/modulos/areas/roteamento.js";

const rotas: Rota[] = [
  { padrao: "ar_*", areaId: "seg", prioridadeMinima: null },
  { padrao: "apoio", areaId: "seg", prioridadeMinima: null },
  { padrao: "manut_*", areaId: "man", prioridadeMinima: null },
  { padrao: "manut_porta", areaId: "seg", prioridadeMinima: null },
  { padrao: "emergencia", areaId: "seg", prioridadeMinima: null },
  { padrao: "emergencia", areaId: "ges", prioridadeMinima: null },
  { padrao: "ti", areaId: "ti", prioridadeMinima: null },
  { padrao: "ti", areaId: "ges", prioridadeMinima: "alta" },
];

describe("roteamento por area", () => {
  it("prefixo ar_* leva o ar-condicionado para a Seguranca", () => {
    expect(resolverAreas("ar_mais_frio", "normal", rotas)).toEqual(["seg"]);
  });
  it("codigo exato vence o prefixo", () => {
    expect(resolverAreas("manut_porta", "normal", rotas)).toEqual(["seg"]);
    expect(resolverAreas("manut_luz", "normal", rotas)).toEqual(["man"]);
  });
  it("emergencia vai para mais de uma area", () => {
    expect(resolverAreas("emergencia", "alta", rotas).sort()).toEqual(["ges", "seg"]);
  });
  it("codigo sem rota devolve vazio (vai para a Triagem)", () => {
    expect(resolverAreas("item_novo", "normal", rotas)).toEqual([]);
  });
  it("rota com prioridade minima alta so vale para prioridade alta", () => {
    expect(resolverAreas("ti", "normal", rotas)).toEqual(["ti"]);
    expect(resolverAreas("ti", "alta", rotas).sort()).toEqual(["ges", "ti"]);
  });
});

describe("contrato MQTT", () => {
  const raiz = "hubgoias7f3a/botoeira";
  it("interpreta os topicos assinados", () => {
    expect(interpretarTopico(raiz, `${raiz}/chamados`)).toEqual({ tipo: "chamados" });
    expect(interpretarTopico(raiz, `${raiz}/sala-03/status`)).toEqual({
      tipo: "status",
      sala: "sala-03",
    });
    expect(interpretarTopico(raiz, `${raiz}/sala-03/estado`)).toEqual({
      tipo: "estado",
      sala: "sala-03",
    });
    expect(interpretarTopico(raiz, `${raiz}/alertas`)).toEqual({ tipo: "ignorar" });
    expect(interpretarTopico(raiz, `${raiz}/sala-03/resposta`)).toEqual({ tipo: "ignorar" });
    expect(interpretarTopico(raiz, `outra/raiz/chamados`)).toEqual({ tipo: "ignorar" });
  });
  it("aceita o JSON exato da botoeira (secao 5)", () => {
    const r = mensagemDaBotoeira.parse({
      tipo: "chamado",
      id: "sala-03-1-482",
      sala: "sala-03",
      nome: "Sala 03",
      pedido: "ar_ligar",
      descricao: "Ar-cond.: ligar",
      prioridade: "normal",
      hora: "14:32:10",
      tentativa: 1,
    });
    expect(r.tipo).toBe("chamado");
    const c = mensagemDaBotoeira.parse({
      tipo: "cancelamento",
      id: "sala-03-1-482",
      sala: "sala-03",
      nome: "Sala 03",
      hora: "14:33:02",
    });
    expect(c.tipo).toBe("cancelamento");
  });
  it("rejeita mensagem fora do contrato", () => {
    expect(mensagemDaBotoeira.safeParse({ tipo: "chamado", sala: "sala-03" }).success).toBe(false);
    expect(mensagemDaBotoeira.safeParse({ tipo: "outro" }).success).toBe(false);
  });
});
