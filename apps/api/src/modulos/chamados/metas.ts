import type { EtapaEscalonamento } from "@botoeira/contrato";

/** Em quantos segundos de espera a etapa vence: minutos fixos ou um multiplo da meta de resposta. */
export const prazoDaEtapa = (e: EtapaEscalonamento, metaRespostaSeg: number): number =>
  e.aposMin !== undefined ? e.aposMin * 60 : (e.multiploMeta ?? 1) * metaRespostaSeg;
