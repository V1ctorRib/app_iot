import { z } from "zod";
import { AreaResumo, Aprovacao, DataHora } from "./comum.js";
import { Escopo, Permissao } from "./permissoes.js";
import { UsuarioDto } from "./usuarios.js";

/** O aparelho que abre a sessão: aparece em "Minhas sessões" e em Acessos. */
export const Dispositivo = z.object({
  plataforma: z.enum(["android", "ios", "web"]),
  rotulo: z.string().trim().max(60).optional(),
  versaoApp: z.string().trim().max(30).optional(),
});
export type Dispositivo = z.infer<typeof Dispositivo>;

export const CorpoLogin = z.object({
  email: z.string().email(),
  senha: z.string().min(1),
  dispositivo: Dispositivo.optional(),
});

export const CorpoToken = z.object({
  tokenRenovacao: z.string().min(10),
  tokenPush: z.string().optional(),
});

export const SessaoDto = z.object({
  tokenAcesso: z.string(),
  tokenRenovacao: z.string(),
  expiraEmSegundos: z.number(),
  usuario: UsuarioDto,
  permissoes: z.array(Permissao),
});
export type SessaoDto = z.infer<typeof SessaoDto>;

/** Quem está logado, com o que pode fazer. O app usa para mostrar telas; o servidor confere sempre. */
/** Os tutoriais guiados: o do app (agente e líder) e o do console (líder, gestão e administração). */
export const TutorialId = z.enum(["app", "console"]);
export type TutorialId = z.infer<typeof TutorialId>;

/** Quem já viu (ou pulou) um tutorial, e em qual versão. Uma versão nova é oferecida de novo. */
export const TutorialVistoDto = z.object({
  id: TutorialId,
  versao: z.number().int().min(1),
  pulado: z.boolean(),
  vistoEm: DataHora,
});
export type TutorialVistoDto = z.infer<typeof TutorialVistoDto>;

export const CorpoTutorialVisto = z.object({
  versao: z.number().int().min(1).max(1000),
  pulado: z.boolean(),
});

export const EuDto = UsuarioDto.extend({
  permissoes: z.array(Permissao),
  escopo: Escopo,
  aprovacao: Aprovacao,
  /** Área escolhida no primeiro acesso, enquanto espera aprovação. */
  areaSolicitada: AreaResumo.nullable(),
  emServico: z.boolean(),
  sessaoId: z.string(),
  tutoriais: z.array(TutorialVistoDto),
});
export type EuDto = z.infer<typeof EuDto>;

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

export const CorpoAceitarConvite = z.object({
  token: z.string().min(20),
  senha: z.string(),
  dispositivo: Dispositivo.optional(),
});

export const CorpoRedefinirSenha = z.object({ token: z.string().min(20), senha: z.string() });

export const CorpoTrocarSenha = z.object({ senhaAtual: z.string().min(1), senhaNova: z.string() });

export const CorpoPainel = z.object({ codigo: z.string().trim().toUpperCase().min(6).max(12) });

// ---- Sessões e acessos ----

export const SessaoAparelhoDto = z.object({
  /** Id da sessão do aparelho (estável através das renovações). */
  id: z.string(),
  plataforma: z.string().nullable(),
  rotulo: z.string().nullable(),
  versaoApp: z.string().nullable(),
  ip: z.string().nullable(),
  iniciadaEm: DataHora,
  ultimoUsoEm: DataHora,
  expiraEm: DataHora,
  /** É a sessão de quem está pedindo. */
  atual: z.boolean(),
});
export type SessaoAparelhoDto = z.infer<typeof SessaoAparelhoDto>;

export const SessaoDeUsuarioDto = SessaoAparelhoDto.extend({
  usuario: z.object({ id: z.string(), nome: z.string(), perfil: z.string() }),
});
export type SessaoDeUsuarioDto = z.infer<typeof SessaoDeUsuarioDto>;

export const CorpoEncerrarTodas = z.object({ manterAtual: z.boolean().default(true) });

export const ConsultaTentativas = z.object({
  agrupar: z.enum(["usuario", "ip"]).default("usuario"),
  de: z.coerce.date().optional(),
});

export const TentativasAgrupadasDto = z.object({
  chave: z.string(),
  usuario: z.object({ id: z.string(), nome: z.string() }).nullable(),
  email: z.string().nullable(),
  ip: z.string().nullable(),
  total: z.number(),
  porResultado: z.record(z.string(), z.number()),
  ultimaEm: DataHora,
});
export type TentativasAgrupadasDto = z.infer<typeof TentativasAgrupadasDto>;

export const ConsultaPeriodo = z.object({
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  limite: z.coerce.number().int().min(1).max(500).default(200),
});

export const AcessoNegadoDto = z.object({
  id: z.string(),
  criadoEm: DataHora,
  usuario: z.object({ id: z.string(), nome: z.string() }).nullable(),
  acao: z.string(),
  recurso: z.string(),
  recursoId: z.string().nullable(),
  ip: z.string().nullable(),
});
export type AcessoNegadoDto = z.infer<typeof AcessoNegadoDto>;

// ---- Turno (em serviço) ----
export const TurnoDto = z.object({
  emServico: z.boolean(),
  desde: DataHora.nullable(),
  /** Retrato das áreas no início do turno. */
  areas: z.array(AreaResumo),
});
export type TurnoDto = z.infer<typeof TurnoDto>;

export const CorpoTurno = z.object({ emServico: z.boolean() });
