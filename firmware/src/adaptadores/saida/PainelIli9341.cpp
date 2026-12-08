#include "adaptadores/saida/PainelIli9341.h"
#include "config/Config.h"

PainelIli9341::PainelIli9341() : tft_(PIN_TFT_CS, PIN_TFT_DC, PIN_TFT_RST) {}

void PainelIli9341::iniciar() {
  pinMode(PIN_TOUCH_CS, OUTPUT);          // touch do modulo calado: o SPI fica so para a tela
  digitalWrite(PIN_TOUCH_CS, HIGH);
  tft_.begin(TFT_SPI_HZ);
  tft_.setRotation(ROTACAO_TELA);        // em pe 240x320; na caixa, de cabeca para baixo
  tft_.fillScreen(0x0000);
}

void PainelIli9341::enviar(int16_t x, int16_t y, int16_t largura, int16_t altura, const uint16_t* pixels) {
  tft_.startWrite();
  tft_.setAddrWindow(x, y, largura, altura);
  // A LVGL guarda RGB565 na ordem da CPU; writePixels troca os bytes para o display.
  tft_.writePixels(const_cast<uint16_t*>(pixels), (uint32_t)largura * altura, true, false);
  tft_.endWrite();
}
