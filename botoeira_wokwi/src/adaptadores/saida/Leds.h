#pragma once
// adaptadores/saida - Os 3 LEDs de status.
//   Azul     - Rede: aceso = conectado | piscando = conectando | apagado = sem Wi-Fi
//   Vermelho - Chamado aguardando seguranca (pisca rapido = emergencia)
//   Verde    - Piscando = seguranca a caminho | aceso = atendido
#include "dominio/Estado.h"

class Leds {
 public:
  void iniciar();
  void atualizar(Estado estado, bool urgente, bool wifi, bool broker);
};
