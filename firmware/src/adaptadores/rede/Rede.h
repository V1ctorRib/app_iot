#pragma once
// adaptadores/rede - Wi-Fi + MQTT. Implementa IMensageria (saida) e IConectividade (consulta),
// e entrega eventos para a aplicacao via IEventosRede.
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
#include "aplicacao/portas/IConectividade.h"
#include "aplicacao/portas/IEventosRede.h"
#include "aplicacao/portas/IMensageria.h"

class Rede : public IMensageria, public IConectividade {
 public:
  Rede();

  void definirEventos(IEventosRede* eventos) { eventos_ = eventos; }
  void iniciar();      // liga Wi-Fi e configura o MQTT
  void atualizar();    // chamar no loop: (re)conecta e processa mensagens

  // --- IConectividade ---
  bool wifiConectado() override;
  bool brokerConectado() override { return mqtt_.connected(); }

  // --- IMensageria ---
  bool conectado() override { return mqtt_.connected(); }
  bool publicarChamado(const DadosChamado& d) override;
  void publicarCancelamento(const DadosCancelamento& d) override;
  void publicarEstado(const char* estado) override;

 private:
  void gerenciarConexao();
  void aoReceber(char* topico, byte* payload, unsigned int len);

  WiFiClient   wifi_;
  PubSubClient mqtt_;
  String topicoChamados_;
  String topicoAlertas_;
  String topicoStatus_;
  String topicoEstado_;
  String topicoResposta_;
  IEventosRede* eventos_ = nullptr;

  uint32_t ultimaTentativaWifi_ = 0;
  uint32_t ultimaTentativaMqtt_ = 0;
  bool     ipLogado_ = false;
};
