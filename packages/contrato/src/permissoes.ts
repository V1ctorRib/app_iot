import { z } from "zod";

/**
 * Catálogo de permissões (ADR-0005). O servidor decide quem tem cada uma (mapa perfil → permissões
 * em apps/api/src/modulos/permissoes/catalogo.ts); o app só lê o conjunto em /auth/eu para mostrar
 * ou esconder telas. Esconder não é proteger: o servidor responde 403 de qualquer forma.
 */
export const PERMISSOES = [
  "chamados.ver",
  "chamados.atender",
  "chamados.concluir_de_outros",
  "chamados.ver_todas_areas",
  "chamados.exportar",
  "turnos.registrar",
  "operacao.ver",
  "avisos.receber",
  "avisos.resolver",
  "analise.ver",
  "analise.ver_pessoas",
  "usuarios.aprovar",
  "usuarios.gerir",
  "areas.gerir",
  "salas.gerir",
  "rotas.gerir",
  "config.ver",
  "config.gerir",
  "auditoria.ver",
  "sistema.ver",
  "painel.ver",
] as const;

export const Permissao = z.enum(PERMISSOES);
export type Permissao = z.infer<typeof Permissao>;

/** Áreas que a pessoa enxerga: todas (gestão) ou só as dela. */
export const Escopo = z.discriminatedUnion("todas", [
  z.object({ todas: z.literal(true) }),
  z.object({ todas: z.literal(false), areaIds: z.array(z.string()) }),
]);
export type Escopo = z.infer<typeof Escopo>;
