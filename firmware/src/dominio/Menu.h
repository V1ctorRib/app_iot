#pragma once
// dominio/ - Catalogo de menus e tipos de pedido. C++ puro.
#include <stdint.h>
#include <string.h>

enum TipoItem : uint8_t { PEDIDO, SUBMENU, VOLTAR, VER_CHAMADO };

// Indices em MENUS[] (e valores de Item::destino dos submenus).
enum IdMenu : uint8_t { MENU_PRINCIPAL = 0, MENU_AR = 1, MENU_MANUT = 2, MENU_EMERG = 3 };

struct Item {
  const char* texto;        // texto na lista do menu (UTF-8, cabe em ~150 px)
  TipoItem    tipo;
  uint8_t     destino;      // indice do submenu
  const char* codigo;       // codigo enviado no MQTT
  const char* descricao;    // texto que aparece para a seguranca
  const char* prioridade;
  // Nome do pedido na tela do andamento (UTF-8, com acentos). So aparece na tela: o servidor
  // recebe a `descricao`, que faz parte do contrato MQTT e nao muda. Omitido no catalogo = nullptr,
  // e a tela usa a descricao (sem inicializador aqui: o Item precisa continuar agregado no C++11).
  const char* rotulo;
};

struct Menu {
  const char*  titulo;      // titulo da tela (UTF-8)
  const Item*  itens;
  uint8_t      n;
};

extern const Menu MENUS[];
extern const Item ITEM_VER_CHAMADO;

// Pedido pelo codigo (ex.: "limpeza"), para retomar o chamado salvo na flash. nullptr se nao existe.
const Item* buscarPedido(const char* codigo);

inline bool ehPrioridadeAlta(const Item& it) { return strcmp(it.prioridade, "alta") == 0; }
inline const char* rotuloDe(const Item& it) { return it.rotulo ? it.rotulo : it.descricao; }
inline bool ehSubmenuEmergencia(const Item& it) { return it.tipo == SUBMENU && it.destino == MENU_EMERG; }
