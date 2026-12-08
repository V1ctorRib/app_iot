#include "aplicacao/InterpretadorJoystick.h"

static bool longeDoMeio(uint16_t v) {
  int32_t d = (int32_t)v - (int32_t)JOY_CENTRO;
  return d > (int32_t)JOY_LIMIAR_SOLTA || d < -(int32_t)JOY_LIMIAR_SOLTA;
}

bool InterpretadorJoystick::calibrar(uint16_t x, uint16_t y) {
  if (longeDoMeio(x) || longeDoMeio(y)) return false;   // alavanca mexida ao ligar
  centroX_ = x;
  centroY_ = y;
  return true;
}

static int32_t modulo(int32_t v) { return v < 0 ? -v : v; }

static bool ehVertical(Direcao d) { return d == Direcao::CIMA || d == Direcao::BAIXO; }

// dx > 0 = direita, dy > 0 = cima (ja com o sentido dos eixos corrigido).
Direcao InterpretadorJoystick::direcaoDe(int32_t dx, int32_t dy) const {
  // Histerese: a direcao atual continua enquanto o eixo dela passa do limiar de soltar
  if (direcao_ != Direcao::NENHUMA) {
    int32_t eixo = ehVertical(direcao_) ? dy : dx;
    bool positivo = direcao_ == Direcao::CIMA || direcao_ == Direcao::DIREITA;
    if ((positivo ? eixo : -eixo) > (int32_t)JOY_LIMIAR_SOLTA) return direcao_;
  }
  // Direcao nova: o eixo mais inclinado, se passou do limiar de ativar
  if (modulo(dy) >= modulo(dx)) {
    if (modulo(dy) > (int32_t)JOY_LIMIAR_ATIVA) return dy > 0 ? Direcao::CIMA : Direcao::BAIXO;
  } else if (modulo(dx) > (int32_t)JOY_LIMIAR_ATIVA) {
    return dx > 0 ? Direcao::DIREITA : Direcao::ESQUERDA;
  }
  return Direcao::NENHUMA;
}

// Debounce do botao: a leitura so vale depois de DEBOUNCE_MS sem mudar. Devolve se esta apertado.
bool InterpretadorJoystick::lerClique(bool apertado, uint32_t agora, ComandoJoystick& cmd) {
  if (apertado != brutoAnterior_) {
    brutoAnterior_ = apertado;
    brutoMudouEm_ = agora;
  }
  if (apertado != apertado_ && agora - brutoMudouEm_ >= DEBOUNCE_MS) {
    apertado_ = apertado;
    if (apertado_) {
      apertadoDesde_ = agora;
      longoAvisado_ = false;
    } else if (!longoAvisado_) {
      cmd.clique = true;                 // vale ao soltar: segurar nao seleciona
    }
  }
  if (apertado_ && !longoAvisado_ && agora - apertadoDesde_ >= TEMPO_REINICIO_MS) {
    longoAvisado_ = true;
    cmd.cliqueLongo = true;
  }
  return apertado_;
}

ComandoJoystick InterpretadorJoystick::ler(uint16_t x, uint16_t y, bool apertado, uint32_t agora) {
  ComandoJoystick cmd;
  if (lerClique(apertado, agora, cmd)) {
    direcao_ = Direcao::NENHUMA;         // com o botao apertado, a alavanca nao navega
    return cmd;
  }

  int32_t dx = (int32_t)x - (int32_t)centroX_;
  int32_t dy = (int32_t)y - (int32_t)centroY_;
  if (!JOY_DIREITA_E_ALTO) dx = -dx;
  if (!JOY_CIMA_E_ALTO) dy = -dy;

  Direcao nova = direcaoDe(dx, dy);
  if (nova != direcao_) {
    direcao_ = nova;
    direcaoDesde_ = ultimaRepeticao_ = agora;
    cmd.direcao = nova;                  // toque novo (NENHUMA quando volta ao centro)
  } else if (ehVertical(nova) && agora - direcaoDesde_ > REPETE_INICIO_MS &&
             agora - ultimaRepeticao_ > REPETE_INTERVALO_MS) {
    ultimaRepeticao_ = agora;            // segurando para cima/baixo: rola a lista
    cmd.direcao = nova;
  }
  return cmd;
}
