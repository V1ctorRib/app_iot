#pragma once
// adaptadores/armazenamento - Implementa IPersistencia na NVS do ESP32 (flash), com Preferences.
// A NVS sobrevive a reinicio e a queda de energia, e distribui as gravacoes pela flash.
#include <Preferences.h>
#include "aplicacao/portas/IPersistencia.h"

class PersistenciaNvs : public IPersistencia {
 public:
  void iniciar();   // abre o namespace "botoeira"; chamar no setup(), antes de restaurar o chamado

  bool     lerChamado(ChamadoSalvo& c) override;
  void     salvarChamado(const ChamadoSalvo& c) override;
  void     apagarChamado() override;
  bool     lerCancelamento(CancelamentoSalvo& c) override;
  void     salvarCancelamento(const CancelamentoSalvo& c) override;
  void     apagarCancelamento() override;
  uint32_t lerContador() override;
  void     salvarContador(uint32_t n) override;

 private:
  bool lerBloco(const char* chave, void* destino, size_t tamanho);
  void apagar(const char* chave);

  Preferences prefs_;
  bool        aberto_ = false;
};
