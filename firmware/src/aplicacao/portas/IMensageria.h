#pragma once
// Porta de SAIDA: como a aplicacao fala com o servidor/painel da seguranca (hoje: MQTT).
#include <stdint.h>

struct DadosChamado {
  const char* id;
  const char* codigo;       // ex.: "ar_ligar"
  const char* descricao;    // texto legivel para a seguranca
  const char* prioridade;   // "normal" | "alta"
  const char* hora;         // HH:MM:SS
  uint8_t     tentativa;    // 1 = primeiro envio
};

struct DadosCancelamento {
  const char* id;
  const char* descricao;
  const char* hora;
};

class IMensageria {
 public:
  virtual ~IMensageria() {}
  virtual bool conectado() = 0;
  virtual bool publicarChamado(const DadosChamado& d) = 0;       // true = entregue ao broker
  virtual bool publicarCancelamento(const DadosCancelamento& d) = 0;   // true = entregue ao broker
  virtual void publicarEstado(const char* estado) = 0;           // ignora se desconectado
};
