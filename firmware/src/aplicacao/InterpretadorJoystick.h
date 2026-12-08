#pragma once
// aplicacao/ - Traduz as leituras cruas do joystick (dois eixos analogicos + clique) em comandos de
// navegacao. C++ puro e testavel no PC: quem le os pinos e o adaptador adaptadores/entrada/Joystick.
//
//   - zona morta com histerese: so conta como direcao depois de JOY_LIMIAR_ATIVA do centro, e so
//     solta abaixo de JOY_LIMIAR_SOLTA (o ruido do ADC perto do limite nao gera toques repetidos);
//   - na diagonal vale o eixo mais inclinado;
//   - segurar CIMA/BAIXO repete (rola a lista), como os botoes faziam; os lados nao repetem. A
//     repeticao vem marcada, para quem recebe poder ignora-la onde ela atrapalha;
//   - o clique vale AO APERTAR, como o OK dos botoes. O adaptador avisa tambem o aperto que a
//     interrupcao viu entre duas leituras: um clique com o loop travado (reconexao) nao se perde.
//     Depois de um clique, o botao precisa ficar DEBOUNCE_MS solto antes de valer de novo;
//   - com o botao apertado a alavanca nao navega, e depois do clique ela precisa voltar ao centro
//     antes de navegar de novo (apertar ou soltar costuma mexer a alavanca sem querer);
//   - reinicio de depuracao: clique apertado + alavanca toda para baixo por TEMPO_REINICIO_MS.
//     O interpretador so avisa o gesto; quem reinicia e o main.cpp, e so no build do Wokwi.
#include <stdint.h>
#include "config/Config.h"

enum class Direcao : uint8_t { NENHUMA, CIMA, BAIXO, ESQUERDA, DIREITA };

struct ComandoJoystick {
  Direcao direcao   = Direcao::NENHUMA;   // um toque (ou uma repeticao) nesta chamada
  bool    repeticao = false;              // a direcao veio de segurar, nao de um toque novo
  bool    clique    = false;              // apertou o botao (nunca vem junto com uma direcao)
  bool    reinicio  = false;              // gesto de reinicio de depuracao completo (uma vez)
};

class InterpretadorJoystick {
 public:
  // Sentido dos eixos do modulo: se CIMA e o valor alto do eixo Y e se DIREITA e o valor alto do X.
  explicit InterpretadorJoystick(bool cimaEAlto = JOY_CIMA_E_ALTO,
                                 bool direitaEAlto = JOY_DIREITA_E_ALTO)
      : cimaEAlto_(cimaEAlto), direitaEAlto_(direitaEAlto) {}

  // Centro de repouso medido ao ligar. Uma leitura longe do meio da escala (alavanca mexida ao
  // ligar) e recusada: fica o centro teorico. Devolve se aceitou.
  bool calibrar(uint16_t x, uint16_t y);

  // Chamar a cada volta do loop. x e y: leituras cruas (0..JOY_ADC_MAX). apertado: o botao agora.
  // apertouNoIntervalo: a interrupcao viu o botao descer desde a ultima leitura.
  ComandoJoystick ler(uint16_t x, uint16_t y, bool apertado, bool apertouNoIntervalo,
                      uint32_t agoraMs);

  uint16_t centroX() const { return centroX_; }
  uint16_t centroY() const { return centroY_; }

 private:
  Direcao direcaoDe(int32_t dx, int32_t dy) const;
  void    lerGestoReinicio(bool apertado, bool apertou, int32_t dy, uint32_t agora,
                           ComandoJoystick& cmd);

  bool     cimaEAlto_;
  bool     direitaEAlto_;
  uint16_t centroX_ = JOY_CENTRO;
  uint16_t centroY_ = JOY_CENTRO;

  Direcao  direcao_         = Direcao::NENHUMA;
  uint32_t direcaoDesde_    = 0;
  uint32_t ultimaRepeticao_ = 0;
  bool     esperaCentro_    = false;   // depois do clique, a alavanca so navega ao voltar ao centro

  bool     armado_       = false;      // so arma depois de ver o botao solto (preso ao ligar nao clica)
  bool     contandoSolto_ = false;
  uint32_t soltoDesde_   = 0;

  bool     gestoArmado_  = false;      // o botao desceu num clique valido e continua apertado
  bool     gestoContando_ = false;
  bool     gestoAvisado_ = false;
  uint32_t gestoDesde_   = 0;
};
