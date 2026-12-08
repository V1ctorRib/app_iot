#include "adaptadores/entrada/Botao.h"
#include "config/Config.h"

static void IRAM_ATTR isrBotao(void* arg) { ((Botao*)arg)->toque = true; }

void Botao::iniciar() {
  pinMode(pino_, INPUT_PULLUP);
  attachInterruptArg(digitalPinToInterrupt(pino_), isrBotao, this, FALLING);
}

bool Botao::foiPressionado() {
  uint32_t agora = millis();
  bool solto = digitalRead(pino_) == HIGH;     // INPUT_PULLUP
  bool houveToque = toque || !solto;
  toque = false;

  if (solto) {
    if (soltoDesde_ == 0) soltoDesde_ = agora;
    if (agora - soltoDesde_ >= DEBOUNCE_MS) armado_ = true;
    return false;
  }
  soltoDesde_ = 0;

  if (houveToque && armado_) {                       // novo toque
    armado_ = false;
    apertadoDesde_ = ultimoRepeat_ = agora;
    return true;
  }
  if (repete_ && !armado_ && agora - apertadoDesde_ > REPETE_INICIO_MS &&
      agora - ultimoRepeat_ > REPETE_INTERVALO_MS) {   // segurando
    ultimoRepeat_ = agora;
    return true;
  }
  return false;
}
