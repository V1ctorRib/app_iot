import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import mqtt, { type MqttClient } from "mqtt";
import type { Config } from "../../compartilhado/config.js";
import { FilaPorChave } from "../../compartilhado/filaPorChave.js";
import type { PublicadorBotoeira, ServicoChamados } from "../../modulos/chamados/servico.js";
import type { ServicoAvisos } from "../../modulos/avisos/servico.js";
import type { ServicoBotoeiras } from "../../modulos/salas/servico.js";
import { ESTADOS, interpretarTopico, mensagemDaBotoeira } from "./contrato.js";

type Log = { info(m: string): void; warn(m: string): void; error(m: string): void };

/**
 * Unico ponto do sistema que fala MQTT (o app nunca fala com o broker).
 * Assina chamados/status/estado e publica a resposta para a botoeira.
 */
export class IntegracaoMqtt implements PublicadorBotoeira {
  private cliente?: MqttClient;
  private estavaConectado = false;
  /** Mensagens de uma mesma sala sao tratadas em ordem; salas diferentes, em paralelo. */
  private readonly filaPorSala = new FilaPorChave();

  constructor(
    private cfg: Pick<
      Config,
      "MQTT_URL" | "MQTT_USUARIO" | "MQTT_SENHA" | "MQTT_CA_ARQUIVO" | "MQTT_RAIZ"
    >,
    private chamados: ServicoChamados,
    private botoeiras: ServicoBotoeiras,
    private avisos: ServicoAvisos,
    private log: Log,
    /** Grava em eventos_sistema (tela de Saude). */
    private registrarEvento: (
      tipo: "broker_conectado" | "broker_desconectado",
    ) => Promise<void> = async () => undefined,
  ) {}

  get conectado(): boolean {
    return this.cliente?.connected ?? false;
  }

  conectar(): void {
    if (!this.cfg.MQTT_URL) {
      this.log.warn("MQTT_URL vazio: backend sem integracao com as botoeiras");
      return;
    }
    const raiz = this.cfg.MQTT_RAIZ;
    this.cliente = mqtt.connect(this.cfg.MQTT_URL, {
      clientId: `botoeira-backend-${randomBytes(4).toString("hex")}`,
      username: this.cfg.MQTT_USUARIO || undefined,
      password: this.cfg.MQTT_SENHA || undefined,
      ca: this.cfg.MQTT_CA_ARQUIVO ? readFileSync(this.cfg.MQTT_CA_ARQUIVO) : undefined,
      reconnectPeriod: 5000,
      connectTimeout: 10_000,
      clean: true,
    });

    this.cliente.on("connect", () => {
      this.log.info(`MQTT conectado em ${this.cfg.MQTT_URL} (raiz ${raiz})`);
      this.cliente!.subscribe(
        [`${raiz}/chamados`, `${raiz}/+/status`, `${raiz}/+/estado`],
        { qos: 1 },
        (e) => {
          if (e) this.log.error(`falha ao assinar topicos: ${e.message}`);
        },
      );
      // Ao (re)conectar, fecha o aviso do broker, inclusive um que ficou aberto antes de reiniciar
      if (!this.estavaConectado) {
        void this.registrarEvento("broker_conectado").catch(() => undefined);
        void this.avisos.resolverPorCondicao(["broker"]);
      }
      this.estavaConectado = true;
    });

    this.cliente.on("close", () => {
      if (this.estavaConectado) {
        // Operabilidade: alerta quando o backend perde o broker
        this.log.error("MQTT desconectado - tentando reconectar");
        void this.registrarEvento("broker_desconectado").catch(() => undefined);
        void this.avisos.abrir({
          tipo: "broker",
          chave: "broker",
          severidade: "critico",
          titulo: "Sem conexão com as botoeiras",
          texto:
            "O servidor perdeu a conexão com o broker MQTT. Os chamados novos não chegam até ele voltar.",
        });
      }
      this.estavaConectado = false;
    });
    this.cliente.on("error", (e) => this.log.error(`MQTT: ${e.message}`));

    this.cliente.on("message", (topico, payload, pacote) => {
      this.tratar(topico, payload.toString("utf8"), pacote.retain).catch((e) =>
        this.log.error(`erro ao tratar ${topico}: ${(e as Error).message}`),
      );
    });
  }

  /**
   * Trata uma mensagem da botoeira. As mensagens de cada sala passam por uma fila: um
   * "cancelamento" seguido de "ocioso", ou um "ocioso" seguido de um chamado novo, sao sempre
   * processados na ordem em que a botoeira publicou.
   */
  async tratar(topico: string, texto: string, retido: boolean): Promise<void> {
    const t = interpretarTopico(this.cfg.MQTT_RAIZ, topico);
    if (t.tipo === "ignorar") return;

    if (t.tipo === "chamados") {
      let json: unknown;
      try {
        json = JSON.parse(texto);
      } catch {
        this.log.warn(`JSON invalido em ${topico}: ${texto.slice(0, 200)}`);
        return;
      }
      const msg = mensagemDaBotoeira.safeParse(json);
      if (!msg.success) {
        this.log.warn(`mensagem fora do contrato em ${topico}: ${texto.slice(0, 200)}`);
        return;
      }
      const m = msg.data;
      await this.filaPorSala.executar(m.sala, async () => {
        if (m.tipo === "chamado") await this.chamados.receberChamado(m);
        else await this.chamados.receberCancelamento(m);
      });
      return;
    }

    const valor = texto.trim().toLowerCase();
    const sala = t.sala;
    await this.filaPorSala.executar(sala, async () => {
      if (t.tipo === "status") {
        if (valor === "online" || valor === "offline")
          await this.botoeiras.atualizarStatus(sala, valor, retido);
        return;
      }
      if (!(ESTADOS as readonly string[]).includes(valor)) return;
      await this.botoeiras.atualizarEstado(sala, valor, retido);
      // "ocioso" (retido ou nao): a botoeira nao acompanha mais nenhum chamado da sala, por
      // exemplo porque reiniciou. Os abertos ficam marcados e a gestao e avisada; nada e cancelado.
      if (valor === "ocioso") await this.chamados.desvincularDaSala(sala, "reinicio");
      // "a caminho" com o chamado ja concluido: o "concluido" se perdeu; a botoeira recebe de novo.
      if (valor === "a_caminho") await this.chamados.conferirBotoeiraACaminho(sala);
    });
  }

  /** Resposta para a botoeira: texto simples, QoS 1, NUNCA retida (secao 5, item 5). */
  async responder(salaCodigo: string, status: "a_caminho" | "concluido"): Promise<boolean> {
    const c = this.cliente;
    if (!c?.connected) return false;
    const topico = `${this.cfg.MQTT_RAIZ}/${salaCodigo}/resposta`;
    try {
      await c.publishAsync(topico, status, { qos: 1, retain: false });
      this.log.info(`resposta enviada: ${topico} = ${status}`);
      return true;
    } catch (e) {
      this.log.error(`falha ao publicar ${topico}: ${(e as Error).message}`);
      return false;
    }
  }

  async encerrar(): Promise<void> {
    await this.cliente?.endAsync();
  }
}
