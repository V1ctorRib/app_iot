#pragma once
// Porta de SAIDA: tempo monotonico e hora legivel (permite testar sem esperar de verdade).
#include <stddef.h>
#include <stdint.h>

class IRelogio {
 public:
  virtual ~IRelogio() {}
  virtual uint32_t agoraMs() = 0;
  virtual void hora(char* buf, size_t n) = 0;   // "HH:MM:SS" ou "--:--:--" sem sincronismo
};
