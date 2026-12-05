// Publica um chamado igual ao da botoeira, no broker configurado no .env (substitui o mosquitto_pub).
//   npm run simular:chamado -- limpeza
//   npm run simular:chamado -- emergencia sala-03
//   npm run simular:chamado -- cancelar sala-03-1-100
//   npm run simular:chamado -- status offline
import { readFileSync } from "node:fs";
import mqtt from "mqtt";
import { carregarConfig } from "../src/compartilhado/config.js";

const DESCRICOES: Record<string, string> = {
  ar_ligar: "Ar-cond.: ligar",
  ar_desligar: "Ar-cond.: desligar",
  ar_mais_frio: "Ar-cond.: mais frio",
  ar_menos_frio: "Ar-cond.: menos frio",
  apoio: "Apoio da seguranca",
  manut_luz: "Manut.: iluminacao",
  manut_projetor: "Manut.: projetor/TV",
  manut_energia: "Manut.: tomada",
  manut_porta: "Manut.: porta",
  manut_outro: "Manut.: outro",
  limpeza: "Limpeza da sala",
  ti: "Internet / TI",
  emergencia: "EMERGENCIA",
};

const cfg = carregarConfig();
const [acao = "limpeza", arg2, arg3] = process.argv.slice(2);
const sala = acao === "cancelar" || acao === "status" ? (arg3 ?? "sala-03") : (arg2 ?? "sala-03");
const hora = new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" });

let topico = `${cfg.MQTT_RAIZ}/chamados`;
let payload: string;
let retido = false;
if (acao === "cancelar") {
  payload = JSON.stringify({ tipo: "cancelamento", id: arg2, sala, nome: "Sala 03", hora });
} else if (acao === "status") {
  topico = `${cfg.MQTT_RAIZ}/${sala}/status`;
  payload = arg2 ?? "online";
  retido = true;
} else {
  const id = `${sala}-1-${Math.floor(Date.now() / 1000) % 100000}`;
  payload = JSON.stringify({
    tipo: "chamado",
    id,
    sala,
    nome: sala.replace("sala-", "Sala "),
    pedido: acao,
    descricao: DESCRICOES[acao] ?? acao,
    prioridade: acao === "emergencia" ? "alta" : "normal",
    hora,
    tentativa: 1,
  });
}

const c = mqtt.connect(cfg.MQTT_URL, {
  username: cfg.MQTT_USUARIO || undefined,
  password: cfg.MQTT_SENHA || undefined,
  ca: cfg.MQTT_CA_ARQUIVO ? readFileSync(cfg.MQTT_CA_ARQUIVO) : undefined,
  connectTimeout: 10_000,
});
c.on("error", (e) => {
  console.error(`Erro MQTT: ${e.message}`);
  process.exit(1);
});
c.on("connect", async () => {
  await c.publishAsync(topico, payload, { qos: 1, retain: retido });
  console.log(`Publicado em ${topico}:\n${payload}`);
  await c.endAsync();
});
