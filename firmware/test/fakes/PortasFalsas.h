#pragma once
// Portas falsas compartilhadas pelos testes nativos (sem rede, sem tela, sem flash).
#include <string.h>
#include "aplicacao/portas/IConectividade.h"
#include "aplicacao/portas/IMensageria.h"
#include "aplicacao/portas/IPersistencia.h"
#include "aplicacao/portas/IRelogio.h"

struct FakeMensageria : IMensageria {
  bool online = true;
  bool aceita = true;              // publicarChamado entrega
  bool aceitaCancelamento = true;  // publicarCancelamento entrega
  int chamados = 0, cancelamentos = 0;
  uint8_t ultimaTentativa = 0;
  char ultimoCodigo[32] = "";
  char ultimoId[40] = "";
  char ultimoCancelado[40] = "";
  char ultimoEstado[16] = "";
  char sequencia[16] = "";        // "C" = chamado, "X" = cancelamento, na ordem em que sairam
  char ordem[32] = "";            // idem, mais "E" = estado
  static void juntar(char* b, size_t tam, char c) {
    size_t n = strlen(b);
    if (n < tam - 1) { b[n] = c; b[n + 1] = '\0'; }
  }
  void anotar(char c) { juntar(sequencia, sizeof(sequencia), c); juntar(ordem, sizeof(ordem), c); }
  bool conectado() override { return online; }
  bool publicarChamado(const DadosChamado& d) override {
    if (!aceita) return false;
    chamados++;
    ultimaTentativa = d.tentativa;
    strncpy(ultimoCodigo, d.codigo, sizeof(ultimoCodigo) - 1);
    strncpy(ultimoId, d.id, sizeof(ultimoId) - 1);
    anotar('C');
    return true;
  }
  bool publicarCancelamento(const DadosCancelamento& d) override {
    if (!aceitaCancelamento) return false;
    cancelamentos++;
    strncpy(ultimoCancelado, d.id, sizeof(ultimoCancelado) - 1);
    anotar('X');
    return true;
  }
  void publicarEstado(const char* e) override {
    strncpy(ultimoEstado, e, sizeof(ultimoEstado) - 1);
    juntar(ordem, sizeof(ordem), 'E');
  }
};

struct FakeRelogio : IRelogio {
  uint32_t t = 100000;      // longe do anti-spam inicial
  uint32_t agoraMs() override { return t; }
  void hora(char* b, size_t n) override { strncpy(b, "12:00:00", n); }
};

// A "flash": sobrevive quando o teste cria outro ChamadoService (simula o reinicio da placa).
struct FakePersistencia : IPersistencia {
  bool              temChamado  = false;
  ChamadoSalvo      chamado     = {};
  bool              temCancelar = false;
  CancelamentoSalvo cancelar    = {};
  uint32_t          contador    = 0;
  int               gravacoes   = 0;
  bool lerChamado(ChamadoSalvo& c) override {
    if (!temChamado) return false;
    c = chamado;
    return true;
  }
  void salvarChamado(const ChamadoSalvo& c) override { chamado = c; temChamado = true; gravacoes++; }
  void apagarChamado() override { temChamado = false; }
  bool lerCancelamento(CancelamentoSalvo& c) override {
    if (!temCancelar) return false;
    c = cancelar;
    return true;
  }
  void salvarCancelamento(const CancelamentoSalvo& c) override { cancelar = c; temCancelar = true; }
  void apagarCancelamento() override { temCancelar = false; }
  uint32_t lerContador() override { return contador; }
  void salvarContador(uint32_t n) override { contador = n; }
};

struct FakeConectividade : IConectividade {
  bool wifi = true, broker = true;
  bool wifiConectado() override { return wifi; }
  bool brokerConectado() override { return broker; }
};
