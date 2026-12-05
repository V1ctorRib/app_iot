#pragma once
// dominio/ - Ciclo de vida de um chamado. C++ puro (sem Arduino, sem hardware).
#include <stdint.h>

enum Estado : uint8_t { OCIOSO, AGUARDANDO, A_CAMINHO, ATENDIDO };

inline const char* nomeEstado(Estado e) {
  static const char* const NOMES[] = {"ocioso", "aguardando", "a_caminho", "atendido"};
  return NOMES[e];
}

// Chamado em andamento = ja enviado e ainda nao atendido.
inline bool chamadoAtivo(Estado e) { return e == AGUARDANDO || e == A_CAMINHO; }
