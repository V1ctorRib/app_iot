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

// Motivo da queda ou da recusa do Wi-Fi, para diagnosticar a placa pelo Serial.
static const char* motivoWifi(uint8_t r) {
  switch (r) {
    case WIFI_REASON_NO_AP_FOUND:            return "rede nao encontrada (nome errado ou banda 5 GHz)";
    case WIFI_REASON_AUTH_FAIL:              return "autenticacao recusada (senha ou seguranca WPA3)";
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT: return "senha errada";
    case WIFI_REASON_HANDSHAKE_TIMEOUT:      return "senha errada ou seguranca incompativel";
    case WIFI_REASON_ASSOC_FAIL:             return "associacao recusada";
    case WIFI_REASON_ASSOC_TOOMANY:          return "limite de aparelhos do roteador";
    case WIFI_REASON_BEACON_TIMEOUT:         return "sinal perdido";
    default:                                 return "outro motivo";
  }
}

void Rede::iniciar() {
  randomSeed(esp_random());
  WiFi.onEvent(
      [](WiFiEvent_t, WiFiEventInfo_t info) {
        uint8_t r = info.wifi_sta_disconnected.reason;
        Serial.printf("[WIFI] Sem conexao: motivo %u, %s\n", r, motivoWifi(r));
      },
      ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  WiFi.mode(WIFI_STA);
  Serial.printf("[WIFI] Conectando a \"%s\"...\n", WIFI_SSID);
#if WIFI_DO_SIMULADOR && !defined(REDE_WOKWI)
  // Build da placa sem o Segredos.h: compila, mas so acha a rede do simulador. Avisa no Serial.
  Serial.println("[WIFI] Sem config/Segredos.h: usando a rede do simulador (Wokwi-GUEST), que nao"
                 " existe fora do Wokwi. Copie Segredos.exemplo.h para Segredos.h e grave de novo.");
#endif
  WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_CANAL);

  mqtt_.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt_.setCallback([this](char* topico, byte* payload, unsigned int len) {
    aoReceber(topico, payload, len);
  });
  mqtt_.setBufferSize(512);
  mqtt_.setKeepAlive(15);
  mqtt_.setSocketTimeout(3);   // espera do CONNACK: 3 s em vez de 15 (a tarefa segura a trava menos)

  trava_ = xSemaphoreCreateRecursiveMutex();
  // Nucleo 0, com a prioridade da tarefa ociosa (IDLE). O connect do PubSubClient espera o CONNACK
  // num laco ocupado; com prioridade maior que a do IDLE, o IDLE do nucleo 0 nao rodaria e o
  // watchdog (5 s, com panico) reiniciaria a placa. Na mesma prioridade, os dois dividem a CPU.
  // O loop do Arduino roda no nucleo 1 e nao espera pela conexao.
  xTaskCreatePinnedToCore(tarefaConexao, "mqtt-conexao", 6144, this, tskIDLE_PRIORITY, nullptr, 0);

  Serial.println("Topicos:");
  Serial.println("  Chamados : " + topicoChamados_);
  Serial.println("  Resposta : " + topicoResposta_ + "  (envie: a_caminho / concluido)");
}

bool Rede::wifiConectado() { return WiFi.status() == WL_CONNECTED; }

void Rede::atualizar() {
  gerenciarWifi();
  if (!trava_ || xSemaphoreTakeRecursive(trava_, 0) != pdTRUE) return;   // a tarefa esta conectando

  // Um envio falhou com o broker "conectado": derruba a conexao. A reconexao manda a fila de novo,
  // na ordem (cancelamento, estado, chamado), em vez de o envio ficar parado ate a proxima queda.
  if (conexao_ == CONECTADO && envioFalhou_.exchange(false)) {
    Serial.println("[MQTT] Envio falhou com a conexao de pe - reconectando.");
    mqtt_.disconnect();
    conexao_ = DESCONECTADO;
  }

  // A tarefa conectou: avisa a aplicacao ANTES de processar qualquer mensagem recebida, para a fila
  // sair primeiro (a trava e recursiva: os envios do aviso a pegam de novo).
  if (conexao_ == CONECTOU) {
    envioFalhou_ = false;             // falha de uma conexao anterior nao derruba esta
    conexao_ = CONECTADO;
    if (eventos_) eventos_->aoBrokerConectado();
  }
  if (conexao_ == CONECTADO) {
    mqtt_.loop();                     // respostas chegam aqui (aoReceber), no loop principal
    if (!mqtt_.connected()) {
      conexao_ = DESCONECTADO;
      Serial.printf("[MQTT] Conexao perdida (rc=%d).\n", mqtt_.state());
    }
  }
  xSemaphoreGiveRecursive(trava_);
}

void Rede::gerenciarWifi() {
  if (WiFi.status() != WL_CONNECTED) {
    ipLogado_ = false;
    if (millis() - ultimaTentativaWifi_ > 10000) {
      ultimaTentativaWifi_ = millis();
      Serial.println("[WIFI] Tentando reconectar...");
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_CANAL);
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
    bool precisa = rede->conexao_ == DESCONECTADO && WiFi.status() == WL_CONNECTED;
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
  if (conexao_ == DESCONECTADO) {
    String clientId = String("botoeira-" SALA_ID "-") + String(random(0xffff), HEX);
    Serial.printf("[MQTT] Conectando em %s como %s...\n", MQTT_BROKER, clientId.c_str());
    if (mqtt_.connect(clientId.c_str(), topicoStatus_.c_str(), 1, true, "offline")) {
      mqtt_.publish(topicoStatus_.c_str(), "online", true);
      if (mqtt_.subscribe(topicoResposta_.c_str(), 1)) {
        Serial.println("[MQTT] Conectado!");
        conexao_ = CONECTOU;          // o loop principal avisa a aplicacao
      } else {
        // Sem a assinatura a botoeira nao receberia as respostas: melhor tentar de novo
        Serial.println("[MQTT] Falhou ao assinar as respostas. Nova tentativa.");
        mqtt_.disconnect();
      }
    } else {
      Serial.printf("[MQTT] Falhou (rc=%d). Nova tentativa em %lus.\n", mqtt_.state(),
                    (unsigned long)(TEMPO_TENTATIVA_MQTT_MS / 1000));
    }
  }
  xSemaphoreGiveRecursive(trava_);
}

// Publica so com o broker conectado. Nesse estado a tarefa de conexao nao pega a trava, entao a
// espera curta nunca segura a tela. Se o publish falhar, nada mais sai ate o proximo atualizar()
// derrubar a conexao: assim um estado nao passa na frente do cancelamento que falhou, e a
// reconexao manda tudo de novo na ordem.
bool Rede::publicar(const char* topico, const char* msg, bool retido) {
  if (conexao_ != CONECTADO || envioFalhou_ || !trava_) return false;
  if (xSemaphoreTakeRecursive(trava_, pdMS_TO_TICKS(20)) != pdTRUE) return false;
  bool conectado = conexao_ == CONECTADO;
  bool ok = conectado && mqtt_.publish(topico, msg, retido);
  xSemaphoreGiveRecursive(trava_);
  if (conectado && !ok) envioFalhou_ = true;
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
