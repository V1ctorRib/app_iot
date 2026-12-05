import { z } from "zod";
import {
  CorpoCadastro,
  CorpoDispositivo,
  CorpoLogin,
  CorpoPrimeiroAcesso,
  CorpoToken,
  SessaoDto,
} from "./autenticacao.js";
import {
  ChamadoDetalheDto,
  ChamadoDto,
  ConsultaRelatorioTempos,
  CorpoTransferir,
  FiltrosChamados,
  LinhaRelatorioTempos,
  ResultadoAcaoDto,
} from "./chamados.js";
import type { Perfil } from "./comum.js";
import {
  AlteracaoArea,
  AlteracaoSala,
  AreaDto,
  BotoeiraDto,
  NovaArea,
  NovaRota,
  NovaSala,
  RotaDto,
  SalaDto,
  SaudeDto,
} from "./salas.js";
import { AlteracaoUsuario, NovoUsuario, UsuarioDto } from "./usuarios.js";

export type Metodo = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/**
 * Quem pode chamar. `publico`: sem token. `autenticado`: qualquer usuário ativo. Lista de perfis:
 * só esses perfis (o servidor responde 403 aos demais).
 */
export type Acesso = "publico" | "autenticado" | readonly Perfil[];

/**
 * Um endpoint da API, descrito uma vez só. O servidor registra a rota a partir dele (validação da
 * entrada e lista branca da saída), e o cliente tipa a chamada com os mesmos schemas.
 */
export interface Endpoint<
  P extends z.ZodType | undefined = z.ZodType | undefined,
  Q extends z.ZodType | undefined = z.ZodType | undefined,
  C extends z.ZodType | undefined = z.ZodType | undefined,
  R extends z.ZodType | undefined = z.ZodType | undefined,
> {
  metodo: Metodo;
  /** No formato do Fastify: /chamados/:id */
  url: string;
  acesso: Acesso;
  params?: P;
  consulta?: Q;
  corpo?: C;
  /** Resposta de sucesso. Sem resposta: 204, sem corpo. */
  resposta?: R;
  /** Status de sucesso, quando não é 200 (ou 204 sem resposta). */
  status?: 200 | 201 | 204;
}

const definir = <
  P extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  C extends z.ZodType | undefined = undefined,
  R extends z.ZodType | undefined = undefined,
>(
  e: Endpoint<P, Q, C, R>,
) => e;

const ComId = z.object({ id: z.string() });
const GESTAO = ["gestor", "administrador"] as const;
const ADMIN = ["administrador"] as const;

