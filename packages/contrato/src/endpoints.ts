import { z } from "zod";
import {
  AcessoNegadoDto,
  ConsultaPeriodo,
  ConsultaTentativas,
  CorpoAceitarConvite,
  CorpoCadastro,
  CorpoPainel,
  CorpoRedefinirSenha,
  CorpoTrocarSenha,
  CorpoTurno,
  TurnoDto,
  CorpoDispositivo,
  CorpoEncerrarTodas,
  CorpoLogin,
  CorpoPrimeiroAcesso,
  CorpoToken,
  EuDto,
  SessaoAparelhoDto,
  SessaoDeUsuarioDto,
  SessaoDto,
  TentativasAgrupadasDto,
  CorpoTutorialVisto,
  TutorialId,
  TutorialVistoDto,
} from "./autenticacao.js";
import { AvisoDto, ConsultaAvisos, CorpoResolverAviso } from "./avisos.js";
import {
  ConsultaOperacao,
  EquipeDaAreaDto,
  OperacaoAgoraDto,
  PainelEstadoDto,
  SalaDetalheDto,
  SalaOperacaoDto,
} from "./operacao.js";
import { SaudeSistemaDto } from "./sistema.js";
import {
  AchadoDto,
  ConsultaAchados,
  ConfiabilidadeDto,
  ConsultaAnalise,
  DesistenciaDto,
  EmergenciasDto,
  EquipeAnaliseDto,
  OndeDto,
  QuandoDto,
  RoteamentoDto,
  VisaoGeralDto,
} from "./analise.js";
import {
  ChamadoDetalheDto,
  ChamadoDto,
  ConsultaExportarChamados,
  ConsultaFiltros,
  CorpoConcluir,
  FiltroSalvoDto,
  MeusChamadosDto,
  NovoFiltroSalvo,
  ConsultaRelatorioTempos,
  CorpoTransferir,
  FiltrosChamados,
  LinhaRelatorioTempos,
  ResultadoAcaoDto,
} from "./chamados.js";
import type { Permissao } from "./permissoes.js";
import {
  AlteracaoArea,
  AlteracaoRota,
  AlteracaoSala,
  AreaDto,
  BotoeiraDto,
  CorpoSimularRota,
  MatrizRotasDto,
  NovaArea,
  NovaRota,
  NovaSala,
  ParamsRotaDaSala,
  RotaDto,
  SalaDto,
  SaudeDto,
  SimulacaoRotaDto,
} from "./salas.js";
import {
  AlteracaoUsuario,
  AprovacaoDto,
  CodigoPainelDto,
  CorpoAprovar,
  CorpoLote,
  CorpoMotivoOpcional,
  CriacaoUsuarioDto,
  FichaUsuarioDto,
  FiltrosUsuarios,
  LinkUsoUnicoDto,
  NovoUsuario,
  ResultadoLoteDto,
  UsuarioAdminDto,
  UsuarioDto,
} from "./usuarios.js";
import { AuditoriaDto, CorpoMotivo, FiltrosAuditoria } from "./auditoria.js";
import {
  ChaveConfiguracao,
  ConfiguracoesDto,
  ConsultaConfiguracoes,
  CorpoConfiguracao,
  EntradaConfiguracaoDto,
} from "./configuracoes.js";

export type Metodo = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/**
 * Quem pode chamar. `publico`: sem token. `autenticado`: qualquer sessão válida, até a de quem
 * ainda espera aprovação. Uma permissão (ou várias, todas exigidas): sem ela, 403. O escopo por
 * área (404 fora da área) é conferido depois, no servidor, recurso por recurso.
 */
