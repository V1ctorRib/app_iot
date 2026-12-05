#pragma once
// adaptadores/saida - Implementa ISom com o buzzer passivo do ESP32.
#include <Arduino.h>
#include "aplicacao/portas/ISom.h"
#include "config/Config.h"

class Buzzer : public ISom {
 public:
  void iniciar() { pinMode(PIN_BUZZER, OUTPUT); }
  void bipe(int freqHz, int duracaoMs) override { tone(PIN_BUZZER, freqHz, duracaoMs); }
};
