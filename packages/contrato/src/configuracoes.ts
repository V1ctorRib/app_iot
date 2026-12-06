import { z } from "zod";
import { DataHora } from "./comum.js";

// Configurações da operação (Console → Configurações). O valor de cada chave é validado por este
// schema no servidor. As chaves "por área" aceitam um valor por área, que vale no lugar do global.

const HoraMinuto = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

export const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
export const DiaSemana = z.enum(DIAS_SEMANA);
export type DiaSemana = z.infer<typeof DiaSemana>;

export const TIPOS_AVISO = [
  "sem_rota",
  "botoeira_offline",
  "sala_sem_chamado",
  "botoeira_desvinculada",
  "broker",
  "cadastro_pendente",
  "escalonamento",
  "botoeira_nova",
] as const;
export const TipoAviso = z.enum(TIPOS_AVISO);
export type TipoAviso = z.infer<typeof TipoAviso>;

export const Destinatario = z.enum(["lideres", "gestao"]);

export const ConfigMetas = z.object({
  respostaMin: z.number().int().min(1).max(240),
  atendimentoMin: z.number().int().min(1).max(1440).nullable(),
});

export const EtapaEscalonamento = z
  .object({
    /** Vence em N vezes a meta de resposta da área. */
    multiploMeta: z.number().min(1).max(10).optional(),
    /** Ou vence em N minutos fixos. */
    aposMin: z.number().int().min(1).max(1440).optional(),
    avisar: Destinatario,
  })
  .refine((e) => (e.multiploMeta === undefined) !== (e.aposMin === undefined), {
    message: "Cada etapa usa múltiplo da meta ou minutos, não os dois",
  });
export type EtapaEscalonamento = z.infer<typeof EtapaEscalonamento>;

export const ConfigEscalonamento = z.object({ etapas: z.array(EtapaEscalonamento).max(5) });

export const FaixaHorario = z.object({ inicio: HoraMinuto, fim: HoraMinuto });
export const ConfigExpediente = z.object({
  /** Nulo: 24 horas, todos os dias. Dia ausente: sem expediente nesse dia. */
  dias: z.partialRecord(DiaSemana, z.array(FaixaHorario).max(4)).nullable(),
  /** Quem recebe o push de um chamado normal fora do expediente. */
  foraDoExpediente: z.enum(["normal", "lideres", "gestao", "ninguem"]),
});

export const ConfigNotificacao = z.object({
  /** Push só para quem está em serviço. */
  respeitarTurnos: z.boolean(),
  /** Ninguém em serviço na área: quem recebe. */
  semNinguemEmServico: z.enum(["todos", "lideres", "gestao"]),
});

export const ConfigEmergencia = z.object({
  metaRespostaMin: z.number().int().min(1).max(60).nullable(),
  /** Toda a área recebe a emergência, mesmo quem está fora de serviço. */
  todosDaAreaSempre: z.boolean(),
});

export const ConfigAvisos = z.object({
  botoeiraOfflineMin: z.number().int().min(1).max(240),
  salaSemChamadoMin: z.number().int().min(1).max(60),
  destinos: z.partialRecord(
    TipoAviso,
    z.object({ push: z.boolean(), para: z.array(Destinatario).max(2) }),
  ),
});

export const ConfigAchados = z.object({
  capacidade: z.object({
    minChamados: z.number().int().min(1),
    fatorMeta: z.number().min(1),
    chamadosPorPessoa: z.number().min(0),
    semanas: z.number().int().min(1).max(12),
  }),
  reincidencia: z.object({
    minPedidos: z.number().int().min(2),
    dias: z.number().int().min(1).max(60),
    fatorSegunda: z.number().min(1),
  }),
  rotaFaltando: z.object({ minOcorrencias: z.number().int().min(1) }),
  transferencia: z.object({
    minTransferencias: z.number().int().min(1),
    percentualPar: z.number().min(1).max(100),
  }),
  desistencia: z.object({
    minChamados: z.number().int().min(1),
    percentual: z.number().min(1).max(100),
  }),
  ninguemEmServico: z.object({ minOcorrencias: z.number().int().min(1) }),
  botoeiraInstavel: z.object({
    minReinicios: z.number().int().min(1),
    minOfflineMin: z.number().int().min(1),
  }),
});

export const ConfigCadastro = z.object({ politica: z.enum(["aprovacao", "automatica"]) });

export const ConfigRetencao = z.object({
  /** Nulo: os chamados ficam para sempre (são a base da análise). */
  chamadosMeses: z.number().int().min(6).nullable(),
  /** Nulo: a auditoria administrativa fica para sempre. */
  auditoriaAdminMeses: z.number().int().min(12).nullable(),
  auditoriaAcessosDias: z.number().int().min(30),
  tentativasLoginDias: z.number().int().min(7),
  sessoesDias: z.number().int().min(7),
  /** A confiabilidade compara semanas: pelo menos 35 dias. */
  botoeiraEventosDias: z.number().int().min(35),
  pushEnviosDias: z.number().int().min(7),
  eventosSistemaDias: z.number().int().min(7),
});

