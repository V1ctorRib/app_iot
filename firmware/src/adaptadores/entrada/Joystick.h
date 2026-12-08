#pragma once
// adaptadores/entrada - Joystick analogico: le os dois eixos (ADC1) e o clique (INPUT_PULLUP).
// A interpretacao (zona morta, direcao, repeticao, debounce) fica no InterpretadorJoystick, que e
// C++ puro e tem teste nativo.
#include <Arduino.h>
#include "aplicacao/InterpretadorJoystick.h"

class Joystick {
 public:
  void iniciar();                 // configura os pinos e mede o centro em repouso
  ComandoJoystick ler();          // chamar a cada volta do loop

 private:
  InterpretadorJoystick interpretador_;
};
