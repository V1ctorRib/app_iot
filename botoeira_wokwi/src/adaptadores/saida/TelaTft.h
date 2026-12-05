#pragma once
// adaptadores/saida - Implementa ITela no TFT ILI9341 (SPI), tela em pe 240x320.
// Contem SO desenho: nao decide navegacao nem regras (isso e do MenuController/ChamadoService).
#include <Arduino.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include "aplicacao/portas/IConectividade.h"
#include "aplicacao/portas/ITela.h"

class TelaTft : public ITela {
 public:
  explicit TelaTft(IConectividade& rede);

  void iniciar() override;
  void desenharMenu(const ContextoTela& c) override;
  void desenharListaMenu(const ContextoTela& c) override;
  void desenharLinhaMenu(const ContextoTela& c, uint8_t linha) override;
  void desenharStatus(const ContextoTela& c) override;
  void desenharBotoesStatus(const ContextoTela& c) override;
  void desenharConfirmacao(const ContextoTela& c, const Item& novo, uint8_t cursor, bool soBotoes) override;
  void mensagem(const char* linha1, const char* linha2) override;
  void atualizarIconeRede() override;

 private:
  void texto(int16_t x, int16_t y, const String& t, const GFXfont* f, uint16_t cor);
  int16_t larguraTexto(const String& t, const GFXfont* f);
  void textoCentro(int16_t y, const String& t, const GFXfont* f, uint16_t cor);
  void textoPequeno(int16_t x, int16_t y, const String& t, uint16_t cor);
  void iconeRede(int16_t x, int16_t y);
  void cabecalho(const String& titulo, uint16_t cor);
  void botaoTela(int16_t x, int16_t y, int16_t w, int16_t h, const String& t, bool sel, uint16_t cor);

  Adafruit_ILI9341 tft_;
  IConectividade&  rede_;
  uint16_t         corCabecalho_ = 0;
};
