#include "adaptadores/saida/PainelIli9341.h"
#include "config/Config.h"

static const uint32_t SPI_HZ = 40000000;   // 40 MHz: um quadro inteiro em ~40 ms

PainelIli9341::PainelIli9341() : tft_(PIN_TFT_CS, PIN_TFT_DC, PIN_TFT_RST) {}

void PainelIli9341::iniciar() {
  tft_.begin(SPI_HZ);
  tft_.setRotation(0);                   // retrato (em pe) 240x320
  tft_.fillScreen(0x0000);
}

void PainelIli9341::enviar(int16_t x, int16_t y, int16_t largura, int16_t altura, const uint16_t* pixels) {
  tft_.startWrite();
  tft_.setAddrWindow(x, y, largura, altura);
  // A LVGL guarda RGB565 na ordem da CPU; writePixels troca os bytes para o display.
  tft_.writePixels(const_cast<uint16_t*>(pixels), (uint32_t)largura * altura, true, false);
  tft_.endWrite();
}
