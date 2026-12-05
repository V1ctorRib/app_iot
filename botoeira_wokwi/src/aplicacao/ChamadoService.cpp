#include "aplicacao/ChamadoService.h"
#include <stdio.h>
#include <string.h>
#include "config/Config.h"
#include "config/Log.h"

// id do chamado = SALA_ID-contador-segundos (ate 10 digitos cada) e precisa caber em 40 caracteres,
// no id_ e na flash. Um SALA_ID longo demais cortaria o id em silencio.
static_assert(sizeof(SALA_ID) - 1 + 1 + 10 + 1 + 10 < 40, "SALA_ID longo demais (maximo 17 caracteres)");

ChamadoService::ChamadoService(IMensageria& mensageria, IRelogio& relogio, ISom& som, IPersistencia& memoria)
    : mensageria_(mensageria), relogio_(relogio), som_(som), memoria_(memoria) {}

// Grava o chamado ativo na flash; sem chamado ativo, apaga o que estiver gravado.
void ChamadoService::salvar() {
  if (!ativo() || !pedido_) {
    memoria_.apagarChamado();
    return;
  }
  ChamadoSalvo c = {};
  c.versao = VERSAO_MEMORIA;
  strncpy(c.codigo, pedido_->codigo, sizeof(c.codigo) - 1);
  strncpy(c.id, id_, sizeof(c.id) - 1);
  c.tentativas = tentativas_;
  c.estado = estado_;
  memoria_.salvarChamado(c);
}

void ChamadoService::mudarEstado(Estado novo) {
  bool estavaAtivo = chamadoAtivo(estado_);
  estado_ = novo;
  LOG("[ESTADO] %s", nomeEstado(estado_));
  if (chamadoAtivo(novo) || estavaAtivo) salvar();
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
  if (tentativas_ < TENTATIVAS_TETO) tentativas_++;
  char hora[12];
  relogio_.hora(hora, sizeof(hora));
  bool urgente = ehPrioridadeAlta(p);

  DadosChamado d = {id_, p.codigo, p.descricao, p.prioridade, hora, tentativas_};
  bool ok = mensageria_.publicarChamado(d);
  envioPendente_ = !ok;
  ultimoEnvio_ = relogio_.agoraMs();
  salvar();

  if (ok) som_.bipe(urgente ? 2000 : 1500, urgente ? 400 : 120);
  eventos_->aoRedesenhar();
}

void ChamadoService::restaurar() {
  contador_ = memoria_.lerContador();

  CancelamentoSalvo x;
  if (memoria_.lerCancelamento(x)) {
    const Item* p = buscarPedido(x.codigo);
    if (x.versao == VERSAO_MEMORIA && p && x.id[0]) {
      cancelPendente_ = true;
      cancelPedido_ = p;
      strncpy(cancelId_, x.id, sizeof(cancelId_) - 1);
      cancelId_[sizeof(cancelId_) - 1] = '\0';
      LOG("[FLASH] Cancelamento pendente: %s", cancelId_);
    } else {
      memoria_.apagarCancelamento();
    }
  }

  ChamadoSalvo c;
  if (!memoria_.lerChamado(c)) return;

  const Item* p = buscarPedido(c.codigo);
  Estado e = (Estado)c.estado;
  // Gravacao de outra versao, de outro menu, ou de um chamado que a sala ja cancelou (a placa caiu
  // entre guardar o cancelamento e apagar o chamado): descarta.
  if (c.versao != VERSAO_MEMORIA || !p || !chamadoAtivo(e) || !c.id[0] ||
      (cancelPendente_ && strcmp(c.id, cancelId_) == 0)) {
    memoria_.apagarChamado();
    return;
  }
  pedido_ = p;
  strncpy(id_, c.id, sizeof(id_) - 1);
  id_[sizeof(id_) - 1] = '\0';
  tentativas_ = c.tentativas > TENTATIVAS_TETO ? TENTATIVAS_TETO : c.tentativas;
  estado_ = e;
  // "Aguardando": ninguem respondeu ainda, entao reenvia (mesmo id) quando o broker conectar.
  // "A caminho": a equipe ja vem; so espera o "concluido".
  envioPendente_ = (e == AGUARDANDO);
  LOG("[FLASH] Chamado retomado: %s (%s, %u envio(s))", id_, nomeEstado(e), (unsigned)tentativas_);
}

void ChamadoService::iniciar(const Item& pedido) {
  uint32_t agora = relogio_.agoraMs();
  bool urgente = ehPrioridadeAlta(pedido);

  if (!urgente && agora - ultimoAcionamento_ < ANTI_SPAM_MS) {
    eventos_->aoMensagem("  Aguarde um pouco", "  e tente de novo");
    return;
  }
  // O mesmo pedido ja em andamento nao vira outro chamado: a botoeira continua reenviando sozinha.
  if (pedido_ == &pedido && ativo() && !urgente) {
    eventos_->aoMensagem("  Pedido ja enviado", "  Aguarde a equipe");
    som_.bipe(800, 80);
    eventos_->aoMostrarStatus(true);
    return;
  }
  comecar(pedido, agora);
}

