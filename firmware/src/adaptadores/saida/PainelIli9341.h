#pragma once
// adaptadores/saida - TFT ILI9341 (SPI) em pe, 240x320. So envia os pixels que a LVGL desenhou.
#include <Adafruit_ILI9341.h>
#include "adaptadores/saida/Painel.h"

class PainelIli9341 : public Painel {
 public:
  PainelIli9341();
  void iniciar() override;
  void enviar(int16_t x, int16_t y, int16_t largura, int16_t altura, const uint16_t* pixels) override;

 private:
  Adafruit_ILI9341 tft_;
};
