#include "dominio/Navegacao.h"
#include "config/Config.h"

uint8_t Navegacao::qtdItens(bool ativo) const {
  uint8_t n = MENUS[menuAtual].n;
  if (menuAtual == MENU_PRINCIPAL && ativo) n++;
  return n;
}

const Item& Navegacao::itemEm(uint8_t i, bool ativo) const {
  if (menuAtual == MENU_PRINCIPAL && ativo) {
    if (i == 0) return ITEM_VER_CHAMADO;
    i--;
  }
  return MENUS[menuAtual].itens[i];
}

void Navegacao::mover(int8_t dir, bool ativo) {
  uint8_t n = qtdItens(ativo);
  cursor = (cursor + n + dir) % n;
  ajustarTopo();
}

void Navegacao::entrar(uint8_t submenu) {
  cursorPai = cursor;
  menuAtual = submenu;
  cursor = 0;
  topo = 0;
}

void Navegacao::voltar() {
  menuAtual = MENU_PRINCIPAL;
  cursor = cursorPai;
  topo = 0;
  ajustarTopo();
}

void Navegacao::reiniciar() {
  menuAtual = MENU_PRINCIPAL;
  cursor = 0;
  topo = 0;
}

void Navegacao::ajustarTopo() {
  if (cursor < topo) topo = cursor;
  if (cursor >= topo + LINHAS_MENU) topo = cursor - (LINHAS_MENU - 1);
}
