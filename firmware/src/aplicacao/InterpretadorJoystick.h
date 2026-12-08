#pragma once
// aplicacao/ - Traduz as leituras cruas do joystick (dois eixos analogicos + clique) em comandos de
// navegacao. C++ puro e testavel no PC: quem le os pinos e o adaptador adaptadores/entrada/Joystick.
//
//   - zona morta com histerese: so conta como direcao depois de JOY_LIMIAR_ATIVA do centro, e so
//     solta abaixo de JOY_LIMIAR_SOLTA (o ruido do ADC perto do limite nao gera toques repetidos);
//   - na diagonal vale o eixo mais inclinado;
//   - segurar CIMA/BAIXO repete (rola a lista), como os botoes faziam; os lados nao repetem;
//   - o clique tem debounce e vale ao SOLTAR. Segurar ate TEMPO_REINICIO_MS vira clique longo (o
//     gesto de reinicio de depuracao) e nao seleciona nada;
//   - enquanto o clique esta apertado, os eixos sao ignorados (apertar o botao costuma mexer a
//     alavanca sem querer).
#include <stdint.h>
#include "config/Config.h"

enum class Direcao : uint8_t { NENHUMA, CIMA, BAIXO, ESQUERDA, DIREITA };

struct ComandoJoystick {
  Direcao direcao     = Direcao::NENHUMA;   // um toque (ou uma repeticao) nesta chamada
  bool    clique      = false;              // soltou o botao depois de um clique curto
  bool    cliqueLongo = false;              // o botao esta apertado ha TEMPO_REINICIO_MS (uma vez)
};

class InterpretadorJoystick {
 public:
  // Centro de repouso medido ao ligar. Uma leitura longe do meio da escala (alavanca mexida ao
  // ligar) e recusada: fica o centro teorico. Devolve se aceitou.
  bool calibrar(uint16_t x, uint16_t y);

  // Chamar a cada volta do loop com as leituras cruas (0..JOY_ADC_MAX) e o botao (true = apertado).
  ComandoJoystick ler(uint16_t x, uint16_t y, bool apertado, uint32_t agoraMs);

  uint16_t centroX() const { return centroX_; }
  uint16_t centroY() const { return centroY_; }

 private:
  Direcao direcaoDe(int32_t dx, int32_t dy) const;
  bool    lerClique(bool apertado, uint32_t agoraMs, ComandoJoystick& cmd);

  uint16_t centroX_ = JOY_CENTRO;
  uint16_t centroY_ = JOY_CENTRO;

  Direcao  direcao_         = Direcao::NENHUMA;
  uint32_t direcaoDesde_    = 0;
  uint32_t ultimaRepeticao_ = 0;

  bool     brutoAnterior_ = false;   // ultima leitura do botao, sem debounce
  uint32_t brutoMudouEm_  = 0;
  bool     apertado_      = false;   // estado do botao depois do debounce
  uint32_t apertadoDesde_ = 0;
  bool     longoAvisado_  = false;
};
