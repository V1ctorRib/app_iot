#pragma once
// Porta de SAIDA: memoria que sobrevive a um reinicio (no ESP32: NVS na flash, via Preferences).
// Guarda o chamado ativo, para a botoeira retomar o pedido depois de uma queda de energia, e o
// contador de chamados, para o id nunca repetir o de um chamado antigo (Fase 2, decisao D2).
#include <stdint.h>

struct ChamadoSalvo {
  char    codigo[24];   // Item::codigo do pedido (ex.: "limpeza")
  char    id[40];       // id enviado ao servidor: o reenvio depois do reinicio usa o mesmo
  uint8_t tentativas;   // quantas vezes ja foi enviado
  uint8_t estado;       // Estado (AGUARDANDO ou A_CAMINHO)
};

class IPersistencia {
 public:
  virtual ~IPersistencia() {}
  virtual bool     lerChamado(ChamadoSalvo& c) = 0;     // false = nada salvo
  virtual void     salvarChamado(const ChamadoSalvo& c) = 0;
  virtual void     apagarChamado() = 0;
  virtual uint32_t lerContador() = 0;                   // 0 se nunca salvo
  virtual void     salvarContador(uint32_t n) = 0;
};
