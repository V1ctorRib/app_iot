#include "adaptadores/rede/Rede.h"
#include <WiFi.h>
#include <string.h>
#include "config/Config.h"

Rede::Rede()
    : mqtt_(wifi_),
      topicoChamados_(String(TOPICO_RAIZ) + "/chamados"),
      topicoAlertas_(String(TOPICO_RAIZ) + "/alertas"),
      topicoStatus_(String(TOPICO_RAIZ) + "/" SALA_ID "/status"),
      topicoEstado_(String(TOPICO_RAIZ) + "/" SALA_ID "/estado"),
      topicoResposta_(String(TOPICO_RAIZ) + "/" SALA_ID "/resposta") {}

void Rede::iniciar() {
  randomSeed(esp_random());
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS, 6);

  mqtt_.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt_.setCallback([this](char* topico, byte* payload, unsigned int len) {
    aoReceber(topico, payload, len);
  });
  mqtt_.setBufferSize(512);
  mqtt_.setKeepAlive(15);

  Serial.println("Topicos:");
  Serial.println("  Chamados : " + topicoChamados_);
  Serial.println("  Resposta : " + topicoResposta_ + "  (envie: a_caminho / concluido)");
}

bool Rede::wifiConectado() { return WiFi.status() == WL_CONNECTED; }

void Rede::atualizar() {
  gerenciarConexao();
  mqtt_.loop();
}

void Rede::gerenciarConexao() {
  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - ultimaTentativaWifi_ > 10000) {
      ultimaTentativaWifi_ = millis();
      Serial.println("[WIFI] Tentando reconectar...");
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASS, 6);
    }
    return;
  }

  if (!ipLogado_) {
    ipLogado_ = true;
    Serial.print("[WIFI] Conectado! IP: ");
    Serial.println(WiFi.localIP());
  }

  if (!mqtt_.connected() && millis() - ultimaTentativaMqtt_ > 5000) {
    ultimaTentativaMqtt_ = millis();
    String clientId = String("botoeira-" SALA_ID "-") + String(random(0xffff), HEX);
    Serial.printf("[MQTT] Conectando em %s como %s...\n", MQTT_BROKER, clientId.c_str());
    if (mqtt_.connect(clientId.c_str(), topicoStatus_.c_str(), 1, true, "offline")) {
      Serial.println("[MQTT] Conectado!");
      mqtt_.publish(topicoStatus_.c_str(), "online", true);
      mqtt_.subscribe(topicoResposta_.c_str(), 1);
      if (eventos_) eventos_->aoBrokerConectado();
    } else {
      Serial.printf("[MQTT] Falhou (rc=%d). Nova tentativa em 5s.\n", mqtt_.state());
    }
  }
}

void Rede::aoReceber(char* topico, byte* payload, unsigned int len) {
  String msg;
  for (unsigned int i = 0; i < len; i++) msg += (char)payload[i];
  msg.trim();
  msg.toLowerCase();
  Serial.printf("[RESPOSTA] %s: %s\n", topico, msg.c_str());
  if (eventos_) eventos_->aoRespostaSeguranca(msg.c_str());
}

bool Rede::publicarChamado(const DadosChamado& d) {
  bool urgente = strcmp(d.prioridade, "alta") == 0;

  String json = "{";
  json += "\"tipo\":\"chamado\",";
  json += "\"id\":\"" + String(d.id) + "\",";
  json += "\"sala\":\"" SALA_ID "\",";
  json += "\"nome\":\"" SALA_NOME "\",";
  json += "\"pedido\":\"" + String(d.codigo) + "\",";
  json += "\"descricao\":\"" + String(d.descricao) + "\",";
  json += "\"prioridade\":\"" + String(d.prioridade) + "\",";
  json += "\"hora\":\"" + String(d.hora) + "\",";
  json += "\"tentativa\":" + String(d.tentativa);
  json += "}";

  String alerta = urgente ? "URGENTE! " : "";
  alerta += "[" SALA_NOME "] ";
  alerta += d.descricao;
  alerta += " - " + String(d.hora);
  if (d.tentativa > 1) alerta += " (reenvio " + String(d.tentativa) + ")";

  bool ok = mqtt_.publish(topicoChamados_.c_str(), json.c_str());
  ok = mqtt_.publish(topicoAlertas_.c_str(), alerta.c_str()) && ok;

  Serial.printf("[CHAMADO] %s -> %s\n", ok ? "ENVIADO" : "FALHOU", json.c_str());
  return ok;
}

void Rede::publicarCancelamento(const DadosCancelamento& d) {
  String json = "{\"tipo\":\"cancelamento\",\"id\":\"" + String(d.id) + "\",";
  json += "\"sala\":\"" SALA_ID "\",\"nome\":\"" SALA_NOME "\",";
  json += "\"hora\":\"" + String(d.hora) + "\"}";
  mqtt_.publish(topicoChamados_.c_str(), json.c_str());

  String alerta = "[" SALA_NOME "] Chamado CANCELADO (";
  alerta += d.descricao;
  alerta += ")";
  mqtt_.publish(topicoAlertas_.c_str(), alerta.c_str());
}

void Rede::publicarEstado(const char* estado) {
  if (mqtt_.connected()) mqtt_.publish(topicoEstado_.c_str(), estado, true);
}
