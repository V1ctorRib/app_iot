import { z } from "zod";
import { MotivoOpcional } from "./auditoria.js";
import { AreaResumo, Perfil } from "./comum.js";

export const UsuarioDto = z.object({
  id: z.string(),
  nome: z.string(),
  email: z.string(),
  perfil: Perfil,
  ativo: z.boolean(),
  areas: z.array(AreaResumo),
});
export type UsuarioDto = z.infer<typeof UsuarioDto>;

export const NovoUsuario = z.object({
  nome: z.string().trim().min(2),
  email: z.string().trim().toLowerCase().email(),
  senha: z.string(),
  perfil: Perfil,
  areaIds: z.array(z.string().uuid()).default([]),
  motivo: MotivoOpcional,
});

export const AlteracaoUsuario = z.object({
  nome: z.string().trim().min(2).optional(),
  perfil: Perfil.optional(),
  areaIds: z.array(z.string().uuid()).optional(),
  ativo: z.boolean().optional(),
  senha: z.string().optional(),
  motivo: MotivoOpcional,
});
