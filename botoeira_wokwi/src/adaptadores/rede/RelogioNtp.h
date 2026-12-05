#pragma once
// adaptadores/rede - Implementa IRelogio: millis() + hora de Brasilia via NTP (apos o Wi-Fi subir).
#include <Arduino.h>
#include "aplicacao/portas/IRelogio.h"

class RelogioNtp : public IRelogio {
 public:
  void atualizar();                         // chamar no loop: configura o NTP uma vez
  uint32_t agoraMs() override { return millis(); }
  void hora(char* buf, size_t n) override;

 private:
  bool ntpConfigurado_ = false;
};
