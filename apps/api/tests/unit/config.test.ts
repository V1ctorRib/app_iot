import { describe, expect, it } from "vitest";
import {
  ADMIN_SENHA_EXEMPLO,
  carregarConfig,
  JWT_SEGREDO_EXEMPLO,
  riscosDaConfiguracao,
} from "../../src/compartilhado/config.js";

// Configuracao do .env.example (a da demonstracao)
const exemplo = {
  DATABASE_URL: "postgres://botoeira:botoeira@localhost:5432/botoeira",
  CORS_ORIGENS: "*",
  JWT_SEGREDO: JWT_SEGREDO_EXEMPLO,
  ADMIN_EMAIL: "admin@hubgoias.local",
  ADMIN_SENHA: ADMIN_SENHA_EXEMPLO,
  MQTT_URL: "mqtt://broker.hivemq.com:1883",
  CADASTRO_ABERTO: "true",
  CADASTRO_DOMINIOS: "",
};

// Uma configuracao de piloto correta
const piloto = {
  ...exemplo,
  APP_ENV: "piloto",
  JWT_SEGREDO: "x".repeat(64),
  ADMIN_SENHA: "OutraSenha!Forte#2026",
  CORS_ORIGENS: "https://botoeira.hubgoias.com.br",
  MQTT_URL: "mqtts://mqtt.hubgoias.com.br:8883",
  CADASTRO_ABERTO: "false",
};

const erroDe = (env: Record<string, string>) => {
  try {
    carregarConfig(env);
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};

describe("APP_ENV", () => {
  it("local (padrao) aceita a configuracao do .env.example, como no PoC", () => {
    const c = carregarConfig(exemplo);
    expect(c.APP_ENV).toBe("local");
    expect(c.CADASTRO_ABERTO).toBe(true);
  });

  it("piloto com a configuracao do .env.example nao sobe e lista todos os problemas", () => {
    const msg = erroDe({ ...exemplo, APP_ENV: "piloto" });
    expect(msg).toContain("JWT_SEGREDO");
    expect(msg).toContain("ADMIN_SENHA");
    expect(msg).toContain("CORS_ORIGENS");
    expect(msg).toContain("mqtts://");
    expect(msg).toContain("broker publico");
    expect(msg).toContain("CADASTRO_ABERTO");
  });

  it("piloto com tudo configurado sobe", () => {
    expect(erroDe(piloto)).toBe("");
  });

  it.each([
    ["origem http", { CORS_ORIGENS: "https://a.com.br,http://b.com.br" }, "https://"],
    ["MQTT sem TLS", { MQTT_URL: "mqtt://mqtt.hubgoias.com.br:1883" }, "mqtts://"],
    ["MQTT vazio", { MQTT_URL: "" }, "MQTT_URL"],
    ["broker publico com TLS", { MQTT_URL: "mqtts://test.mosquitto.org:8883" }, "broker publico"],
    ["autocadastro ligado por padrao", { CADASTRO_ABERTO: "" }, "CADASTRO_ABERTO"],
  ])("producao recusa %s", (_nome, mudanca, trecho) => {
    expect(erroDe({ ...piloto, APP_ENV: "producao", ...mudanca })).toContain(trecho);
  });

  it("autocadastro aberto e aceito fora do local quando restrito a um dominio", () => {
    expect(
      erroDe({ ...piloto, CADASTRO_ABERTO: "true", CADASTRO_DOMINIOS: "hubgoias.com.br" }),
    ).toBe("");
  });

  it("APP_ENV desconhecido e recusado", () => {
    expect(erroDe({ ...exemplo, APP_ENV: "prod" })).toContain("APP_ENV");
  });

  it("local sobe com o .env.example, mas os riscos ficam listados para o aviso no log", () => {
    const c = carregarConfig(exemplo);
    expect(c.APP_ENV).toBe("local");
    const riscos = riscosDaConfiguracao(c);
    expect(riscos.length).toBeGreaterThanOrEqual(5);
    expect(riscos.join("\n")).toContain("JWT_SEGREDO");
    expect(riscosDaConfiguracao(carregarConfig(piloto))).toEqual([]);
  });
});
