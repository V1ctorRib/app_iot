#pragma once
// Porta de SAIDA: como a aplicacao manda desenhar. O adaptador (TFT) so desenha o que recebe.
#include <stdint.h>
#include "dominio/Estado.h"
#include "dominio/Menu.h"
#include "dominio/Navegacao.h"

// Retrato do estado necessario para desenhar qualquer tela.
struct ContextoTela {
  const Navegacao& nav;
  Estado           estado;
  const Item*      pedido;          // chamado atual (nullptr se nao ha)
  bool             envioPendente;   // sem rede: chamado na fila
  uint8_t          tentativas;
  uint8_t          cursorStatus;    // 0 = Cancelar, 1 = Menu
  bool             ativo;           // chamado em andamento
};

class ITela {
 public:
  virtual ~ITela() {}
  virtual void iniciar() = 0;       // liga o display e mostra a abertura
  virtual void desenharMenu(const ContextoTela& c) = 0;
  virtual void desenharListaMenu(const ContextoTela& c) = 0;
  virtual void desenharLinhaMenu(const ContextoTela& c, uint8_t linha) = 0;
  virtual void desenharStatus(const ContextoTela& c) = 0;
  virtual void desenharBotoesStatus(const ContextoTela& c) = 0;
  virtual void mensagem(const char* linha1, const char* linha2) = 0;
  virtual void atualizarIconeRede() = 0;
};
