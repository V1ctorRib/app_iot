// Push de chamado novo: carrega quem pode receber (as pessoas das areas e a gestao, com o turno) e
// as regras de cada area (Configuracoes), e entrega a escolha a escolherDestinatarios (puro).
import type { ChamadoDto } from "@botoeira/contrato";
import type { Db } from "../../compartilhado/db.js";
import type { Relogio } from "../../compartilhado/relogio.js";
import type { ServicoConfiguracoes } from "../configuracoes/servico.js";
import { perfisCom } from "../permissoes/catalogo.js";
import {
  escolherDestinatarios,
  type Candidato,
  type Destinatarios,
  type RegrasDaArea,
} from "./destinatarios.js";
import { dentroDoExpediente } from "./expediente.js";
import type { MensagemPush, ServicoPush } from "./push.js";

export class PushDeChamado {
  constructor(
    private db: Db,
    private push: ServicoPush,
    private config: ServicoConfiguracoes,
    private relogio: Relogio,
    private fuso: string,
  ) {}

  async destinatarios(
    c: Pick<ChamadoDto, "prioridade"> & { areaIds: string[] },
    agora = this.relogio.agora(),
  ): Promise<Destinatarios> {
    const { rows } = await this.db.query<{
      id: string;
      perfil: Candidato["perfil"];
      area_ids: string[];
      em_servico: boolean;
    }>(
      `SELECT u.id, u.perfil,
              COALESCE(array_agg(ua.area_id) FILTER (WHERE ua.area_id IS NOT NULL), '{}') AS area_ids,
              EXISTS (SELECT 1 FROM turnos t WHERE t.usuario_id = u.id AND t.fim IS NULL) AS em_servico
         FROM usuarios u LEFT JOIN usuario_areas ua ON ua.usuario_id = u.id
        WHERE u.ativo AND u.aprovacao = 'aprovado'
          AND (u.perfil = ANY($2)
               OR EXISTS (SELECT 1 FROM usuario_areas x WHERE x.usuario_id = u.id AND x.area_id = ANY($1::uuid[])))
        GROUP BY u.id`,
      [c.areaIds, perfisCom("avisos.receber", "chamados.ver_todas_areas")],
    );
    const regras = new Map<string, RegrasDaArea>();
    for (const a of c.areaIds) {
      const expediente = await this.config.obter("expediente", a);
      regras.set(a, {
        expediente,
        notificacao: await this.config.obter("notificacao", a),
        dentroDoExpediente: dentroDoExpediente(expediente, agora, this.fuso),
      });
    }
    return escolherDestinatarios({
      prioridade: c.prioridade,
      areaIds: c.areaIds,
      regras: (a) => regras.get(a)!,
      emergencia: await this.config.obter("emergencia"),
      candidatos: rows.map((r) => ({
        id: r.id,
        perfil: r.perfil,
        areaIds: r.area_ids,
        emServico: r.em_servico,
      })),
    });
  }

  async enviar(dto: ChamadoDto, msg: MensagemPush): Promise<Destinatarios> {
    const d = await this.destinatarios({
      prioridade: dto.prioridade,
      areaIds: dto.areas.map((a) => a.id),
    });
    await this.push.paraUsuarios(d.usuarioIds, msg);
    return d;
  }
}