export const endpoints = {
  // ---- Autenticação ----
  login: definir({
    metodo: "POST",
    url: "/auth/login",
    acesso: "publico",
    corpo: CorpoLogin,
    resposta: SessaoDto,
  }),
  renovar: definir({
    metodo: "POST",
    url: "/auth/refresh",
    acesso: "publico",
    corpo: CorpoToken,
    resposta: SessaoDto,
  }),
  sair: definir({ metodo: "POST", url: "/auth/logout", acesso: "publico", corpo: CorpoToken }),
  eu: definir({ metodo: "GET", url: "/auth/eu", acesso: "autenticado", resposta: UsuarioDto }),
  cadastrar: definir({
    metodo: "POST",
    url: "/auth/cadastro",
    acesso: "publico",
    corpo: CorpoCadastro,
    resposta: SessaoDto,
    status: 201,
  }),
  primeiroAcesso: definir({
    metodo: "POST",
    url: "/auth/eu/primeiro-acesso",
    acesso: "autenticado",
    corpo: CorpoPrimeiroAcesso,
    resposta: UsuarioDto,
  }),
  registrarDispositivo: definir({
    metodo: "POST",
    url: "/dispositivos",
    acesso: "autenticado",
    corpo: CorpoDispositivo,
  }),
  removerDispositivo: definir({
    metodo: "DELETE",
    url: "/dispositivos/:token",
    acesso: "autenticado",
    params: z.object({ token: z.string() }),
  }),

  // ---- Chamados ----
  listarChamados: definir({
    metodo: "GET",
    url: "/chamados",
    acesso: "autenticado",
    consulta: FiltrosChamados,
    resposta: z.array(ChamadoDto),
  }),
  detalharChamado: definir({
    metodo: "GET",
    url: "/chamados/:id",
    acesso: "autenticado",
    params: ComId,
    resposta: ChamadoDetalheDto,
  }),
  aCaminho: definir({
    metodo: "POST",
    url: "/chamados/:id/a-caminho",
    acesso: "autenticado",
    params: ComId,
    resposta: ResultadoAcaoDto,
  }),
  concluir: definir({
    metodo: "POST",
    url: "/chamados/:id/concluir",
    acesso: "autenticado",
    params: ComId,
    resposta: ResultadoAcaoDto,
  }),
  transferir: definir({
    metodo: "POST",
    url: "/chamados/:id/transferir",
    acesso: "autenticado",
    params: ComId,
    corpo: CorpoTransferir,
    resposta: ChamadoDto,
  }),
  relatorioTempos: definir({
    metodo: "GET",
    url: "/relatorios/tempos",
    acesso: GESTAO,
    consulta: ConsultaRelatorioTempos,
    resposta: z.array(LinhaRelatorioTempos),
  }),

  // ---- Áreas, salas e botoeiras ----
  listarAreas: definir({
    metodo: "GET",
    url: "/areas",
    acesso: "autenticado",
    resposta: z.array(AreaDto.omit({ ativa: true })),
  }),
  listarBotoeiras: definir({
    metodo: "GET",
    url: "/botoeiras",
    acesso: GESTAO,
    resposta: z.array(BotoeiraDto),
  }),
  adminListarAreas: definir({
    metodo: "GET",
    url: "/admin/areas",
    acesso: ADMIN,
    resposta: z.array(AreaDto),
  }),
  adminCriarArea: definir({
    metodo: "POST",
    url: "/admin/areas",
    acesso: ADMIN,
    corpo: NovaArea,
    resposta: AreaDto,
    status: 201,
  }),
  adminAlterarArea: definir({
    metodo: "PATCH",
    url: "/admin/areas/:id",
    acesso: ADMIN,
    params: ComId,
    corpo: AlteracaoArea,
    resposta: AreaDto,
  }),
  adminListarRotas: definir({
    metodo: "GET",
    url: "/admin/rotas",
    acesso: ADMIN,
    resposta: z.array(RotaDto),
  }),
  adminCriarRota: definir({
    metodo: "POST",
    url: "/admin/rotas",
    acesso: ADMIN,
    corpo: NovaRota,
    resposta: z.object({ id: z.string() }),
    status: 201,
  }),
  adminExcluirRota: definir({
    metodo: "DELETE",
    url: "/admin/rotas/:id",
    acesso: ADMIN,
    params: ComId,
  }),
  adminListarSalas: definir({
    metodo: "GET",
    url: "/admin/salas",
    acesso: ADMIN,
    resposta: z.array(SalaDto),
  }),
  adminCriarSala: definir({
    metodo: "POST",
    url: "/admin/salas",
    acesso: ADMIN,
    corpo: NovaSala,
    resposta: SalaDto,
    status: 201,
  }),
  adminAlterarSala: definir({
    metodo: "PATCH",
    url: "/admin/salas/:id",
    acesso: ADMIN,
    params: ComId,
    corpo: AlteracaoSala,
    resposta: SalaDto,
  }),

  // ---- Usuários ----
  adminListarUsuarios: definir({
    metodo: "GET",
    url: "/admin/usuarios",
    acesso: ADMIN,
    resposta: z.array(UsuarioDto),
  }),
  adminCriarUsuario: definir({
    metodo: "POST",
    url: "/admin/usuarios",
    acesso: ADMIN,
    corpo: NovoUsuario,
    resposta: UsuarioDto,
    status: 201,
  }),
  adminAlterarUsuario: definir({
    metodo: "PATCH",
    url: "/admin/usuarios/:id",
    acesso: ADMIN,
    params: ComId,
    corpo: AlteracaoUsuario,
    resposta: UsuarioDto,
  }),

  // ---- Operação ----
  saude: definir({ metodo: "GET", url: "/saude", acesso: "publico", resposta: SaudeDto }),
} as const;

export type Endpoints = typeof endpoints;
export type NomeEndpoint = keyof Endpoints;

/** O schema de um campo opcional do endpoint, ou never quando o endpoint não tem esse campo. */
type SchemaDe<S> = Exclude<S, undefined>;
type TemSchema<S> = [SchemaDe<S>] extends [never] ? false : true;

/** Tipo de saída (depois das transformações) de um campo do endpoint. */
export type SaidaDe<S> = TemSchema<S> extends true ? z.output<SchemaDe<S> & z.ZodType> : undefined;
/** Tipo de entrada (antes das transformações) de um campo do endpoint. */
export type EntradaDe<S> = TemSchema<S> extends true ? z.input<SchemaDe<S> & z.ZodType> : undefined;

/** O que o cliente manda para um endpoint (antes das transformações do servidor). */
export type ArgumentosDe<E extends Endpoint> = (TemSchema<E["params"]> extends true
  ? { params: EntradaDe<E["params"]> }
  : { params?: undefined }) &
  (TemSchema<E["consulta"]> extends true
    ? { consulta?: EntradaDe<E["consulta"]> }
    : { consulta?: undefined }) &
  (TemSchema<E["corpo"]> extends true ? { corpo: EntradaDe<E["corpo"]> } : { corpo?: undefined });

/** O que o endpoint devolve (undefined quando é 204). */
export type RespostaDe<E extends Endpoint> = SaidaDe<E["resposta"]>;