export const ConfigTurnos = z.object({ duracaoMaximaHoras: z.number().int().min(1).max(24) });

export const SCHEMAS_DE_CONFIGURACAO = {
  metas: ConfigMetas,
  escalonamento: ConfigEscalonamento,
  expediente: ConfigExpediente,
  notificacao: ConfigNotificacao,
  emergencia: ConfigEmergencia,
  avisos: ConfigAvisos,
  achados: ConfigAchados,
  cadastro: ConfigCadastro,
  retencao: ConfigRetencao,
  turnos: ConfigTurnos,
} as const;

export type ChaveConfiguracao = keyof typeof SCHEMAS_DE_CONFIGURACAO;
export const CHAVES_DE_CONFIGURACAO = Object.keys(SCHEMAS_DE_CONFIGURACAO) as ChaveConfiguracao[];
export const ChaveConfiguracao = z.enum(
  CHAVES_DE_CONFIGURACAO as [ChaveConfiguracao, ...ChaveConfiguracao[]],
);
export type Configuracoes = {
  [K in ChaveConfiguracao]: z.infer<(typeof SCHEMAS_DE_CONFIGURACAO)[K]>;
};

/** Chaves que aceitam valor por área. */
export const CONFIG_POR_AREA: readonly ChaveConfiguracao[] = [
  "metas",
  "escalonamento",
  "expediente",
  "notificacao",
];

/**
 * Padrões. Só viram linha no banco na primeira alteração, menos as metas (5 min para a Segurança e
 * 10 para as demais), semeadas pela migration 008.
 */
export const PADROES_DE_CONFIGURACAO: Configuracoes = {
  metas: { respostaMin: 10, atendimentoMin: null },
  escalonamento: {
    etapas: [
      { multiploMeta: 1, avisar: "lideres" },
      { multiploMeta: 2, avisar: "gestao" },
    ],
  },
  expediente: { dias: null, foraDoExpediente: "normal" },
  notificacao: { respeitarTurnos: true, semNinguemEmServico: "todos" },
  emergencia: { metaRespostaMin: null, todosDaAreaSempre: false },
  avisos: {
    botoeiraOfflineMin: 5,
    salaSemChamadoMin: 2,
    destinos: {
      sem_rota: { push: true, para: ["gestao"] },
      botoeira_offline: { push: true, para: ["gestao"] },
      sala_sem_chamado: { push: true, para: ["gestao"] },
      botoeira_desvinculada: { push: false, para: ["gestao", "lideres"] },
      broker: { push: true, para: ["gestao"] },
      cadastro_pendente: { push: true, para: ["lideres"] },
      escalonamento: { push: true, para: ["lideres", "gestao"] },
      botoeira_nova: { push: false, para: ["gestao"] },
    },
  },
  achados: {
    capacidade: { minChamados: 10, fatorMeta: 1.5, chamadosPorPessoa: 2, semanas: 4 },
    reincidencia: { minPedidos: 5, dias: 7, fatorSegunda: 2 },
    rotaFaltando: { minOcorrencias: 3 },
    transferencia: { minTransferencias: 5, percentualPar: 40 },
    desistencia: { minChamados: 10, percentual: 20 },
    ninguemEmServico: { minOcorrencias: 3 },
    botoeiraInstavel: { minReinicios: 3, minOfflineMin: 60 },
  },
  cadastro: { politica: "aprovacao" },
  retencao: {
    chamadosMeses: null,
    auditoriaAdminMeses: null,
    auditoriaAcessosDias: 365,
    tentativasLoginDias: 90,
    sessoesDias: 90,
    botoeiraEventosDias: 180,
    pushEnviosDias: 90,
    eventosSistemaDias: 90,
  },
  turnos: { duracaoMaximaHoras: 14 },
};

export const EntradaConfiguracaoDto = z.object({
  chave: ChaveConfiguracao,
  valor: z.unknown(),
  /** De onde vem o valor que vale: da própria área, do global ou o padrão do sistema. */
  origem: z.enum(["area", "global", "padrao"]),
  atualizadoEm: DataHora.nullable(),
  atualizadoPor: z.object({ id: z.string(), nome: z.string() }).nullable(),
});
export type EntradaConfiguracaoDto = z.infer<typeof EntradaConfiguracaoDto>;

export const ConfiguracoesDto = z.object({
  globais: z.array(EntradaConfiguracaoDto),
  areas: z.array(z.object({ areaId: z.string(), entradas: z.array(EntradaConfiguracaoDto) })),
});
export type ConfiguracoesDto = z.infer<typeof ConfiguracoesDto>;

export const ConsultaConfiguracoes = z.object({ areaId: z.string().uuid().optional() });

export const CorpoConfiguracao = z.object({
  areaId: z.string().uuid().nullable().default(null),
  valor: z.unknown(),
  motivo: z.string().trim().max(300).optional(),
});
