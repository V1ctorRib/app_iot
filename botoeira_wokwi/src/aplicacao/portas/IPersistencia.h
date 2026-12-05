#pragma once
// Porta de SAIDA: memoria que sobrevive a um reinicio (no ESP32: NVS na flash, via Preferences).
// Guarda o chamado ativo, para a botoeira retomar o pedido depois de uma queda de energia, o
// cancelamento que ainda nao chegou ao servidor, e o contador de chamados, para o id nunca repetir
// o de um chamado antigo (Fase 2, decisoes D2 e D5).
#include <stdint.h>

// Sobe quando o formato abaixo mudar: uma gravacao de outra versao e descartada ao ligar.
constexpr uint8_t VERSAO_MEMORIA = 1;

struct ChamadoSalvo {
  uint8_t versao;       // VERSAO_MEMORIA
  char    codigo[24];   // Item::codigo do pedido (ex.: "limpeza")
  char    id[40];       // id enviado ao servidor: o reenvio depois do reinicio usa o mesmo
  uint8_t tentativas;   // quantas vezes ja foi enviado
  uint8_t estado;       // Estado (AGUARDANDO ou A_CAMINHO)
};

// Cancelamento feito sem rede (ou com a placa caindo no meio): sai assim que o broker conectar.
struct CancelamentoSalvo {
  uint8_t versao;       // VERSAO_MEMORIA
  char    codigo[24];   // pedido cancelado (para o texto do alerta)
  char    id[40];       // id do chamado que o servidor deve cancelar
};

class IPersistencia {
 public:
  virtual ~IPersistencia() {}
  virtual bool     lerChamado(ChamadoSalvo& c) = 0;     // false = nada salvo
  virtual void     salvarChamado(const ChamadoSalvo& c) = 0;
  virtual void     apagarChamado() = 0;
  virtual bool     lerCancelamento(CancelamentoSalvo& c) = 0;   // false = nada pendente
  virtual void     salvarCancelamento(const CancelamentoSalvo& c) = 0;
  virtual void     apagarCancelamento() = 0;
  virtual uint32_t lerContador() = 0;                   // 0 se nunca salvo
  virtual void     salvarContador(uint32_t n) = 0;
};
