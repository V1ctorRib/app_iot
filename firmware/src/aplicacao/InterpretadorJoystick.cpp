#include "aplicacao/InterpretadorJoystick.h"

static int32_t modulo(int32_t v) { return v < 0 ? -v : v; }

static bool longeDoMeio(uint16_t v) {
  return modulo((int32_t)v - (int32_t)JOY_CENTRO) > (int32_t)JOY_LIMIAR_SOLTA;
}

static bool ehVertical(Direcao d) { return d == Direcao::CIMA || d == Direcao::BAIXO; }

bool InterpretadorJoystick::calibrar(uint16_t x, uint16_t y) {
  if (longeDoMeio(x) || longeDoMeio(y)) return false;   // alavanca mexida ao ligar
  centroX_ = x;
  centroY_ = y;
  return true;
}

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

// Gesto de reinicio: o botao segue apertado desde um clique valido e a alavanca fica toda para
// baixo por TEMPO_REINICIO_MS. Um aperto novo visto pela interrupcao (soltou e apertou de novo
// entre duas leituras) recomeca a contagem.
void InterpretadorJoystick::lerGestoReinicio(bool apertado, bool apertou, int32_t dy,
                                             uint32_t agora, ComandoJoystick& cmd) {
  if (!apertado) {
    gestoArmado_ = false;
    gestoContando_ = false;
    return;
  }
  if (!gestoArmado_) return;
  bool paraBaixo = dy < -(int32_t)JOY_LIMIAR_ATIVA;
  if (!paraBaixo || (apertou && !cmd.clique)) {
    gestoContando_ = false;
    return;
  }
  if (!gestoContando_) {
    gestoContando_ = true;
    gestoDesde_ = agora;
  }
  if (!gestoAvisado_ && agora - gestoDesde_ >= TEMPO_REINICIO_MS) {
    gestoAvisado_ = true;
    cmd.reinicio = true;
  }
}

ComandoJoystick InterpretadorJoystick::ler(uint16_t x, uint16_t y, bool apertado, bool apertou,
                                           uint32_t agora) {
  ComandoJoystick cmd;
  int32_t dx = (int32_t)x - (int32_t)centroX_;
  int32_t dy = (int32_t)y - (int32_t)centroY_;
  if (!direitaEAlto_) dx = -dx;
  if (!cimaEAlto_) dy = -dy;

  // ---- clique: vale ao apertar; rearma depois de DEBOUNCE_MS solto ----
  bool contato = apertado || apertou;
  if (contato && armado_) {
    armado_ = false;
    cmd.clique = true;
    esperaCentro_ = true;
    gestoArmado_ = apertado;
    gestoAvisado_ = false;
    gestoContando_ = false;
  }
  if (contato) {
    contandoSolto_ = false;                // repique ou botao seguro: ainda nao rearma
  } else {
    if (!contandoSolto_) {
      contandoSolto_ = true;
      soltoDesde_ = agora;
    }
    if (agora - soltoDesde_ >= DEBOUNCE_MS) armado_ = true;
  }
  lerGestoReinicio(apertado, apertou, dy, agora, cmd);

  // ---- alavanca: parada com o botao apertado e, depois do clique, ate voltar ao centro ----
  if (contato || cmd.clique) {
    direcao_ = Direcao::NENHUMA;
    return cmd;
  }
  if (esperaCentro_) {
    if (modulo(dx) > (int32_t)JOY_LIMIAR_SOLTA || modulo(dy) > (int32_t)JOY_LIMIAR_SOLTA) return cmd;
    esperaCentro_ = false;
  }

  Direcao nova = direcaoDe(dx, dy);
  if (nova != direcao_) {
    direcao_ = nova;
    direcaoDesde_ = ultimaRepeticao_ = agora;
    cmd.direcao = nova;                    // toque novo (NENHUMA quando volta ao centro)
  } else if (ehVertical(nova) && agora - direcaoDesde_ > REPETE_INICIO_MS &&
             agora - ultimaRepeticao_ > REPETE_INTERVALO_MS) {
    ultimaRepeticao_ = agora;              // segurando para cima/baixo: rola a lista
    cmd.direcao = nova;
    cmd.repeticao = true;
  }
  return cmd;
}
