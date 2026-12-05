#pragma once
// Porta de ENTRADA: eventos que a camada de rede entrega para a aplicacao.

class IEventosRede {
 public:
  virtual ~IEventosRede() {}
  // Chamado logo apos conectar (e assinar) no broker.
  virtual void aoBrokerConectado() = 0;
  // `msg` ja chega sem espacos nas pontas e em minusculas ("a_caminho", "concluido"...).
  virtual void aoRespostaSeguranca(const char* msg) = 0;
};
