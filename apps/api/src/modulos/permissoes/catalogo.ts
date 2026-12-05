// Mapa perfil -> permissoes (ADR-0005). Fica so no servidor: o app le o resultado em /auth/eu.
import type { Aprovacao, Perfil, Permissao } from "@botoeira/contrato";
import { PERFIS } from "@botoeira/contrato";

const ATENDER: Permissao[] = ["chamados.ver", "chamados.atender", "turnos.registrar"];

const ACOMPANHAR: Permissao[] = [
  "chamados.concluir_de_outros",
  "chamados.exportar",
  "operacao.ver",
  "avisos.receber",
  "avisos.resolver",
  "analise.ver",
  "analise.ver_pessoas",
  "config.ver",
];

const GESTAO: Permissao[] = [
  ...ATENDER,
  ...ACOMPANHAR,
  "chamados.ver_todas_areas",
  "sistema.ver",
  "painel.ver",
];

export const PERMISSOES_DO_PERFIL: Record<Perfil, ReadonlySet<Permissao>> = {
  agente: new Set(ATENDER),
  lider: new Set<Permissao>([...ATENDER, ...ACOMPANHAR, "usuarios.aprovar"]),
  gestor: new Set(GESTAO),
  administrador: new Set<Permissao>([
    ...GESTAO.filter((p) => p !== "turnos.registrar"),
    "usuarios.aprovar",
    "usuarios.gerir",
    "areas.gerir",
    "salas.gerir",
    "rotas.gerir",
    "config.gerir",
    "auditoria.ver",
  ]),
  painel: new Set<Permissao>(["painel.ver"]),
};

const NENHUMA: ReadonlySet<Permissao> = new Set();

/** Quem ainda espera aprovacao (ou foi recusado) nao tem permissao nenhuma. */
export function permissoesDe(perfil: Perfil, aprovacao: Aprovacao): ReadonlySet<Permissao> {
  return aprovacao === "aprovado" ? PERMISSOES_DO_PERFIL[perfil] : NENHUMA;
}

/**
 * Os perfis que tem a permissao. E a unica forma de o SQL citar perfis: nada de
 * "perfil <> 'agente'" escrito a mao, que quebra quando nasce um perfil novo.
 */
export function perfisCom(...ps: Permissao[]): Perfil[] {
  return PERFIS.filter((perfil) => ps.every((p) => PERMISSOES_DO_PERFIL[perfil].has(p)));
}
