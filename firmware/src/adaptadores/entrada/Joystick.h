#pragma once
// adaptadores/entrada - Joystick analogico: le os dois eixos (ADC1) e o clique (INPUT_PULLUP, com
// interrupcao para nao perder um clique enquanto o loop esta travado, ex.: reconexao do MQTT).
// A interpretacao (zona morta, direcao, repeticao, debounce) fica no InterpretadorJoystick, que e
// C++ puro e tem teste nativo.
#include <Arduino.h>
#include "aplicacao/InterpretadorJoystick.h"

class Joystick {
 public:
  void iniciar();                 // configura os pinos e mede o centro em repouso
  ComandoJoystick ler();          // chamar a cada volta do loop

  volatile bool apertou = false;  // setado pela interrupcao (nao use fora do adaptador)

 private:
  InterpretadorJoystick interpretador_;
};
