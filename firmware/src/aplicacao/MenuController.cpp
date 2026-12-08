#include "aplicacao/MenuController.h"
#include "config/Config.h"

MenuController::MenuController(ChamadoService& chamados, ITela& view, ISom& som,
                               IRelogio& relogio, IConectividade& rede)
    : chamados_(chamados), view_(view), som_(som), relogio_(relogio), rede_(rede) {}

ContextoTela MenuController::contexto() const {
  return ContextoTela{nav_, chamados_.estado(), chamados_.pedidoAtual(),
                      chamados_.envioPendente(), chamados_.tentativas(),
                      cursorStatus_, chamados_.ativo()};
}

void MenuController::desenhar() {
  if (relogio_.agoraMs() < msgAte_) return;     // mensagem temporaria na tela
  ContextoTela c = contexto();
  if (tela_ == TELA_MENU)                            view_.desenharMenu(c);
  else if (tela_ == TELA_CONFIRMA && pedidoConfirmar_) view_.desenharConfirmacao(c, *pedidoConfirmar_, cursorConfirma_, false);
  else                                               view_.desenharStatus(c);
}

void MenuController::voltarAoMenu() {
  tela_ = TELA_MENU;
  pedidoConfirmar_ = nullptr;
  nav_.reiniciar();
}

// Primeiro desenho. Se um chamado voltou da flash (reinicio), a sala ve o andamento dele.
void MenuController::iniciar() {
  if (chamados_.ativo()) {
    tela_ = TELA_STATUS;
    cursorStatus_ = 1;
  }
  desenhar();
}

// ======================= NAVEGACAO =======================================
void MenuController::aoMover(int8_t dir) {
  uint32_t agora = relogio_.agoraMs();
  ultimaAtividade_ = agora;
  som_.bipe(3000, 15);
  if (agora < msgAte_) { msgAte_ = 0; desenhar(); return; }   // qualquer botao fecha a mensagem

  if (tela_ == TELA_MENU) {
    uint8_t cursorAntes = nav_.cursor, topoAntes = nav_.topo;
    nav_.mover(dir, chamados_.ativo());
    ContextoTela c = contexto();
    if (nav_.topo == topoAntes) {          // so redesenha as 2 linhas que mudaram (mais rapido)
      view_.desenharLinhaMenu(c, cursorAntes - nav_.topo);
      view_.desenharLinhaMenu(c, nav_.cursor - nav_.topo);
    } else {
      view_.desenharListaMenu(c);
    }
  } else if (tela_ == TELA_CONFIRMA) {
    cursorConfirma_ = 1 - cursorConfirma_;
    if (pedidoConfirmar_) view_.desenharConfirmacao(contexto(), *pedidoConfirmar_, cursorConfirma_, true);
  } else if (chamados_.estado() != ATENDIDO) {
    cursorStatus_ = 1 - cursorStatus_;
    view_.desenharBotoesStatus(contexto());
  }
}

// Lados: nas telas com dois botoes lado a lado (Cancelar | Menu, Nao | Sim), escolhe o do lado.
// No menu, a esquerda volta do submenu e a direita entra no submenu do cursor. Os lados nunca
// enviam um pedido: so o clique seleciona.
void MenuController::aoLado(int8_t lado) {
  uint32_t agora = relogio_.agoraMs();
  ultimaAtividade_ = agora;
  if (fecharMensagem(agora)) return;
  uint8_t alvo = lado < 0 ? 0 : 1;

  if (tela_ == TELA_MENU) {
    const Item& it = nav_.itemSelecionado(chamados_.ativo());
    if (lado < 0 && nav_.menuAtual != MENU_PRINCIPAL) {
      nav_.voltar();
    } else if (lado > 0 && it.tipo == SUBMENU) {
      nav_.entrar(it.destino);
    } else {
      return;
    }
    som_.bipe(3000, 15);
    desenhar();
  } else if (tela_ == TELA_CONFIRMA) {
    if (cursorConfirma_ == alvo) return;
    cursorConfirma_ = alvo;
    som_.bipe(3000, 15);
    if (pedidoConfirmar_) view_.desenharConfirmacao(contexto(), *pedidoConfirmar_, cursorConfirma_, true);
  } else if (chamados_.estado() != ATENDIDO && cursorStatus_ != alvo) {
    cursorStatus_ = alvo;
    som_.bipe(3000, 15);
    view_.desenharBotoesStatus(contexto());
  }
}

// Qualquer comando fecha a mensagem temporaria (e nao faz mais nada).
bool MenuController::fecharMensagem(uint32_t agora) {
  if (agora >= msgAte_) return false;
  msgAte_ = 0;
  desenhar();
  return true;
}

