// "Em servico": a pessoa liga e desliga o turno no app. Idempotente: ligar duas vezes mantem o
// mesmo turno. O turno fecha sozinho no logout do ultimo aparelho, na desativacao, na troca de area
// (reabre com as areas novas) e quando passa da duracao maxima (Configuracoes > turnos).
import { endpoints, type TurnoDto } from "@botoeira/contrato";
import type { FastifyInstance } from "fastify";
import { emTransacao, type Db, type Executor } from "../../compartilhado/db.js";
import { invalido } from "../../compartilhado/erros.js";
import { registrarEndpoint } from "../../compartilhado/endpoint.js";
import type { HubTempoReal } from "../notificacoes/hub.js";
import { abrirTurno, estadoDoTurno, fecharTurno } from "./repositorio.js";

export async function turnoDto(c: Executor, usuarioId: string): Promise<TurnoDto> {
  const t = await estadoDoTurno(c, usuarioId);
  return { emServico: t.emServico, desde: t.desde?.toISOString() ?? null, areas: t.areas };
}

export function rotasTurnos(app: FastifyInstance, db: Db, hub: HubTempoReal) {
  registrarEndpoint(app, endpoints.meuTurno, async (req) => turnoDto(db, req.usuario.id));

  registrarEndpoint(app, endpoints.definirTurno, async (req) => {
    const u = req.usuario;
    if (req.body.emServico && u.areaIds.length === 0)
      throw invalido("Você ainda não tem área: não há chamados para receber.");
    const dto = await emTransacao(db, async (c) => {
      if (req.body.emServico) await abrirTurno(c, u.id);
      else await fecharTurno(c, u.id, "proprio");
      return turnoDto(c, u.id);
    });
    hub.enviarParaUsuario(u.id, { tipo: "turno.atualizado", dados: dto });
    return dto;
  });
}
