#pragma once
// aplicacao/ - Casos de uso do chamado: iniciar, cancelar, reenviar, receber resposta.
// Depende apenas de portas (interfaces); nao conhece MQTT, TFT nem GPIO.
#include <stdint.h>
#include "dominio/Estado.h"
#include "dominio/Menu.h"
#include "aplicacao/portas/IChamadoEventos.h"
#include "aplicacao/portas/IEventosRede.h"
#include "aplicacao/portas/IMensageria.h"
#include "aplicacao/portas/IRelogio.h"
#include "aplicacao/portas/ISom.h"

class ChamadoService : public IEventosRede {
 public:
  ChamadoService(IMensageria& mensageria, IRelogio& relogio, ISom& som);

  // Obrigatorio antes de usar (quebra a dependencia circular com a interface).
  void definirEventos(IChamadoEventos* eventos) { eventos_ = eventos; }

  // --- casos de uso ---
  void iniciar(const Item& pedido);   // sala pediu ajuda
  void cancelar();                    // sala desistiu
  void atualizar();                   // chamar no loop: reenvio automatico e fim do "atendido"

  // --- IEventosRede ---
  void aoBrokerConectado() override;
  void aoRespostaSeguranca(const char* msg) override;

  // --- consultas ---
  Estado      estado() const { return estado_; }
  bool        ativo() const { return chamadoAtivo(estado_); }
  const Item* pedidoAtual() const { return pedido_; }
  bool        envioPendente() const { return envioPendente_; }
  uint8_t     tentativas() const { return tentativas_; }
  bool        urgente() const { return pedido_ && ehPrioridadeAlta(*pedido_); }

 private:
  void mudarEstado(Estado novo);
  void enviar();

  IMensageria&     mensageria_;
  IRelogio&        relogio_;
  ISom&            som_;
  IChamadoEventos* eventos_ = nullptr;

  Estado      estado_            = OCIOSO;
  const Item* pedido_            = nullptr;
  char        id_[40]            = "";
  uint8_t     tentativas_        = 0;
  bool        envioPendente_     = false;
  uint32_t    ultimoEnvio_       = 0;
  uint32_t    momentoAtendido_   = 0;
  uint32_t    ultimoAcionamento_ = 0;
  uint32_t    contador_          = 0;
};
