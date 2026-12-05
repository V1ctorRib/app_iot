#pragma once
// Portas falsas compartilhadas pelos testes nativos (sem rede, sem tela, sem flash).
#include <string.h>
#include "aplicacao/portas/IConectividade.h"
#include "aplicacao/portas/IMensageria.h"
#include "aplicacao/portas/IPersistencia.h"
#include "aplicacao/portas/IRelogio.h"
#include "aplicacao/portas/ISom.h"

struct FakeMensageria : IMensageria {
  bool online = true;
  bool aceita = true;
  int chamados = 0, cancelamentos = 0;
  uint8_t ultimaTentativa = 0;
  char ultimoCodigo[32] = "";
  char ultimoId[40] = "";
  char ultimoCancelado[40] = "";
  char ultimoEstado[16] = "";
  char sequencia[16] = "";        // "C" = chamado, "X" = cancelamento, na ordem em que sairam
  void anotar(char c) {
    size_t n = strlen(sequencia);
    if (n < sizeof(sequencia) - 1) { sequencia[n] = c; sequencia[n + 1] = '\0'; }
  }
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
  void publicarCancelamento(const DadosCancelamento& d) override {
    cancelamentos++;
    strncpy(ultimoCancelado, d.id, sizeof(ultimoCancelado) - 1);
    anotar('X');
  }
  void publicarEstado(const char* e) override { strncpy(ultimoEstado, e, sizeof(ultimoEstado) - 1); }
};

struct FakeRelogio : IRelogio {
  uint32_t t = 100000;      // longe do anti-spam inicial
  uint32_t agoraMs() override { return t; }
  void hora(char* b, size_t n) override { strncpy(b, "12:00:00", n); }
};

struct FakeSom : ISom {
  int bipes = 0;
  void bipe(int, int) override { bipes++; }
};

// A "flash": sobrevive quando o teste cria outro ChamadoService (simula o reinicio da placa).
struct FakePersistencia : IPersistencia {
  bool         temChamado = false;
  ChamadoSalvo chamado    = {};
  uint32_t     contador   = 0;
  int          gravacoes  = 0;
  bool lerChamado(ChamadoSalvo& c) override {
    if (!temChamado) return false;
    c = chamado;
    return true;
  }
  void salvarChamado(const ChamadoSalvo& c) override { chamado = c; temChamado = true; gravacoes++; }
  void apagarChamado() override { temChamado = false; }
  uint32_t lerContador() override { return contador; }
  void salvarContador(uint32_t n) override { contador = n; }
};

struct FakeConectividade : IConectividade {
  bool wifi = true, broker = true;
  bool wifiConectado() override { return wifi; }
  bool brokerConectado() override { return broker; }
};
