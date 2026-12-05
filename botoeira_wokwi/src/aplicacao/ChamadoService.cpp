#include "aplicacao/ChamadoService.h"
#include <stdio.h>
#include <string.h>
#include "config/Config.h"
#include "config/Log.h"

ChamadoService::ChamadoService(IMensageria& mensageria, IRelogio& relogio, ISom& som)
    : mensageria_(mensageria), relogio_(relogio), som_(som) {}

void ChamadoService::mudarEstado(Estado novo) {
  bool estavaAtivo = chamadoAtivo(estado_);
  estado_ = novo;
  LOG("[ESTADO] %s", nomeEstado(estado_));
  mensageria_.publicarEstado(nomeEstado(estado_));
  eventos_->aoMudarEstado(estavaAtivo);
}

void ChamadoService::enviar() {
  if (!pedido_) return;
  if (!mensageria_.conectado()) {
    envioPendente_ = true;
    LOG("[CHAMADO] Sem conexao - chamado guardado na fila.");
    eventos_->aoRedesenhar();
    return;
  }

  const Item& p = *pedido_;
  tentativas_++;
  char hora[12];
  relogio_.hora(hora, sizeof(hora));
  bool urgente = ehPrioridadeAlta(p);

  DadosChamado d = {id_, p.codigo, p.descricao, p.prioridade, hora, tentativas_};
  bool ok = mensageria_.publicarChamado(d);
  envioPendente_ = !ok;
  ultimoEnvio_ = relogio_.agoraMs();

  if (ok) som_.bipe(urgente ? 2000 : 1500, urgente ? 400 : 120);
  eventos_->aoRedesenhar();
}

void ChamadoService::iniciar(const Item& pedido) {
  uint32_t agora = relogio_.agoraMs();
  bool urgente = ehPrioridadeAlta(pedido);

  if (!urgente && agora - ultimoAcionamento_ < ANTI_SPAM_MS) {
    eventos_->aoMensagem("  Aguarde um pouco", "  e tente de novo");
    return;
  }
  if (pedido_ == &pedido && ativo() && tentativas_ < MAX_TENTATIVAS && !urgente) {
    eventos_->aoMensagem("  Pedido ja enviado", "  Aguarde a equipe");
    som_.bipe(800, 80);
    eventos_->aoMostrarStatus(true);
    return;
  }

  ultimoAcionamento_ = agora;
  contador_++;
  pedido_ = &pedido;
  snprintf(id_, sizeof(id_), "%s-%lu-%lu", SALA_ID,
           (unsigned long)contador_, (unsigned long)(agora / 1000));
  tentativas_ = 0;
  envioPendente_ = false;
  LOG("\n[MENU] Pedido selecionado: %s", pedido.descricao);

  eventos_->aoPrepararEnvio();
  mudarEstado(AGUARDANDO);
  enviar();
  eventos_->aoEnvioConcluido(envioPendente_, urgente);
}

void ChamadoService::cancelar() {
  LOG("\n[MENU] Chamado cancelado pela sala");
  if (mensageria_.conectado() && pedido_) {
    char hora[12];
    relogio_.hora(hora, sizeof(hora));
    DadosCancelamento d = {id_, pedido_->descricao, hora};
    mensageria_.publicarCancelamento(d);
  }
  envioPendente_ = false;
  pedido_ = nullptr;
  som_.bipe(600, 150);
  eventos_->aoVoltarMenuInicial();
  mudarEstado(OCIOSO);
  eventos_->aoMensagem("  Chamado cancelado", "");
}

void ChamadoService::atualizar() {
  uint32_t agora = relogio_.agoraMs();

  // Reenvio automatico se a seguranca nao responder
  if (estado_ == AGUARDANDO && !envioPendente_ && tentativas_ < MAX_TENTATIVAS &&
      agora - ultimoEnvio_ > TEMPO_REENVIO_MS) {
    LOG("[CHAMADO] Sem resposta - reenviando...");
    enviar();
  }

  // Depois de atendido, volta ao menu inicial
  if (estado_ == ATENDIDO && agora - momentoAtendido_ > TEMPO_ATENDIDO_MS) {
    pedido_ = nullptr;
    eventos_->aoVoltarMenuInicial();
    mudarEstado(OCIOSO);
  }
}

void ChamadoService::aoBrokerConectado() {
  mensageria_.publicarEstado(nomeEstado(estado_));
  som_.bipe(2500, 60);
  if (envioPendente_) {
    LOG("[CHAMADO] Rede voltou - enviando chamado da fila.");
    envioPendente_ = false;
    tentativas_ = 0;
    enviar();
  }
}

void ChamadoService::aoRespostaSeguranca(const char* msg) {
  if (estado_ == OCIOSO) return;

  if (!strcmp(msg, "a_caminho") || !strcmp(msg, "a caminho") ||
      !strcmp(msg, "recebido") || !strcmp(msg, "ok")) {
    if (estado_ == AGUARDANDO) {
      som_.bipe(1200, 100);
      eventos_->aoMostrarStatus(true);
      eventos_->aoLiberarMensagem();
      mudarEstado(A_CAMINHO);
    }
  } else if (!strcmp(msg, "concluido") || !strcmp(msg, "atendido") || !strcmp(msg, "finalizado")) {
    momentoAtendido_ = relogio_.agoraMs();
    som_.bipe(1800, 250);
    eventos_->aoMostrarStatus(false);
    eventos_->aoLiberarMensagem();
    mudarEstado(ATENDIDO);
  }
}