export type Acesso = "publico" | "autenticado" | Permissao | readonly Permissao[];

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
  eu: definir({ metodo: "GET", url: "/auth/eu", acesso: "autenticado", resposta: EuDto }),
  meuTurno: definir({
    metodo: "GET",
    url: "/eu/turno",
    acesso: "turnos.registrar",
    resposta: TurnoDto,
  }),
  marcarTutorial: definir({
    metodo: "POST",
    url: "/eu/tutoriais/:id",
    acesso: "autenticado",
    params: z.object({ id: TutorialId }),
    corpo: CorpoTutorialVisto,
    resposta: TutorialVistoDto,
  }),
  definirTurno: definir({
    metodo: "POST",
    url: "/eu/turno",
    acesso: "turnos.registrar",
    corpo: CorpoTurno,
    resposta: TurnoDto,
  }),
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
  aceitarConvite: definir({
    metodo: "POST",
    url: "/auth/convite/aceitar",
    acesso: "publico",
    corpo: CorpoAceitarConvite,
    resposta: SessaoDto,
  }),
  redefinirSenha: definir({
    metodo: "POST",
    url: "/auth/redefinir-senha",
    acesso: "publico",
    corpo: CorpoRedefinirSenha,
  }),
  trocarSenha: definir({
    metodo: "POST",
    url: "/auth/eu/senha",
    acesso: "autenticado",
    corpo: CorpoTrocarSenha,
  }),
  /** O painel de parede entra pelo código de uso único que o administrador gera. */
  entrarPainel: definir({
    metodo: "POST",
    url: "/auth/painel",
    acesso: "publico",
    corpo: CorpoPainel,
    resposta: SessaoDto,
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

  // ---- Minhas sessões ----
  minhasSessoes: definir({
    metodo: "GET",
    url: "/eu/sessoes",
    acesso: "autenticado",
    resposta: z.array(SessaoAparelhoDto),
  }),
  encerrarMinhaSessao: definir({
    metodo: "DELETE",
    url: "/eu/sessoes/:id",
    acesso: "autenticado",
    params: ComId,
  }),
  encerrarMinhasSessoes: definir({
    metodo: "POST",
    url: "/eu/sessoes/encerrar-todas",
    acesso: "autenticado",
    corpo: CorpoEncerrarTodas,
    resposta: z.object({ encerradas: z.number() }),
  }),

  // ---- Chamados ----
  listarChamados: definir({
    metodo: "GET",
    url: "/chamados",
    acesso: "chamados.ver",
    consulta: FiltrosChamados,
    resposta: z.array(ChamadoDto),
  }),
  meusChamados: definir({
    metodo: "GET",
    url: "/chamados/meus",
    acesso: "chamados.atender",
    resposta: MeusChamadosDto,
  }),
  exportarChamados: definir({
    metodo: "GET",
    url: "/chamados/exportar",
    acesso: "chamados.exportar",
    consulta: ConsultaExportarChamados,
    status: 200,
  }),
  listarFiltros: definir({
    metodo: "GET",
    url: "/filtros",
    acesso: "autenticado",
    consulta: ConsultaFiltros,
    resposta: z.array(FiltroSalvoDto),
  }),
  salvarFiltro: definir({
    metodo: "POST",
    url: "/filtros",
    acesso: "autenticado",
    corpo: NovoFiltroSalvo,
    resposta: FiltroSalvoDto,
    status: 201,
  }),
  excluirFiltro: definir({
    metodo: "DELETE",
    url: "/filtros/:id",
    acesso: "autenticado",
    params: ComId,
  }),
  detalharChamado: definir({
    metodo: "GET",
    url: "/chamados/:id",
    acesso: "chamados.ver",
    params: ComId,
    resposta: ChamadoDetalheDto,
  }),
  aCaminho: definir({
    metodo: "POST",
    url: "/chamados/:id/a-caminho",
    acesso: "chamados.atender",
    params: ComId,
    resposta: ResultadoAcaoDto,
  }),
  concluir: definir({
    metodo: "POST",
    url: "/chamados/:id/concluir",
    acesso: "chamados.atender",
    params: ComId,
    corpo: CorpoConcluir,
    resposta: ResultadoAcaoDto,
  }),
  transferir: definir({
    metodo: "POST",
    url: "/chamados/:id/transferir",
    acesso: "chamados.atender",
    params: ComId,
    corpo: CorpoTransferir,
    resposta: ChamadoDto,
  }),
  relatorioTempos: definir({
    metodo: "GET",
    url: "/relatorios/tempos",
    acesso: "analise.ver",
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
    acesso: "operacao.ver",
    resposta: z.array(BotoeiraDto),
  }),
  adminListarAreas: definir({
    metodo: "GET",
    url: "/admin/areas",
    acesso: "areas.gerir",
    resposta: z.array(AreaDto),
  }),
  adminCriarArea: definir({
    metodo: "POST",
    url: "/admin/areas",
    acesso: "areas.gerir",
    corpo: NovaArea,
    resposta: AreaDto,
    status: 201,
  }),
  adminAlterarArea: definir({
    metodo: "PATCH",
    url: "/admin/areas/:id",
    acesso: "areas.gerir",
    params: ComId,
    corpo: AlteracaoArea,
    resposta: AreaDto,
  }),
  adminListarRotas: definir({
    metodo: "GET",
    url: "/admin/rotas",
    acesso: "rotas.gerir",
    resposta: z.array(RotaDto),
  }),
  adminCriarRota: definir({
    metodo: "POST",
    url: "/admin/rotas",
    acesso: "rotas.gerir",
    corpo: NovaRota,
    resposta: z.object({ id: z.string() }),
    status: 201,
  }),
  adminAlterarRota: definir({
    metodo: "PATCH",
    url: "/admin/rotas/:id",
    acesso: "rotas.gerir",
    params: ComId,
    corpo: AlteracaoRota,
    resposta: RotaDto,
  }),
  adminMatrizRotas: definir({
    metodo: "GET",
    url: "/admin/rotas/matriz",
    acesso: "rotas.gerir",
    resposta: MatrizRotasDto,
  }),
  simularRota: definir({
    metodo: "POST",
    url: "/admin/rotas/simular",
    acesso: "rotas.gerir",
    corpo: CorpoSimularRota,
    resposta: SimulacaoRotaDto,
  }),
  adminListarRotasDaSala: definir({
    metodo: "GET",
    url: "/admin/salas/:id/rotas",
    acesso: "rotas.gerir",
    params: ComId,
    resposta: z.array(RotaDto),
  }),
  adminCriarRotaDaSala: definir({
    metodo: "POST",
    url: "/admin/salas/:id/rotas",
    acesso: "rotas.gerir",
    params: ComId,
    corpo: NovaRota,
    resposta: z.object({ id: z.string() }),
    status: 201,
  }),
  adminExcluirRotaDaSala: definir({
    metodo: "DELETE",
    url: "/admin/salas/:id/rotas/:rotaId",
    acesso: "rotas.gerir",
    params: ParamsRotaDaSala,
  }),
  adminExcluirRota: definir({
    metodo: "DELETE",
    url: "/admin/rotas/:id",
    acesso: "rotas.gerir",
    params: ComId,
  }),
  adminListarSalas: definir({
    metodo: "GET",
    url: "/admin/salas",
    acesso: "salas.gerir",
    resposta: z.array(SalaDto),
  }),
  adminCriarSala: definir({
    metodo: "POST",
    url: "/admin/salas",
    acesso: "salas.gerir",
    corpo: NovaSala,
    resposta: SalaDto,
    status: 201,
  }),
  adminAlterarSala: definir({
    metodo: "PATCH",
    url: "/admin/salas/:id",
    acesso: "salas.gerir",
    params: ComId,
    corpo: AlteracaoSala,
    resposta: SalaDto,
  }),

  // ---- Usuários ----
  adminListarUsuarios: definir({
    metodo: "GET",
    url: "/admin/usuarios",
    acesso: "usuarios.gerir",
    consulta: FiltrosUsuarios,
    resposta: z.array(UsuarioAdminDto),
  }),
  adminFichaUsuario: definir({
    metodo: "GET",
    url: "/admin/usuarios/:id",
    acesso: "usuarios.gerir",
    params: ComId,
    resposta: FichaUsuarioDto,
  }),
  adminCriarUsuario: definir({
    metodo: "POST",
    url: "/admin/usuarios",
    acesso: "usuarios.gerir",
    corpo: NovoUsuario,
    resposta: CriacaoUsuarioDto,
    status: 201,
  }),
  adminAlterarUsuario: definir({
    metodo: "PATCH",
    url: "/admin/usuarios/:id",
    acesso: "usuarios.gerir",
    params: ComId,
    corpo: AlteracaoUsuario,
    resposta: UsuarioAdminDto,
  }),
  adminDesativarUsuario: definir({
    metodo: "POST",
    url: "/admin/usuarios/:id/desativar",
    acesso: "usuarios.gerir",
    params: ComId,
    corpo: CorpoMotivoOpcional,
    resposta: UsuarioAdminDto,
  }),
  adminReativarUsuario: definir({
    metodo: "POST",
    url: "/admin/usuarios/:id/reativar",
    acesso: "usuarios.gerir",
    params: ComId,
    corpo: CorpoMotivoOpcional,
    resposta: UsuarioAdminDto,
  }),
  adminDesbloquearUsuario: definir({
    metodo: "POST",
    url: "/admin/usuarios/:id/desbloquear",
    acesso: "usuarios.gerir",
    params: ComId,
    corpo: CorpoMotivoOpcional,
    resposta: UsuarioAdminDto,
  }),
  adminGerarConvite: definir({
    metodo: "POST",
    url: "/admin/usuarios/:id/convite",
    acesso: "usuarios.gerir",
    params: ComId,
    resposta: LinkUsoUnicoDto,
  }),
  adminGerarRedefinicao: definir({
    metodo: "POST",
    url: "/admin/usuarios/:id/redefinicao-senha",
    acesso: "usuarios.gerir",
    params: ComId,
    resposta: LinkUsoUnicoDto,
  }),
  adminCodigoPainel: definir({
    metodo: "POST",
    url: "/admin/usuarios/:id/codigo-painel",
    acesso: "usuarios.gerir",
    params: ComId,
    resposta: CodigoPainelDto,
  }),
  adminEncerrarSessoesUsuario: definir({
    metodo: "POST",
    url: "/admin/usuarios/:id/sessoes/encerrar",
    acesso: "usuarios.gerir",
    params: ComId,
    corpo: CorpoMotivoOpcional,
    resposta: z.object({ encerradas: z.number() }),
  }),
  adminLoteUsuarios: definir({
    metodo: "POST",
    url: "/admin/usuarios/lote",
    acesso: "usuarios.gerir",
    corpo: CorpoLote,
    resposta: ResultadoLoteDto,
  }),

  // ---- Aprovação do autocadastro ----
  listarAprovacoes: definir({
    metodo: "GET",
    url: "/aprovacoes",
    acesso: "usuarios.aprovar",
    resposta: z.array(AprovacaoDto),
  }),
  aprovarCadastro: definir({
    metodo: "POST",
    url: "/aprovacoes/:id/aprovar",
    acesso: "usuarios.aprovar",
    params: ComId,
    corpo: CorpoAprovar,
    resposta: UsuarioDto,
  }),
  recusarCadastro: definir({
    metodo: "POST",
    url: "/aprovacoes/:id/recusar",
    acesso: "usuarios.aprovar",
    params: ComId,
    corpo: CorpoMotivo,
  }),

  // ---- Análise: tudo no escopo de quem pede, com ?de&ate&areaIds ----
  analiseVisaoGeral: definir({
    metodo: "GET",
    url: "/analise/visao-geral",
    acesso: "analise.ver",
    consulta: ConsultaAnalise,
    resposta: VisaoGeralDto,
  }),
  analiseQuando: definir({
    metodo: "GET",
    url: "/analise/quando",
    acesso: "analise.ver",
    consulta: ConsultaAnalise,
    resposta: QuandoDto,
  }),
  analiseOnde: definir({
    metodo: "GET",
    url: "/analise/onde",
    acesso: "analise.ver",
    consulta: ConsultaAnalise,
    resposta: OndeDto,
  }),
  analiseRoteamento: definir({
    metodo: "GET",
    url: "/analise/roteamento",
    acesso: "analise.ver",
    consulta: ConsultaAnalise,
    resposta: RoteamentoDto,
  }),
  analiseDesistencia: definir({
    metodo: "GET",
    url: "/analise/desistencia",
    acesso: "analise.ver",
    consulta: ConsultaAnalise,
    resposta: DesistenciaDto,
  }),
  analiseEquipe: definir({
    metodo: "GET",
    url: "/analise/equipe",
    acesso: "analise.ver_pessoas",
    consulta: ConsultaAnalise,
    resposta: EquipeAnaliseDto,
  }),
  analiseConfiabilidade: definir({
    metodo: "GET",
    url: "/analise/confiabilidade",
    acesso: "analise.ver",
    consulta: ConsultaAnalise,
    resposta: ConfiabilidadeDto,
  }),
  analiseEmergencias: definir({
    metodo: "GET",
    url: "/analise/emergencias",
    acesso: "analise.ver",
    consulta: ConsultaAnalise,
    resposta: EmergenciasDto,
  }),

  analiseAchados: definir({
    metodo: "GET",
    url: "/analise/achados",
    acesso: "analise.ver",
    consulta: ConsultaAchados,
    resposta: z.array(AchadoDto),
  }),
  analiseAchado: definir({
    metodo: "GET",
    url: "/analise/achados/:id",
    acesso: "analise.ver",
    params: ComId,
    resposta: AchadoDto.extend({ chamados: z.array(ChamadoDto) }),
  }),

  // ---- Operacao e painel de parede ----
  operacaoAgora: definir({
    metodo: "GET",
    url: "/operacao/agora",
    acesso: "operacao.ver",
    consulta: ConsultaOperacao,
    resposta: OperacaoAgoraDto,
  }),
  operacaoSalas: definir({
    metodo: "GET",
    url: "/operacao/salas",
    acesso: "operacao.ver",
    consulta: ConsultaOperacao,
    resposta: z.array(SalaOperacaoDto),
  }),
  operacaoSala: definir({
    metodo: "GET",
    url: "/operacao/salas/:id",
    acesso: "operacao.ver",
    params: ComId,
    resposta: SalaDetalheDto,
  }),
  operacaoEquipe: definir({
    metodo: "GET",
    url: "/operacao/equipe",
    acesso: "operacao.ver",
    consulta: ConsultaOperacao,
    resposta: z.array(EquipeDaAreaDto),
  }),
  painelEstado: definir({
    metodo: "GET",
    url: "/painel/estado",
    acesso: "painel.ver",
    resposta: PainelEstadoDto,
  }),

  // ---- Avisos da operacao ----
  listarAvisos: definir({
    metodo: "GET",
    url: "/avisos",
    acesso: "avisos.receber",
    consulta: ConsultaAvisos,
    resposta: z.array(AvisoDto),
  }),
  resolverAviso: definir({
    metodo: "POST",
    url: "/avisos/:id/resolver",
    acesso: "avisos.resolver",
    params: ComId,
    corpo: CorpoResolverAviso,
    resposta: AvisoDto,
  }),

  // ---- Acessos (administrador) ----
  adminListarSessoes: definir({
    metodo: "GET",
    url: "/admin/acessos/sessoes",
    acesso: "usuarios.gerir",
    resposta: z.array(SessaoDeUsuarioDto),
  }),
  adminEncerrarSessao: definir({
    metodo: "DELETE",
    url: "/admin/acessos/sessoes/:id",
    acesso: "usuarios.gerir",
    params: ComId,
  }),
  adminTentativasLogin: definir({
    metodo: "GET",
    url: "/admin/acessos/tentativas",
    acesso: "usuarios.gerir",
    consulta: ConsultaTentativas,
    resposta: z.array(TentativasAgrupadasDto),
  }),
  adminAcessosNegados: definir({
    metodo: "GET",
    url: "/admin/acessos/negados",
    acesso: "usuarios.gerir",
    consulta: ConsultaPeriodo,
    resposta: z.array(AcessoNegadoDto),
  }),

  // ---- Configurações ----
  listarConfiguracoes: definir({
    metodo: "GET",
    url: "/configuracoes",
    acesso: "config.ver",
    consulta: ConsultaConfiguracoes,
    resposta: ConfiguracoesDto,
  }),
  alterarConfiguracao: definir({
    metodo: "PUT",
    url: "/admin/configuracoes/:chave",
    acesso: "config.gerir",
    params: z.object({ chave: ChaveConfiguracao }),
    corpo: CorpoConfiguracao,
    resposta: EntradaConfiguracaoDto,
  }),
  /** Tira o valor da área (ou o global), voltando ao que vale acima dele. */
  removerConfiguracao: definir({
    metodo: "DELETE",
    url: "/admin/configuracoes/:chave",
    acesso: "config.gerir",
    params: z.object({ chave: ChaveConfiguracao }),
    consulta: ConsultaConfiguracoes,
  }),

  // ---- Auditoria ----
  listarAuditoria: definir({
    metodo: "GET",
    url: "/admin/auditoria",
    acesso: "auditoria.ver",
    consulta: FiltrosAuditoria,
    resposta: z.array(AuditoriaDto),
  }),
  /** CSV (text/csv) com os mesmos filtros da lista. */
  exportarAuditoria: definir({
    metodo: "GET",
    url: "/admin/auditoria/csv",
    acesso: "auditoria.ver",
    consulta: FiltrosAuditoria,
    status: 200,
  }),
  desfazerAuditoria: definir({
    metodo: "POST",
    url: "/admin/auditoria/:id/desfazer",
    acesso: ["auditoria.ver", "config.gerir"] as const,
    params: ComId,
    corpo: CorpoMotivo,
    resposta: AuditoriaDto,
  }),

  // ---- Operação ----
  saude: definir({ metodo: "GET", url: "/saude", acesso: "publico", resposta: SaudeDto }),
  saudeSistema: definir({
    metodo: "GET",
    url: "/sistema/saude",
    acesso: "sistema.ver",
    resposta: SaudeSistemaDto,
  }),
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