// A sala confirmou na tela que quer trocar o pedido atual (D5): cancela o atual no servidor e
// abre o novo. Sem anti-spam, porque a pergunta ja evitou o toque por engano.
void ChamadoService::substituir(const Item& pedido) {
  if (ativo()) {
    LOG("\n[MENU] Pedido trocado pela sala: %s -> %s", pedido_ ? pedido_->descricao : "?", pedido.descricao);
    cancelarNoServidor();
  }
  comecar(pedido, relogio_.agoraMs());
}

void ChamadoService::comecar(const Item& pedido, uint32_t agora) {
  ultimoAcionamento_ = agora;
  contador_++;
  memoria_.salvarContador(contador_);   // o id nunca repete o de um chamado antigo, mesmo apos reiniciar
  pedido_ = &pedido;
  snprintf(id_, sizeof(id_), "%s-%lu-%lu", SALA_ID,
           (unsigned long)contador_, (unsigned long)(agora / 1000));
  tentativas_ = 0;
  envioPendente_ = false;
  LOG("\n[MENU] Pedido selecionado: %s", pedido.descricao);

  eventos_->aoPrepararEnvio();
  mudarEstado(AGUARDANDO);
  enviar();
  eventos_->aoEnvioConcluido(envioPendente_, ehPrioridadeAlta(pedido));
}

// A sala desistiu do chamado atual (cancelou ou trocou de pedido): o servidor precisa saber.
// O cancelamento vai para a flash ANTES de publicar: se a rede estiver fora, ou a placa cair no
// meio, ele sai assim que o broker conectar. Um chamado que nunca saiu da botoeira (sem rede desde
// o pedido) nao existe no servidor, e nao precisa de cancelamento.
void ChamadoService::cancelarNoServidor() {
  if (!pedido_ || tentativas_ == 0) return;
  if (cancelPendente_) LOG("[CHAMADO] Cancelamento pendente substituido: %s", cancelId_);
  cancelPendente_ = true;
  cancelPedido_ = pedido_;
  strncpy(cancelId_, id_, sizeof(cancelId_) - 1);
  cancelId_[sizeof(cancelId_) - 1] = '\0';

  CancelamentoSalvo x = {};
  x.versao = VERSAO_MEMORIA;
  strncpy(x.codigo, pedido_->codigo, sizeof(x.codigo) - 1);
  strncpy(x.id, cancelId_, sizeof(x.id) - 1);
  memoria_.salvarCancelamento(x);

  if (mensageria_.conectado()) publicarCancelamentoPendente();
  else LOG("[CHAMADO] Sem conexao - cancelamento guardado na fila.");
}

void ChamadoService::publicarCancelamentoPendente() {
  if (!cancelPendente_ || !cancelPedido_) return;
  char hora[12];
  relogio_.hora(hora, sizeof(hora));
  DadosCancelamento d = {cancelId_, cancelPedido_->descricao, hora};
  mensageria_.publicarCancelamento(d);
  cancelPendente_ = false;
  cancelPedido_ = nullptr;
  memoria_.apagarCancelamento();
}

void ChamadoService::cancelar() {
  LOG("\n[MENU] Chamado cancelado pela sala");
  cancelarNoServidor();
  envioPendente_ = false;
  pedido_ = nullptr;
  som_.bipe(600, 150);
  eventos_->aoVoltarMenuInicial();
  mudarEstado(OCIOSO);
  eventos_->aoMensagem("  Chamado cancelado", "");
}

void ChamadoService::atualizar() {
  uint32_t agora = relogio_.agoraMs();

  // Reenvio automatico enquanto ninguem responde: rapido nas primeiras tentativas, depois com
  // intervalo maior e sem limite (D3). So para com a resposta ou com o cancelamento da sala.
  if (estado_ == AGUARDANDO && !envioPendente_) {
    uint32_t intervalo = tentativas_ < MAX_TENTATIVAS ? TEMPO_REENVIO_MS : TEMPO_REENVIO_LONGO_MS;
    if (agora - ultimoEnvio_ > intervalo) {
      LOG("[CHAMADO] Sem resposta - reenviando...");
      enviar();
    }
  }

  // Depois de atendido, volta ao menu inicial
  if (estado_ == ATENDIDO && agora - momentoAtendido_ > TEMPO_ATENDIDO_MS) {
    pedido_ = nullptr;
    eventos_->aoVoltarMenuInicial();
    mudarEstado(OCIOSO);
  }
}

void ChamadoService::aoBrokerConectado() {
  // Ordem: primeiro o cancelamento que ficou na fila, depois o estado, depois o chamado. O servidor
  // trata as mensagens de uma sala na ordem em que chegam: assim o chamado cancelado e cancelado,
  // e nao so marcado como "botoeira nao acompanha mais" pelo estado "ocioso".
  if (cancelPendente_) {
    LOG("[CHAMADO] Rede voltou - enviando cancelamento da fila.");
    publicarCancelamentoPendente();
  }
  mensageria_.publicarEstado(nomeEstado(estado_));
  som_.bipe(2500, 60);
  if (envioPendente_) {
    LOG("[CHAMADO] Rede voltou - enviando chamado da fila.");
    envioPendente_ = false;
    // A contagem nunca volta a zero no meio de um chamado: com tentativa > 1 o servidor reconhece
    // o reenvio e, se o chamado ja tiver sido encerrado, nao abre outro (responde o fim).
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
