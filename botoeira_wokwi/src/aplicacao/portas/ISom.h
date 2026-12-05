#pragma once
// Porta de SAIDA: feedback sonoro.

class ISom {
 public:
  virtual ~ISom() {}
  virtual void bipe(int freqHz, int duracaoMs) = 0;
};
