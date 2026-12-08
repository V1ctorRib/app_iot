import { z } from "zod";

/**
 * Contrato MQTT da botoeira (secao 5). NAO mudar sem alinhar com o firmware.
 *   <raiz>/chamados        <- JSON de chamado ou cancelamento
 *   <raiz>/<sala>/status   <- "online" | "offline" (retido, Last Will)
 *   <raiz>/<sala>/estado   <- "ocioso" | "aguardando" | "a_caminho" | "atendido" (retido)
 *   <raiz>/<sala>/resposta -> "a_caminho" | "concluido" (NAO retido)
 *   <raiz>/alertas         <- texto redundante, ignorado
 */
const codigoSala = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9_-]+$/);

export const mensagemChamado = z.object({
  tipo: z.literal("chamado"),
  id: z.string().trim().min(1).max(80),
  sala: codigoSala,
  nome: z.string().max(40).optional(),
  pedido: z.string().trim().min(1).max(60),
  descricao: z.string().trim().min(1).max(120),
  prioridade: z.enum(["normal", "alta"]).catch("normal"),
  hora: z.string().max(20).optional(),
  // A botoeira reenvia sem limite enquanto ninguem responde (Fase 2, D3)
  tentativa: z.coerce.number().int().min(1).max(1000).catch(1),
});

export const mensagemCancelamento = z.object({
  tipo: z.literal("cancelamento"),
  id: z.string().trim().min(1).max(80),
  sala: codigoSala,
  nome: z.string().optional(),
  hora: z.string().optional(),
});

export const mensagemDaBotoeira = z.discriminatedUnion("tipo", [
  mensagemChamado,
  mensagemCancelamento,
]);

export const ESTADOS = ["ocioso", "aguardando", "a_caminho", "atendido"] as const;

export type TopicoInterpretado =
  { tipo: "chamados" } | { tipo: "status" | "estado"; sala: string } | { tipo: "ignorar" };

export function interpretarTopico(raiz: string, topico: string): TopicoInterpretado {
  if (topico === `${raiz}/chamados`) return { tipo: "chamados" };
  if (!topico.startsWith(`${raiz}/`)) return { tipo: "ignorar" };
  const partes = topico.slice(raiz.length + 1).split("/");
  if (
    partes.length === 2 &&
    codigoSala.safeParse(partes[0]).success &&
    (partes[1] === "status" || partes[1] === "estado")
  )
    return { tipo: partes[1], sala: partes[0]! };
  return { tipo: "ignorar" };
}
