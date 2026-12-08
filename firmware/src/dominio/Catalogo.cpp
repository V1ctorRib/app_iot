// dominio/ - Dados do menu. Para adicionar/alterar opcoes de ajuda, edite SOMENTE aqui.
// `texto` e `rotulo` so aparecem na tela (UTF-8, com acentos). `codigo`, `descricao` e
// `prioridade` vao no JSON do chamado: fazem parte do contrato MQTT e nao mudam sem o acordo do
// autor do firmware e do painel da seguranca.
#include "dominio/Menu.h"
#include "config/Config.h"

static const Item ITENS_PRINCIPAL[] = {
  {"Ar-condicionado",    SUBMENU, MENU_AR,    "", "", ""},
  {"Apoio da segurança", PEDIDO,  0, "apoio",   "Apoio da seguranca", "normal", "Apoio da segurança"},
  {"Manutenção",         SUBMENU, MENU_MANUT, "", "", ""},
  {"Limpeza",            PEDIDO,  0, "limpeza", "Limpeza da sala",    "normal", "Limpeza da sala"},
  {"Internet / TI",      PEDIDO,  0, "ti",      "Internet / TI",      "normal", "Internet / TI"},
  {"Emergência",         SUBMENU, MENU_EMERG, "", "", ""},
};
static const Item ITENS_AR[] = {
  {"Ligar",              PEDIDO,  0, "ar_ligar",      "Ar-cond.: ligar",      "normal", "Ligar o ar"},
  {"Desligar",           PEDIDO,  0, "ar_desligar",   "Ar-cond.: desligar",   "normal", "Desligar o ar"},
  {"Mais frio",          PEDIDO,  0, "ar_mais_frio",  "Ar-cond.: mais frio",  "normal", "Ar mais frio"},
  {"Menos frio",         PEDIDO,  0, "ar_menos_frio", "Ar-cond.: menos frio", "normal", "Ar menos frio"},
  {"Voltar",             VOLTAR,  0, "", "", ""},
};
static const Item ITENS_MANUT[] = {
  {"Iluminação",         PEDIDO,  0, "manut_luz",      "Manut.: iluminacao",   "normal", "Luz da sala"},
  {"Projetor / TV",      PEDIDO,  0, "manut_projetor", "Manut.: projetor/TV",  "normal", "Projetor / TV"},
  {"Tomada / energia",   PEDIDO,  0, "manut_energia",  "Manut.: tomada",       "normal", "Tomada / energia"},
  {"Porta / fechadura",  PEDIDO,  0, "manut_porta",    "Manut.: porta",        "normal", "Porta / fechadura"},
  {"Outro problema",     PEDIDO,  0, "manut_outro",    "Manut.: outro",        "normal", "Outro conserto"},
  {"Voltar",             VOLTAR,  0, "", "", ""},
};
static const Item ITENS_EMERG[] = {
  {"Sim, enviar agora",  PEDIDO,  0, "emergencia", "EMERGENCIA", "alta", "Emergência"},
  {"Não, voltar",        VOLTAR,  0, "", "", ""},
};

// A ordem segue o enum IdMenu.
const Menu MENUS[] = {
  {"Como podemos ajudar?",  ITENS_PRINCIPAL, sizeof(ITENS_PRINCIPAL) / sizeof(Item)},
  {"Ar-condicionado",       ITENS_AR,        sizeof(ITENS_AR)        / sizeof(Item)},
  {"Manutenção",            ITENS_MANUT,     sizeof(ITENS_MANUT)     / sizeof(Item)},
  {"Enviar emergência?",    ITENS_EMERG,     sizeof(ITENS_EMERG)     / sizeof(Item)},
};

const Item ITEM_VER_CHAMADO = {"Ver meu chamado", VER_CHAMADO, 0, "", "", ""};

const Item* buscarPedido(const char* codigo) {
  if (!codigo || !codigo[0]) return nullptr;
  for (uint8_t m = 0; m < sizeof(MENUS) / sizeof(Menu); m++)
    for (uint8_t i = 0; i < MENUS[m].n; i++) {
      const Item& it = MENUS[m].itens[i];
      if (it.tipo == PEDIDO && strcmp(it.codigo, codigo) == 0) return &it;
    }
  return nullptr;
}
