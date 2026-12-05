import { z } from "zod";
import { UsuarioDto } from "./usuarios.js";

export const CorpoLogin = z.object({ email: z.string().email(), senha: z.string().min(1) });

export const CorpoToken = z.object({
  tokenRenovacao: z.string().min(10),
  tokenPush: z.string().optional(),
});

export const SessaoDto = z.object({
  tokenAcesso: z.string(),
  tokenRenovacao: z.string(),
  expiraEmSegundos: z.number(),
  usuario: UsuarioDto,
});
export type SessaoDto = z.infer<typeof SessaoDto>;

export const CorpoCadastro = z.object({
  nome: z.string().trim().min(2, "Informe seu nome"),
  email: z.string().trim().toLowerCase().email("E-mail inválido"),
  senha: z.string(),
});

export const CorpoPrimeiroAcesso = z.object({
  nome: z.string().trim().min(2, "Informe seu nome"),
  areaId: z.string().uuid("Escolha sua área"),
});

export const CorpoDispositivo = z.object({
  token: z.string().min(10),
  plataforma: z.enum(["android", "ios", "web"]),
});
