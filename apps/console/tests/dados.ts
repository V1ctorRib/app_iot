import type { ChamadoDto, OperacaoAgoraDto } from "@botoeira/contrato";

const minutosAtras = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

let seq = 0;
export function chamado(extra: Partial<ChamadoDto> & { haMin?: number } = {}): ChamadoDto {
  const { haMin = 3, ...resto } = extra;
  seq++;
  return {
    id: `c${seq}`,
    origemId: `o${seq}`,
    sala: { id: "s3", codigo: "sala-03", nome: "Sala 03", andar: "2º andar", bloco: null },
    pedido: "limpeza",
    descricao: "Limpeza da sala",
    prioridade: "normal",
    status: "aguardando",
    tentativas: 1,
    horaBotoeira: null,
    semRota: false,
    areas: [{ id: "a-lim", codigo: "limpeza", nome: "Limpeza" }],
    recebidoEm: minutosAtras(haMin),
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
    ...resto,
  };
}

export function agora(extra: Partial<OperacaoAgoraDto> = {}): OperacaoAgoraDto {
  return {
    aguardando: [],
    aCaminho: [],
    concluidosHoje: [],
    emergencias: [],
    contadores: {
      aguardando: 0,
      acimaDaMeta: 0,
      aCaminho: 0,
      maisLongoACaminhoSeg: null,
      concluidosHoje: 0,
      concluidosOntem: 0,
      respostaMedianaHojeSeg: null,
      dentroDaMetaHojePct: null,
      emServico: 0,
    },
    equipe: [],
    ...extra,
  };
}
