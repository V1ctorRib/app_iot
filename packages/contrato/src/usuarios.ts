import { z } from "zod";
import { AuditoriaDto, MotivoOpcional } from "./auditoria.js";
import { Aprovacao, AreaResumo, DataHora, Perfil } from "./comum.js";

export const UsuarioDto = z.object({
  id: z.string(),
  nome: z.string(),
  email: z.string(),
  perfil: Perfil,
  ativo: z.boolean(),
  areas: z.array(AreaResumo),
});
export type UsuarioDto = z.infer<typeof UsuarioDto>;

export const SITUACOES_USUARIO = [
  "ativo",
  "pendente",
  "convidado",
  "bloqueado",
  "desativado",
  "recusado",
] as const;
export const SituacaoUsuario = z.enum(SITUACOES_USUARIO);
export type SituacaoUsuario = z.infer<typeof SituacaoUsuario>;

/** O usuário como o administrador vê (lista de Pessoas). */
export const UsuarioAdminDto = UsuarioDto.extend({
  aprovacao: Aprovacao,
  situacao: SituacaoUsuario,
  areaSolicitada: AreaResumo.nullable(),
  ultimoAcessoEm: DataHora.nullable(),
  criadoEm: DataHora,
  bloqueadoAte: DataHora.nullable(),
});
export type UsuarioAdminDto = z.infer<typeof UsuarioAdminDto>;

export const FiltrosUsuarios = z.object({
  q: z.string().trim().max(100).optional(),
  perfil: Perfil.optional(),
  areaId: z.string().uuid().optional(),
  situacao: SituacaoUsuario.optional(),
  limite: z.coerce.number().int().min(1).max(500).default(500),
});

/** A pessoa define a própria senha pelo link do convite: o administrador não digita senha. */
export const NovoUsuario = z.object({
  nome: z.string().trim().min(2),
  email: z.string().trim().toLowerCase().email(),
  perfil: Perfil,
  areaIds: z.array(z.string().uuid()).default([]),
  motivo: MotivoOpcional,
});

export const AlteracaoUsuario = z.object({
  nome: z.string().trim().min(2).optional(),
  perfil: Perfil.optional(),
  areaIds: z.array(z.string().uuid()).optional(),
  ativo: z.boolean().optional(),
  motivo: MotivoOpcional,
});

/** Link de uso único (convite ou redefinição de senha), para o administrador enviar. */
export const LinkUsoUnicoDto = z.object({
  token: z.string(),
  expiraEm: DataHora,
  /** Caminho no console, com o token: /console/convite?token=... */
  caminho: z.string(),
});
export type LinkUsoUnicoDto = z.infer<typeof LinkUsoUnicoDto>;

export const CriacaoUsuarioDto = z.object({
  usuario: UsuarioAdminDto,
  /** Nulo para o painel, que entra por código. */
  convite: LinkUsoUnicoDto.nullable(),
});

export const CodigoPainelDto = z.object({ codigo: z.string(), expiraEm: DataHora });

export const CorpoMotivoOpcional = z.object({ motivo: MotivoOpcional });

export const ACOES_EM_LOTE = [
  "desativar",
  "reativar",
  "definir_areas",
  "encerrar_sessoes",
] as const;
export const CorpoLote = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  acao: z.enum(ACOES_EM_LOTE),
  areaIds: z.array(z.string().uuid()).optional(),
  motivo: z.string().trim().min(3, "Diga o motivo").max(300),
});

export const ResultadoLoteDto = z.object({
  loteId: z.string(),
  alterados: z.number(),
  ignorados: z.array(z.object({ id: z.string(), motivo: z.string() })),
});

export const FichaUsuarioDto = z.object({
  usuario: UsuarioAdminDto,
  dispositivos: z.array(z.object({ plataforma: z.string(), ultimoUso: DataHora })),
  sessoes: z.array(
    z.object({
      id: z.string(),
      plataforma: z.string().nullable(),
      rotulo: z.string().nullable(),
      ip: z.string().nullable(),
      iniciadaEm: DataHora,
      ultimoUsoEm: DataHora,
    }),
  ),
  chamados30d: z.object({
    atendidos: z.number(),
    mediaRespostaSeg: z.number().nullable(),
    mediaAtendimentoSeg: z.number().nullable(),
  }),
  historico: z.array(AuditoriaDto),
  tentativas: z.array(
    z.object({ criadoEm: DataHora, resultado: z.string(), ip: z.string().nullable() }),
  ),
});
export type FichaUsuarioDto = z.infer<typeof FichaUsuarioDto>;

// ---- Aprovação do autocadastro ----

export const AprovacaoDto = z.object({
  usuario: z.object({ id: z.string(), nome: z.string(), email: z.string() }),
  areaSolicitada: AreaResumo.nullable(),
  solicitadoEm: DataHora,
});
export type AprovacaoDto = z.infer<typeof AprovacaoDto>;

export const CorpoAprovar = z.object({
  /** Padrão: a área que a pessoa escolheu. */
  areaIds: z.array(z.string().uuid()).min(1).optional(),
  /** Só o administrador pode aprovar como líder. */
  perfil: z.enum(["agente", "lider"]).default("agente"),
});
