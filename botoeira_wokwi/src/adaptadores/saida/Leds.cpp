#include "adaptadores/saida/Leds.h"
#include <Arduino.h>
#include "config/Config.h"

void Leds::iniciar() {
  pinMode(PIN_LED_REDE, OUTPUT);
  pinMode(PIN_LED_AGUARDO, OUTPUT);
  pinMode(PIN_LED_ATENDIDO, OUTPUT);
}

void Leds::atualizar(Estado estado, bool urgente, bool wifi, bool broker) {
  uint32_t t = millis();
  bool piscaLento  = (t / 500) % 2;
  bool piscaRapido = (t / 150) % 2;

  if (broker)    digitalWrite(PIN_LED_REDE, HIGH);
  else if (wifi) digitalWrite(PIN_LED_REDE, piscaRapido);
  else           digitalWrite(PIN_LED_REDE, LOW);

  digitalWrite(PIN_LED_AGUARDO,  estado == AGUARDANDO ? (urgente ? piscaRapido : piscaLento) : LOW);
  digitalWrite(PIN_LED_ATENDIDO, estado == A_CAMINHO ? piscaLento : (estado == ATENDIDO ? HIGH : LOW));
}
