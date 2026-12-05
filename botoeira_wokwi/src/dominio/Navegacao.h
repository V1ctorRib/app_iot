#pragma once
// dominio/ - Estado de navegacao pelos menus (cursor, rolagem, submenus). C++ puro e testavel.
#include <stdint.h>
#include "dominio/Menu.h"

struct Navegacao {
  uint8_t menuAtual = MENU_PRINCIPAL;
  uint8_t cursor    = 0;
  uint8_t topo      = 0;     // primeira linha visivel
  uint8_t cursorPai = 0;     // posicao a restaurar ao voltar de um submenu

  // `ativo` = existe chamado em andamento (aparece "* Ver meu chamado" no menu principal)
  uint8_t qtdItens(bool ativo) const;
  const Item& itemEm(uint8_t i, bool ativo) const;
  const Item& itemSelecionado(bool ativo) const { return itemEm(cursor, ativo); }

  void mover(int8_t dir, bool ativo);   // circular
  void entrar(uint8_t submenu);
  void voltar();
  void reiniciar();
  void ajustarTopo();
};
