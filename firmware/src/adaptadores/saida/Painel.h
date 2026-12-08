#pragma once
// adaptadores/saida - O display fisico, visto pela TelaLvgl: so recebe retangulos de pixels.
// Na placa e o ILI9341 (PainelIli9341); na previa do PC (tools/previa_tela) e um arquivo de imagem.
#include <stdint.h>

class Painel {
 public:
  virtual ~Painel() {}
  virtual void iniciar() = 0;
  // Pixels RGB565, linha a linha, do retangulo (x, y, largura, altura).
  virtual void enviar(int16_t x, int16_t y, int16_t largura, int16_t altura, const uint16_t* pixels) = 0;
};
