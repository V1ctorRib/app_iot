#pragma once
// Porta de SAIDA: o que o ChamadoService avisa para a interface com o usuario.
// Assim a regra de negocio nao conhece telas, cursores nem temporizacao de mensagens.
#include "aplicacao/portas/TipoAviso.h"

class IChamadoEventos {
 public:
  virtual ~IChamadoEventos() {}
  virtual void aoMudarEstado(bool estavaAtivo) = 0;             // estado do chamado mudou
  virtual void aoRedesenhar() = 0;                              // dados mudaram: atualizar a tela
  virtual void aoMensagem(TipoAviso tipo, const char* linha1, const char* linha2) = 0;   // aviso temporario
  virtual void aoMostrarStatus(bool reiniciarCursor) = 0;       // ir para a tela do chamado
  virtual void aoPrepararEnvio() = 0;                           // vai enviar: segura o desenho
  virtual void aoEnvioConcluido(bool pendente, bool urgente) = 0;
  virtual void aoVoltarMenuInicial() = 0;                       // zera navegacao (sem desenhar)
  virtual void aoLiberarMensagem() = 0;                         // fecha aviso temporario
};
