// dominio/ - Dados do menu. Para adicionar/alterar opcoes de ajuda, edite SOMENTE aqui.
#include "dominio/Menu.h"
#include "config/Config.h"

static const Item ITENS_PRINCIPAL[] = {
  {"Ar-condicionado  >", SUBMENU, MENU_AR,    "", "", ""},
  {"Apoio seguranca",    PEDIDO,  0, "apoio",   "Apoio da seguranca", "normal"},
  {"Manutencao       >", SUBMENU, MENU_MANUT, "", "", ""},
  {"Limpeza",            PEDIDO,  0, "limpeza", "Limpeza da sala",    "normal"},
  {"Internet / TI",      PEDIDO,  0, "ti",      "Internet / TI",      "normal"},
  {"!! EMERGENCIA !! >", SUBMENU, MENU_EMERG, "", "", ""},
};
static const Item ITENS_AR[] = {
  {"Ligar",              PEDIDO,  0, "ar_ligar",      "Ar-cond.: ligar",      "normal"},
  {"Desligar",           PEDIDO,  0, "ar_desligar",   "Ar-cond.: desligar",   "normal"},
  {"Mais frio",          PEDIDO,  0, "ar_mais_frio",  "Ar-cond.: mais frio",  "normal"},
  {"Menos frio",         PEDIDO,  0, "ar_menos_frio", "Ar-cond.: menos frio", "normal"},
  {"< Voltar",           VOLTAR,  0, "", "", ""},
};
static const Item ITENS_MANUT[] = {
  {"Iluminacao",         PEDIDO,  0, "manut_luz",      "Manut.: iluminacao",   "normal"},
  {"Projetor / TV",      PEDIDO,  0, "manut_projetor", "Manut.: projetor/TV",  "normal"},
  {"Tomada / energia",   PEDIDO,  0, "manut_energia",  "Manut.: tomada",       "normal"},
  {"Porta / fechadura",  PEDIDO,  0, "manut_porta",    "Manut.: porta",        "normal"},
  {"Outro problema",     PEDIDO,  0, "manut_outro",    "Manut.: outro",        "normal"},
  {"< Voltar",           VOLTAR,  0, "", "", ""},
};
static const Item ITENS_EMERG[] = {
  {"SIM, enviar agora",  PEDIDO,  0, "emergencia", "EMERGENCIA", "alta"},
  {"NAO, voltar",        VOLTAR,  0, "", "", ""},
};

// A ordem segue o enum IdMenu.
const Menu MENUS[] = {
  {SALA_NOME " - Ajuda", ITENS_PRINCIPAL, sizeof(ITENS_PRINCIPAL) / sizeof(Item)},
  {"Ar-condicionado",    ITENS_AR,        sizeof(ITENS_AR)        / sizeof(Item)},
  {"Manutencao",         ITENS_MANUT,     sizeof(ITENS_MANUT)     / sizeof(Item)},
  {"Confirma EMERG.?",   ITENS_EMERG,     sizeof(ITENS_EMERG)     / sizeof(Item)},
};

const Item ITEM_VER_CHAMADO = {"* Ver meu chamado", VER_CHAMADO, 0, "", "", ""};

const Item* buscarPedido(const char* codigo) {
  if (!codigo || !codigo[0]) return nullptr;
  for (uint8_t m = 0; m < sizeof(MENUS) / sizeof(Menu); m++)
    for (uint8_t i = 0; i < MENUS[m].n; i++) {
      const Item& it = MENUS[m].itens[i];
      if (it.tipo == PEDIDO && strcmp(it.codigo, codigo) == 0) return &it;
    }
  return nullptr;
}
