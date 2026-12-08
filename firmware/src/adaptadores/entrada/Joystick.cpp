#include "adaptadores/entrada/Joystick.h"
#include "config/Config.h"
#include "config/Log.h"

static portMUX_TYPE travaClique = portMUX_INITIALIZER_UNLOCKED;

static void IRAM_ATTR isrClique(void* arg) {
  portENTER_CRITICAL_ISR(&travaClique);
  ((Joystick*)arg)->apertou = true;
  portEXIT_CRITICAL_ISR(&travaClique);
}

void Joystick::iniciar() {
  pinMode(PIN_JOY_CLIQUE, INPUT_PULLUP);
  attachInterruptArg(digitalPinToInterrupt(PIN_JOY_CLIQUE), isrClique, this, FALLING);
  analogReadResolution(12);                       // 0..4095
  analogSetPinAttenuation(PIN_JOY_X, ADC_11db);   // escala ate ~3,3 V
  analogSetPinAttenuation(PIN_JOY_Y, ADC_11db);

  // Centro em repouso: media de algumas leituras (cada modulo para um pouco fora do meio)
  uint32_t somaX = 0, somaY = 0;
  const uint8_t amostras = 16;
  for (uint8_t i = 0; i < amostras; i++) {
    somaX += analogRead(PIN_JOY_X);
    somaY += analogRead(PIN_JOY_Y);
    delay(2);
  }
  uint16_t x = somaX / amostras, y = somaY / amostras;
  if (interpretador_.calibrar(x, y)) {
    LOG("[JOYSTICK] Centro x=%u y=%u", x, y);
  } else {
    LOG("[JOYSTICK] Alavanca fora do centro ao ligar (x=%u y=%u): usando o centro padrao", x, y);
  }
}

ComandoJoystick Joystick::ler() {
  portENTER_CRITICAL(&travaClique);
  bool houveAperto = apertou;
  apertou = false;
  portEXIT_CRITICAL(&travaClique);
  return interpretador_.ler(analogRead(PIN_JOY_X), analogRead(PIN_JOY_Y),
                            digitalRead(PIN_JOY_CLIQUE) == LOW, houveAperto, millis());
}
