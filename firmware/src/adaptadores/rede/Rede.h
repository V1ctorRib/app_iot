#pragma once
// adaptadores/rede - Wi-Fi + MQTT. Implementa IMensageria (saida) e IConectividade (consulta),
// e entrega eventos para a aplicacao via IEventosRede.
//
// A conexao com o broker (DNS, TCP e o CONNECT do MQTT) bloqueia por segundos quando o broker esta
// fora. Por isso ela roda numa tarefa separada do FreeRTOS: o loop principal continua desenhando a
// tela e lendo o joystick. Uma trava (mutex recursivo) protege o cliente MQTT; o loop principal so
// processa mensagens quando a tarefa nao esta conectando, e todos os eventos para a aplicacao
// (aoBrokerConectado, aoRespostaSeguranca) saem no loop principal, nunca na tarefa.
//
// Topicos (raiz em config/Config.h):
//   <raiz>/chamados          -> JSON de cada chamado/cancelamento (todas as salas)
//   <raiz>/alertas           -> texto curto pronto para notificacao
//   <raiz>/<sala>/status     -> "online"/"offline" (retido, com Last Will)
//   <raiz>/<sala>/estado     -> estado atual da botoeira (retido)
//   <raiz>/<sala>/resposta   <- seguranca envia: a_caminho | concluido
#include <Arduino.h>
#include <PubSubClient.h>
#include <WiFiClient.h>
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>
#include <freertos/task.h>
#include "aplicacao/portas/IConectividade.h"
#include "aplicacao/portas/IEventosRede.h"
#include "aplicacao/portas/IMensageria.h"

class Rede : public IMensageria, public IConectividade {
 public:
  Rede();

  void definirEventos(IEventosRede* eventos) { eventos_ = eventos; }
  void iniciar();      // liga Wi-Fi e configura o MQTT
  void atualizar();    // chamar no loop: Wi-Fi, mensagens recebidas e aviso de conexao

  // --- IConectividade ---
  bool wifiConectado() override;
  bool brokerConectado() override { return conectado_; }

  // --- IMensageria ---
  bool conectado() override { return conectado_; }
  bool publicarChamado(const DadosChamado& d) override;
  bool publicarCancelamento(const DadosCancelamento& d) override;
  void publicarEstado(const char* estado) override;

 private:
  void gerenciarWifi();
  static void tarefaConexao(void* arg);
  void tentarConectarMqtt();          // so na tarefa de conexao
  bool publicar(const char* topico, const char* msg, bool retido);
  void aoReceber(char* topico, byte* payload, unsigned int len);

  WiFiClient   wifi_;
  PubSubClient mqtt_;
  String topicoChamados_;
  String topicoAlertas_;
  String topicoStatus_;
  String topicoEstado_;
  String topicoResposta_;
  IEventosRede* eventos_ = nullptr;

  SemaphoreHandle_t trava_ = nullptr;     // protege mqtt_ entre o loop e a tarefa de conexao
  // conectado_ so muda no loop principal: vira true junto com o aoBrokerConectado, para a fila sair
  // na ordem (cancelamento, estado, chamado) antes de qualquer outro envio.
  volatile bool conectado_       = false;
  volatile bool acabouDeConectar_ = false; // a tarefa conectou; o loop ainda nao avisou a aplicacao

  uint32_t ultimaTentativaWifi_ = 0;
  bool     ipLogado_ = false;
};
