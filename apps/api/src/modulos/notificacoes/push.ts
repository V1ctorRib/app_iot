import type { Db } from "../../compartilhado/db.js";
import { perfisCom } from "../permissoes/catalogo.js";

/** Quem recebe os avisos de toda a operacao: recebe avisos e ve todas as areas. */
const PERFIS_GESTAO = () => perfisCom("avisos.receber", "chamados.ver_todas_areas");
/** Quem recebe chamados no celular. */
const PERFIS_CHAMADOS = () => perfisCom("chamados.ver");

export interface MensagemPush {
  titulo: string; // so o essencial: sala
  corpo: string; // e pedido (secao 8, item 4)
  dados?: Record<string, string>;
  emergencia?: boolean;
}

/** Porta de envio de push (Expo Push Service em producao, fake nos testes). */
export interface EnviadorPush {
  enviar(tokens: string[], msg: MensagemPush): Promise<{ tokensInvalidos: string[] }>;
}

/** Expo Push Service (usa FCM por baixo no Android). Sem SDK: so HTTP. */
export class EnviadorExpo implements EnviadorPush {
  constructor(
    private accessToken?: string,
    private log: (m: string) => void = () => undefined,
  ) {}

  async enviar(tokens: string[], msg: MensagemPush): Promise<{ tokensInvalidos: string[] }> {
    const tokensInvalidos: string[] = [];
    for (let i = 0; i < tokens.length; i += 100) {
      const lote = tokens.slice(i, i + 100);
      const corpo = lote.map((to) => ({
        to,
        title: msg.titulo,
        body: msg.corpo,
        data: msg.dados ?? {},
        sound: "default",
        priority: "high",
        channelId: msg.emergencia ? "emergencia_v2" : "chamados_v2", // mesmos ids dos canais do app
        ...(msg.emergencia ? { interruptionLevel: "critical" } : {}),
      }));
      try {
        const r = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
            ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
          },
          body: JSON.stringify(corpo),
        });
        const json = (await r.json()) as {
          data?: { status: string; details?: { error?: string } }[];
        };
        json.data?.forEach((t, idx) => {
          if (t.status === "error" && t.details?.error === "DeviceNotRegistered")
            tokensInvalidos.push(lote[idx]!);
        });
      } catch (e) {
        this.log(`falha ao enviar push: ${(e as Error).message}`);
      }
    }
    return { tokensInvalidos };
  }
}

export class EnviadorDesligado implements EnviadorPush {
  async enviar() {
    return { tokensInvalidos: [] };
  }
}

/** Escolhe os aparelhos NO SERVIDOR (o app nunca escolhe topico de push). */
export class ServicoPush {
  constructor(
    private db: Db,
    private enviador: EnviadorPush,
  ) {}

  /** Usuarios ativos e aprovados, que veem chamados, cadastrados em alguma das areas. */
  async paraAreas(areaIds: string[], msg: MensagemPush): Promise<void> {
    const { rows } = await this.db.query<{ token: string }>(
      `SELECT DISTINCT d.token FROM dispositivos_push d
         JOIN usuarios u ON u.id = d.usuario_id AND u.ativo AND u.aprovacao = 'aprovado'
         JOIN usuario_areas ua ON ua.usuario_id = u.id
        WHERE ua.area_id = ANY($1::uuid[]) AND u.perfil = ANY($2)`,
      [areaIds, PERFIS_CHAMADOS()],
    );
    await this.disparar(
      rows.map((r) => r.token),
      msg,
    );
  }

  /** A gestao: usuarios ativos que recebem avisos de todas as areas. */
  async paraGestao(msg: MensagemPush): Promise<void> {
    const { rows } = await this.db.query<{ token: string }>(
      `SELECT DISTINCT d.token FROM dispositivos_push d
         JOIN usuarios u ON u.id = d.usuario_id AND u.ativo AND u.aprovacao = 'aprovado'
        WHERE u.perfil = ANY($1)`,
      [PERFIS_GESTAO()],
    );
    await this.disparar(
      rows.map((r) => r.token),
      msg,
    );
  }

