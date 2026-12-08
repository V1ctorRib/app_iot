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
  mqtt_.setSocketTimeout(5);   // espera do CONNACK: 5 s em vez de 15 (a tarefa segura a trava menos)

  trava_ = xSemaphoreCreateRecursiveMutex();
  // Nucleo 0 (o do Wi-Fi); o loop do Arduino roda no nucleo 1 e nao espera pela conexao.
  xTaskCreatePinnedToCore(tarefaConexao, "mqtt-conexao", 6144, this, 1, nullptr, 0);

  Serial.println("Topicos:");
  Serial.println("  Chamados : " + topicoChamados_);
  Serial.println("  Resposta : " + topicoResposta_ + "  (envie: a_caminho / concluido)");
}

bool Rede::wifiConectado() { return WiFi.status() == WL_CONNECTED; }

void Rede::atualizar() {
  gerenciarWifi();
  if (!trava_ || xSemaphoreTakeRecursive(trava_, 0) != pdTRUE) return;   // a tarefa esta conectando

  bool avisar = false;
  if (acabouDeConectar_) {
    acabouDeConectar_ = false;
    conectado_ = mqtt_.connected();
    avisar = conectado_;
  }
  if (conectado_) {
    mqtt_.loop();                     // respostas chegam aqui (aoReceber), no loop principal
    if (!mqtt_.connected()) {
      conectado_ = false;
      Serial.printf("[MQTT] Conexao perdida (rc=%d).\n", mqtt_.state());
    }
  }
  xSemaphoreGiveRecursive(trava_);

  // Fora da trava so por clareza: a trava e recursiva e os envios do aviso a pegam de novo.
  if (avisar && eventos_) eventos_->aoBrokerConectado();
}

void Rede::gerenciarWifi() {
  if (WiFi.status() != WL_CONNECTED) {
    ipLogado_ = false;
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
}

// Tarefa de conexao: com Wi-Fi e sem broker, tenta conectar a cada TEMPO_TENTATIVA_MQTT_MS. Pode
// ficar segundos dentro do connect: so ela espera, o loop principal segue.
void Rede::tarefaConexao(void* arg) {
  Rede* rede = (Rede*)arg;
  uint32_t ultimaTentativa = 0;
  bool primeira = true;
  for (;;) {
    bool precisa = !rede->conectado_ && !rede->acabouDeConectar_ && WiFi.status() == WL_CONNECTED;
    if (precisa && (primeira || millis() - ultimaTentativa >= TEMPO_TENTATIVA_MQTT_MS)) {
      primeira = false;
      ultimaTentativa = millis();
      rede->tentarConectarMqtt();
    }
    vTaskDelay(pdMS_TO_TICKS(200));
  }
}

void Rede::tentarConectarMqtt() {
  xSemaphoreTakeRecursive(trava_, portMAX_DELAY);
  if (!mqtt_.connected()) {
    String clientId = String("botoeira-" SALA_ID "-") + String(random(0xffff), HEX);
    Serial.printf("[MQTT] Conectando em %s como %s...\n", MQTT_BROKER, clientId.c_str());
    if (mqtt_.connect(clientId.c_str(), topicoStatus_.c_str(), 1, true, "offline")) {
      Serial.println("[MQTT] Conectado!");
      mqtt_.publish(topicoStatus_.c_str(), "online", true);
      mqtt_.subscribe(topicoResposta_.c_str(), 1);
      acabouDeConectar_ = true;       // o loop principal avisa a aplicacao
    } else {
      Serial.printf("[MQTT] Falhou (rc=%d). Nova tentativa em %lus.\n", mqtt_.state(),
                    (unsigned long)(TEMPO_TENTATIVA_MQTT_MS / 1000));
    }
  }
  xSemaphoreGiveRecursive(trava_);
}

// Publica so com o broker conectado e sem esperar pela tarefa de conexao (se ela estiver com a
// trava, o broker caiu e o envio fica na fila da aplicacao).
bool Rede::publicar(const char* topico, const char* msg, bool retido) {
  if (!conectado_ || !trava_) return false;
  if (xSemaphoreTakeRecursive(trava_, 0) != pdTRUE) return false;
  bool ok = mqtt_.publish(topico, msg, retido);
  xSemaphoreGiveRecursive(trava_);
  return ok;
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

  bool ok = publicar(topicoChamados_.c_str(), json.c_str(), false);
  if (ok) publicar(topicoAlertas_.c_str(), alerta.c_str(), false);   // o alerta e so notificacao

  Serial.printf("[CHAMADO] %s -> %s\n", ok ? "ENVIADO" : "FALHOU", json.c_str());
  return ok;
}

bool Rede::publicarCancelamento(const DadosCancelamento& d) {
  String json = "{\"tipo\":\"cancelamento\",\"id\":\"" + String(d.id) + "\",";
  json += "\"sala\":\"" SALA_ID "\",\"nome\":\"" SALA_NOME "\",";
  json += "\"hora\":\"" + String(d.hora) + "\"}";
  if (!publicar(topicoChamados_.c_str(), json.c_str(), false)) return false;

  String alerta = "[" SALA_NOME "] Chamado CANCELADO (";
  alerta += d.descricao;
  alerta += ")";
  publicar(topicoAlertas_.c_str(), alerta.c_str(), false);
  return true;
}

void Rede::publicarEstado(const char* estado) {
  publicar(topicoEstado_.c_str(), estado, true);
}
