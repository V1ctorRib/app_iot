import { z } from "zod";

/**
 * Perfis de acesso. As permissões de cada um ficam só no servidor (ADR-0005). O líder é um agente
 * que acompanha a própria equipe; o painel é a TV da parede, que só vê o estado sem nomes.
 */
export const PERFIS = ["agente", "lider", "gestor", "administrador", "painel"] as const;
export const Perfil = z.enum(PERFIS);
export type Perfil = z.infer<typeof Perfil>;

export const STATUS_CHAMADO = ["aguardando", "a_caminho", "atendido", "cancelado"] as const;
export const StatusChamado = z.enum(STATUS_CHAMADO);
export type StatusChamado = z.infer<typeof StatusChamado>;
export const STATUS_ABERTOS: StatusChamado[] = ["aguardando", "a_caminho"];

export const Prioridade = z.enum(["normal", "alta"]);
export type Prioridade = z.infer<typeof Prioridade>;

/** Data e hora em ISO 8601, como a API sempre devolve. */
export const DataHora = z.string();

export const AreaResumo = z.object({ id: z.string(), codigo: z.string(), nome: z.string() });
export type AreaResumo = z.infer<typeof AreaResumo>;

export const Aprovacao = z.enum(["pendente", "aprovado", "recusado"]);
export type Aprovacao = z.infer<typeof Aprovacao>;

export const PessoaResumo = z.object({ id: z.string(), nome: z.string() });
export type PessoaResumo = z.infer<typeof PessoaResumo>;

/** Corpo de toda resposta de erro da API. */
export const ErroApi = z.object({
  codigo: z.string(),
  mensagem: z.string(),
  campos: z.array(z.object({ campo: z.string(), mensagem: z.string() })).optional(),
  assumidoPor: z.object({ nome: z.string() }).optional(),
});
export type ErroApi = z.infer<typeof ErroApi>;

/**
 * Lista na query string: "aguardando,a_caminho" (ou o parâmetro repetido). O cliente pode passar
 * o array, que vira a lista separada por vírgula na URL.
 */
export const listaNaConsulta = <T extends z.ZodType<unknown, string>>(item: T) =>
  z.union([
    z.array(item),
    z
      .string()
      .transform((s) =>
        s
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
      )
      .pipe(z.array(item)),
  ]);
