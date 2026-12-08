#pragma once
// Tipo de um aviso temporario na tela: decide a cor e o icone (o texto vem junto).
#include <stdint.h>

enum class TipoAviso : uint8_t {
  INFO,      // informacao neutra (pedido ja enviado, chamado cancelado)
  SUCESSO,   // pedido enviado
  ATENCAO,   // espere e tente de novo
  URGENTE,   // emergencia enviada
};