  /** Usuarios ativos das areas e a gestao, sem mandar duas vezes para o mesmo aparelho. */
  async paraAreasEGestao(areaIds: string[], msg: MensagemPush): Promise<void> {
    const { rows } = await this.db.query<{ token: string }>(
      `SELECT DISTINCT d.token FROM dispositivos_push d
         JOIN usuarios u ON u.id = d.usuario_id AND u.ativo AND u.aprovacao = 'aprovado'
        WHERE u.perfil = ANY($2)
           OR (u.perfil = ANY($3) AND EXISTS (SELECT 1 FROM usuario_areas ua
                WHERE ua.usuario_id = u.id AND ua.area_id = ANY($1::uuid[])))`,
      [areaIds, PERFIS_GESTAO(), PERFIS_CHAMADOS()],
    );
    await this.disparar(
      rows.map((r) => r.token),
      msg,
    );
  }

  /** Pessoas especificas (ex.: "seu cadastro foi aprovado"). */
  async paraUsuarios(ids: string[], msg: MensagemPush): Promise<void> {
    const { rows } = await this.db.query<{ token: string }>(
      `SELECT DISTINCT d.token FROM dispositivos_push d
         JOIN usuarios u ON u.id = d.usuario_id AND u.ativo
        WHERE u.id = ANY($1::uuid[])`,
      [ids],
    );
    await this.disparar(
      rows.map((r) => r.token),
      msg,
    );
  }

  /** Quem pode aprovar o cadastro: lideres da area pedida e quem aprova em todas as areas. */
  async paraAprovadores(areaId: string | null, msg: MensagemPush): Promise<void> {
    const { rows } = await this.db.query<{ token: string }>(
      `SELECT DISTINCT d.token FROM dispositivos_push d
         JOIN usuarios u ON u.id = d.usuario_id AND u.ativo AND u.aprovacao = 'aprovado'
        WHERE u.perfil = ANY($2)
           OR (u.perfil = ANY($3) AND EXISTS (SELECT 1 FROM usuario_areas ua
                WHERE ua.usuario_id = u.id AND ua.area_id = $1))`,
      [
        areaId,
        perfisCom("usuarios.aprovar", "chamados.ver_todas_areas"),
        perfisCom("usuarios.aprovar"),
      ],
    );
    await this.disparar(
      rows.map((r) => r.token),
      msg,
    );
  }

  /**
   * Destinatarios de um aviso (avisos.destinos nas Configuracoes). 'gestao': quem recebe avisos e ve
   * todas as areas. 'lideres': os lideres das areas do aviso; sem lider nessas areas, vai para a
   * gestao, para o aviso nunca ficar sem ninguem.
   */
  async paraAviso(
    areaIds: readonly string[],
    para: readonly ("gestao" | "lideres")[],
    msg: MensagemPush,
  ): Promise<void> {
    const lideres = perfisCom("avisos.receber").filter((p) => !PERFIS_GESTAO().includes(p));
    let gestao = para.includes("gestao");
    if (para.includes("lideres") && !gestao) {
      const { rows } = await this.db.query(
        `SELECT 1 FROM usuarios u JOIN usuario_areas ua ON ua.usuario_id = u.id
          WHERE u.ativo AND u.aprovacao = 'aprovado' AND u.perfil = ANY($2)
            AND ua.area_id = ANY($1::uuid[]) LIMIT 1`,
        [areaIds, lideres],
      );
      gestao = rows.length === 0;
    }
    const { rows } = await this.db.query<{ token: string }>(
      `SELECT DISTINCT d.token FROM dispositivos_push d
         JOIN usuarios u ON u.id = d.usuario_id AND u.ativo AND u.aprovacao = 'aprovado'
        WHERE ($4 AND u.perfil = ANY($2))
           OR ($5 AND u.perfil = ANY($3) AND EXISTS (SELECT 1 FROM usuario_areas ua
                WHERE ua.usuario_id = u.id AND ua.area_id = ANY($1::uuid[])))`,
      [areaIds, PERFIS_GESTAO(), lideres, gestao, para.includes("lideres")],
    );
    await this.disparar(
      rows.map((r) => r.token),
      msg,
    );
  }

  private async disparar(tokens: string[], msg: MensagemPush): Promise<void> {
    if (tokens.length === 0) return;
    const { tokensInvalidos } = await this.enviador.enviar(tokens, msg);
    if (tokensInvalidos.length)
      await this.db.query("DELETE FROM dispositivos_push WHERE token = ANY($1)", [tokensInvalidos]);
  }
}
