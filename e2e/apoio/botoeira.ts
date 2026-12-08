// O teste faz o papel da botoeira: publica no broker exatamente o que o firmware publica
// (apps/api/src/integracoes/mqtt/contrato.ts) e escuta as respostas que o backend manda de volta.
import { expect } from "@playwright/test";
import mqtt from "mqtt";

export const RAIZ = "e2e/botoeira";
const URL_BROKER = process.env.E2E_MQTT_URL ?? "mqtt://127.0.0.1:18830";

export class Botoeira {
  private readonly respostas: string[] = [];

  private constructor(
    private readonly cliente: mqtt.MqttClient,
    readonly sala: string,
  ) {
    cliente.on("message", (topico, corpo) => {
      if (topico === `${RAIZ}/${sala}/resposta`) this.respostas.push(corpo.toString());
    });
  }

  /** Liga a botoeira da sala: assina as respostas e avisa que está online (retido, como o LWT). */
  static async ligar(sala: string): Promise<Botoeira> {
    const cliente = await mqtt.connectAsync(URL_BROKER, { connectTimeout: 10_000 });
    const b = new Botoeira(cliente, sala);
    await cliente.subscribeAsync(`${RAIZ}/${sala}/resposta`, { qos: 1 });
    await cliente.publishAsync(`${RAIZ}/${sala}/status`, "online", { qos: 1, retain: true });
    return b;
  }

  /** Aperta um botão: publica o JSON de chamado e devolve o id que a botoeira gerou. */
  async chamar(
    pedido: string,
    descricao: string,
    prioridade: "normal" | "alta" = "normal",
  ): Promise<string> {
    const id = `${this.sala}-e2e-${Date.now()}`;
    const corpo = {
      tipo: "chamado",
      id,
      sala: this.sala,
      nome: this.sala.replace("sala-", "Sala "),
      pedido,
      descricao,
      prioridade,
      hora: new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      tentativa: 1,
    };
    await this.cliente.publishAsync(`${RAIZ}/chamados`, JSON.stringify(corpo), { qos: 1 });
    return id;
  }

  /** Espera o backend responder à botoeira ("a_caminho" ou "concluido"). */
  async esperarResposta(texto: "a_caminho" | "concluido") {
    await expect.poll(() => this.respostas, { timeout: 15_000 }).toContain(texto);
  }

  async desligar() {
    await this.cliente.endAsync();
  }
}
