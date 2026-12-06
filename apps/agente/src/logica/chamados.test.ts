import type { ChamadoDto } from "@botoeira/contrato";
import { describe, expect, it } from "vitest";
import {
  contarPedidos,
  corpoConcluir,
  daArea,
  destinoInicial,
  duracao,
  etapaBoasVindas,
  fracaoDaBarra,
  iconePedido,
  iniciais,
  listaHumana,
  localDaSala,
  pedidosHojeNaSala,
  resumoDoDia,
  situacaoMeta,
} from "./chamados";
import { quando } from "./relogio";

const chamado = (p: Partial<ChamadoDto>): ChamadoDto => ({
  id: "c",
  origemId: "o",
  sala: { id: "s", codigo: "s", nome: "Sala 07", andar: "1º andar", bloco: null },
  pedido: "limpeza",
  descricao: "Limpeza da sala",
  prioridade: "normal",
  status: "atendido",
  tentativas: 1,
  horaBotoeira: null,
  semRota: false,
  areas: [],
  recebidoEm: "2026-12-05T12:00:00Z",
  assumidoPor: null,
  assumidoEm: null,
  concluidoEm: null,
  canceladoEm: null,
  botoeiraDesvinculadaEm: null,
  metaRespostaSeg: 600,
  metaAtendimentoSeg: null,
  escalonamentoEtapa: null,
  observacao: null,
  etiquetas: [],
  ...p,
});

describe("tempo e meta", () => {
  it("escreve a duração como a pessoa fala", () => {
    expect(duracao(40)).toBe("40 s");
    expect(duracao(8 * 60 + 59)).toBe("8 min");
    expect(duracao(65 * 60)).toBe("1 h 05");
    expect(duracao(27 * 3600)).toBe("1 d 3 h");
  });

  it("fica dentro até 70% da meta, perto até a meta e estoura depois", () => {
    expect(situacaoMeta(400, 600)).toBe("dentro");
    expect(situacaoMeta(420, 600)).toBe("perto");
    expect(situacaoMeta(600, 600)).toBe("perto");
    expect(situacaoMeta(601, 600)).toBe("estourou");
  });

  it("a barra vai até o dobro da meta, com a meta no meio", () => {
    expect(fracaoDaBarra(300, 600)).toBe(0.25);
    expect(fracaoDaBarra(600, 600)).toBe(0.5);
    expect(fracaoDaBarra(5000, 600)).toBe(1);
  });
});

describe("textos", () => {
  it("monta o local da sala com andar e bloco", () => {
    expect(localDaSala({ nome: "Sala 07", andar: "1º andar", bloco: null })).toBe(
      "Sala 07 · 1º andar",
    );
    expect(localDaSala({ nome: "Sala 1", andar: null, bloco: "B" })).toBe("Sala 1 · bloco B");
  });

  it("conta os pedidos do dia na sala", () => {
    expect(pedidosHojeNaSala(1)).toBe("primeiro pedido hoje");
    expect(pedidosHojeNaSala(2)).toBe("2º pedido hoje");
  });

  it("lista nomes e áreas em português", () => {
    expect(listaHumana(["Carla"])).toBe("Carla");
    expect(listaHumana(["Carla", "Marcos", "Joana"])).toBe("Carla, Marcos e Joana");
    expect(daArea(["Segurança"])).toBe("da Segurança");
    expect(daArea([])).toBe("da área");
    expect(iniciais("Carla Mendes Souza")).toBe("CM");
  });

  it("mostra ontem e hoje pelo dia do calendário", () => {
    const agora = new Date(2026, 11, 5, 9, 0);
    expect(quando(new Date(2026, 11, 5, 8, 30).toISOString(), agora)).toBe("hoje, 08:30");
    expect(quando(new Date(2026, 11, 4, 18, 40).toISOString(), agora)).toBe("ontem, 18:40");
    expect(quando(new Date(2026, 10, 20, 7, 5).toISOString(), agora)).toBe("20/11, 07:05");
  });

  it("escolhe um ícone para cada pedido", () => {
    expect(iconePedido("emergencia")).toBe("alerta");
    expect(iconePedido("ar_frio")).toBe("ajustes");
    expect(iconePedido("desconhecido")).toBe("avisos");
  });
});

describe("Meus chamados", () => {
  it("resume o dia: atendidos, mediana da resposta e quantos na meta", () => {
    const r = resumoDoDia([
      chamado({ assumidoEm: "2026-12-05T12:02:00Z" }), // 2 min
      chamado({ assumidoEm: "2026-12-05T12:04:00Z" }), // 4 min
      chamado({ assumidoEm: "2026-12-05T12:12:00Z" }), // 12 min, fora da meta de 10
      chamado({ assumidoEm: "2026-12-05T12:06:00Z", metaRespostaSeg: null }), // sem meta
    ]);
    expect(r).toEqual({ atendidos: 4, respostaMedianaSeg: 300, naMeta: 2, comMeta: 3 });
  });

  it("sem atendimentos, não inventa números", () => {
    expect(resumoDoDia([])).toEqual({
      atendidos: 0,
      respostaMedianaSeg: null,
      naMeta: 0,
      comMeta: 0,
    });
  });
});

describe("detalhe", () => {
  it("conta os pedidos repetidos da sala, o mais frequente primeiro", () => {
    expect(
      contarPedidos([
        { descricao: "Limpeza" },
        { descricao: "Ar: mais frio" },
        { descricao: "Ar: mais frio" },
      ]),
    ).toEqual([
      { descricao: "Ar: mais frio", vezes: 2 },
      { descricao: "Limpeza", vezes: 1 },
    ]);
  });

  it("ao concluir, manda só o que foi preenchido", () => {
    expect(corpoConcluir([], "  ")).toEqual({});
    expect(corpoConcluir(["Precisa de peça"], " Trocar o reator ")).toEqual({
      etiquetas: ["precisa de peça"],
      observacao: "Trocar o reator",
    });
  });
});

describe("entrada", () => {
  const base = {
    aprovacao: "aprovado" as const,
    perfil: "agente" as const,
    areas: [{ id: "a", codigo: "limpeza", nome: "Limpeza" }],
    areaSolicitada: null,
    permissoes: ["chamados.ver" as const],
  };

  it("sem sessão vai para o login; aprovado vai para a fila", () => {
    expect(destinoInicial(null)).toBe("/login");
    expect(destinoInicial(base)).toBe("/fila");
  });

  it("quem ainda não escolheu a área responde o questionário", () => {
    expect(etapaBoasVindas({ ...base, areas: [] })).toBe("questionario");
    expect(destinoInicial({ ...base, areas: [] })).toBe("/boas-vindas");
  });

  it("quem espera aprovação ou foi recusado não chega na fila", () => {
    const pedida = { id: "a", codigo: "limpeza", nome: "Limpeza" };
    const pendente = {
      ...base,
      areas: [],
      areaSolicitada: pedida,
      aprovacao: "pendente" as const,
      permissoes: [],
    };
    expect(etapaBoasVindas(pendente)).toBe("aguardando");
    expect(etapaBoasVindas({ ...pendente, aprovacao: "recusado" })).toBe("recusado");
    expect(destinoInicial(pendente)).toBe("/boas-vindas");
  });

  it("o painel de parede não usa o app", () => {
    expect(etapaBoasVindas({ ...base, perfil: "painel", permissoes: [] })).toBe("sem_acesso");
  });
});
