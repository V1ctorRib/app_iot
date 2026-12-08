#pragma once
// adaptadores/entrada - Botao fisico com interrupcao + debounce + repeticao ao segurar.
#include <Arduino.h>

class Botao {
 public:
  Botao(uint8_t pino, bool repete) : pino_(pino), repete_(repete) {}

  void iniciar();
  bool foiPressionado();      // true uma vez por clique (e repetido enquanto segura, se `repete`)

  volatile bool toque = false;   // setado pela interrupcao (nao use fora do adaptador)

 private:
  uint8_t  pino_;
  bool     repete_;
  bool     armado_        = true;
  uint32_t soltoDesde_    = 0;
  uint32_t apertadoDesde_ = 0;
  uint32_t ultimoRepeat_  = 0;
};