void MenuController::aoSelecionar() {
  uint32_t agora = relogio_.agoraMs();
  ultimaAtividade_ = agora;
  if (agora < msgAte_) { msgAte_ = 0; desenhar(); return; }
  som_.bipe(2200, 30);

  if (tela_ == TELA_STATUS) {
    if (chamados_.estado() == ATENDIDO || cursorStatus_ == 1) {
      voltarAoMenu();
      desenhar();
    } else {
      chamados_.cancelar();
    }
    return;
  }

  if (tela_ == TELA_CONFIRMA) {
    const Item* novo = pedidoConfirmar_;
    pedidoConfirmar_ = nullptr;
    if (cursorConfirma_ == 1 && novo && chamados_.ativo()) {
      chamados_.substituir(*novo);          // cancela o atual e abre o novo (D5)
    } else {
      tela_ = TELA_MENU;                     // "Nao": continua no menu onde estava
      desenhar();
    }
    return;
  }

  const Item& it = nav_.itemSelecionado(chamados_.ativo());
  switch (it.tipo) {
    case SUBMENU:
      nav_.entrar(it.destino);
      desenhar();
      break;
    case VOLTAR:
      nav_.voltar();
      desenhar();
      break;
    case VER_CHAMADO:
      tela_ = TELA_STATUS;
      cursorStatus_ = 1;
      desenhar();
      break;
    case PEDIDO:
      // Com outro pedido em andamento, pergunta antes de trocar (D5). A emergencia nao pergunta.
      if (chamados_.ativo() && chamados_.pedidoAtual() != &it && !ehPrioridadeAlta(it)) {
        pedidoConfirmar_ = &it;
        cursorConfirma_ = 0;
        tela_ = TELA_CONFIRMA;
        desenhar();
      } else {
        chamados_.iniciar(it);
      }
      break;
  }
}

void MenuController::atualizar() {
  uint32_t agora = relogio_.agoraMs();

  // Inatividade no menu ou na pergunta de troca: volta para o inicio (sem trocar nada)
  bool foraDoInicio = tela_ == TELA_CONFIRMA ||
                      (tela_ == TELA_MENU && (nav_.menuAtual != MENU_PRINCIPAL || nav_.cursor != 0));
  if (foraDoInicio && agora - ultimaAtividade_ > INATIVIDADE_MS) {
    voltarAoMenu();
    desenhar();
  }

  // Fim da mensagem temporaria -> redesenha
  bool agoraMsg = agora < msgAte_;
  if (mostrandoMsg_ && !agoraMsg) desenhar();
  mostrandoMsg_ = agoraMsg;

  // Mudanca na rede -> so atualiza o icone de sinal
  uint8_t rede = rede_.brokerConectado() ? 2 : (rede_.wifiConectado() ? 1 : 0);
  if (rede != redeAnterior_) {
    redeAnterior_ = rede;
    if (agora >= msgAte_) view_.atualizarIconeRede();
  }
}

// ======================= EVENTOS DO CHAMADO ==============================
void MenuController::aoMudarEstado(bool estavaAtivo) {
  // a opcao "Ver meu chamado" aparece/some do menu principal
  if (tela_ == TELA_MENU && nav_.menuAtual == MENU_PRINCIPAL && estavaAtivo != chamados_.ativo()) {
    nav_.cursor = 0;
    nav_.topo = 0;
  }
  desenhar();
}

void MenuController::aoRedesenhar() { desenhar(); }

void MenuController::aoMensagem(const char* linha1, const char* linha2) {
  view_.mensagem(linha1, linha2);
  msgAte_ = relogio_.agoraMs() + TEMPO_MSG_MS;
}

void MenuController::aoMostrarStatus(bool reiniciarCursor) {
  tela_ = TELA_STATUS;
  pedidoConfirmar_ = nullptr;
  if (reiniciarCursor) cursorStatus_ = 1;
}

void MenuController::aoPrepararEnvio() {
  tela_ = TELA_STATUS;
  pedidoConfirmar_ = nullptr;
  cursorStatus_ = 1;
  msgAte_ = relogio_.agoraMs() + 60000;     // segura o desenho ate o fim do envio
}

void MenuController::aoEnvioConcluido(bool pendente, bool urgente) {
  if (pendente) {
    msgAte_ = 0;
    desenhar();
  } else {
    aoMensagem(urgente ? "EMERGENCIA ENVIADA" : "Pedido enviado!", "Aguarde a equipe...");
  }
}

void MenuController::aoVoltarMenuInicial() { voltarAoMenu(); }

void MenuController::aoLiberarMensagem() { msgAte_ = 0; }
