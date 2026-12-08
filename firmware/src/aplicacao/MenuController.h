#pragma once
// aplicacao/ - Controla o que a sala ve: navegacao, tela atual, mensagens temporarias.
// Traduz os comandos do joystick (cima/baixo, lados e clique) em acoes e reage aos eventos do ChamadoService.
#include <stdint.h>
#include "dominio/Navegacao.h"
#include "aplicacao/ChamadoService.h"
#include "aplicacao/portas/IChamadoEventos.h"
#include "aplicacao/portas/IConectividade.h"
#include "aplicacao/portas/IRelogio.h"
#include "aplicacao/portas/ITela.h"

class MenuController : public IChamadoEventos {
 public:
  MenuController(ChamadoService& chamados, ITela& view, IRelogio& relogio, IConectividade& rede);

  void iniciar();             // primeiro desenho
  // -1 = CIMA, +1 = BAIXO. `repeticao` = veio de segurar: so rola a lista do menu (nas telas de
  // duas opcoes, segurar alternaria Nao/Sim sem parar)
  void aoMover(int8_t dir, bool repeticao = false);
  void aoLado(int8_t lado);   // -1 = ESQUERDA, +1 = DIREITA
  void aoSelecionar();        // clique
  void atualizar();           // chamar no loop: inatividade, fim de mensagem, icone de rede

  // --- IChamadoEventos ---
  void aoMudarEstado(bool estavaAtivo) override;
  void aoRedesenhar() override;
  void aoMensagem(TipoAviso tipo, const char* linha1, const char* linha2) override;
  void aoMostrarStatus(bool reiniciarCursor) override;
  void aoPrepararEnvio() override;
  void aoEnvioConcluido(bool pendente, bool urgente) override;
  void aoVoltarMenuInicial() override;
  void aoLiberarMensagem() override;

  // --- consultas (testes/diagnostico) ---
  enum Tela : uint8_t { TELA_MENU, TELA_STATUS, TELA_CONFIRMA };
  Tela             tela() const { return tela_; }
  const Navegacao& navegacao() const { return nav_; }

 private:
  void desenhar();
  void voltarAoMenu();
  bool fecharMensagem(uint32_t agora);
  ContextoTela contexto() const;

  ChamadoService& chamados_;
  ITela&          view_;
  IRelogio&       relogio_;
  IConectividade& rede_;

  Navegacao nav_;
  Tela      tela_            = TELA_MENU;
  uint8_t   cursorStatus_    = 1;       // 0 = Cancelar, 1 = Menu
  uint8_t   cursorConfirma_  = 0;       // 0 = Nao, 1 = Sim (comeca no Nao: trocar exige escolha)
  const Item* pedidoConfirmar_ = nullptr;   // pedido novo esperando a sala confirmar a troca
  uint32_t  msgAte_          = 0;       // enquanto agora < msgAte_, nao redesenha
  uint32_t  ultimaAtividade_ = 0;
  bool      mostrandoMsg_    = false;
  uint8_t   redeAnterior_    = 0xFF;
};
