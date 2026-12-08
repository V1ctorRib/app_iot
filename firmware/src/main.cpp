/*
  ==========================================================================
   BOTOEIRA INTELIGENTE PARA ACIONAMENTO DE SEGURANCA - HUB GOIAS
   Prototipo (fase inicial) - ESP32 + TFT ILI9341 + Wi-Fi + MQTT
  ==========================================================================
   main.cpp e a RAIZ DE COMPOSICAO: so instancia os modulos e os liga entre si.
   Nenhuma regra de negocio aqui. Veja docs/adr/0001-arquitetura-modular.md

   Fluxo de dependencias (sempre para dentro):
     adaptadores  ->  aplicacao  ->  dominio        (config/ e transversal)

   Como usar (resumo):
     Joystick: cima/baixo movem a selecao (segure para rolar), os lados escolhem entre dois
     botoes ou entram/saem de um submenu, e o clique seleciona.
     Depois de enviado, a tela mostra o andamento e permite Cancelar/Menu.
     LEDs: azul = rede | vermelho = aguardando seguranca | verde = a caminho/atendido.
  ==========================================================================
*/
#include <Arduino.h>
#include "config/Config.h"
#include "config/Log.h"

#include "aplicacao/ChamadoService.h"
#include "aplicacao/MenuController.h"

#include "adaptadores/armazenamento/PersistenciaNvs.h"
#include "adaptadores/entrada/Joystick.h"
#include "adaptadores/rede/Rede.h"
#include "adaptadores/rede/RelogioNtp.h"
#include "adaptadores/saida/Buzzer.h"
#include "adaptadores/saida/Leds.h"
#include "adaptadores/saida/TelaTft.h"

// ---- adaptadores ----
Rede       rede;
RelogioNtp relogio;
Buzzer     buzzer;
Leds       leds;
TelaTft    tela(rede);
Joystick   joystick;
PersistenciaNvs memoria;

// ---- aplicacao ----
ChamadoService chamados(rede, relogio, buzzer, memoria);
MenuController menu(chamados, tela, buzzer, relogio, rede);

void setup() {
  Serial.begin(115200);
  delay(100);
  LOG("\n=== Botoeira Inteligente - Hub Goias ===");
  LOG("Sala: " SALA_NOME " (" SALA_ID ")");

  leds.iniciar();
  buzzer.iniciar();
  joystick.iniciar();
  tela.iniciar();

  // liga os modulos (quem avisa quem)
  chamados.definirEventos(&menu);
  rede.definirEventos(&chamados);

  // retoma o chamado salvo na flash ANTES de conectar: ao conectar, o "aguardando" e reenviado
  memoria.iniciar();
  chamados.restaurar();
  rede.iniciar();

  delay(1200);
  menu.iniciar();
}

void loop() {
  rede.atualizar();
  relogio.atualizar();

  ComandoJoystick cmd = joystick.ler();
  switch (cmd.direcao) {
    case Direcao::CIMA:     menu.aoMover(-1); break;
    case Direcao::BAIXO:    menu.aoMover(+1); break;
    case Direcao::ESQUERDA: menu.aoLado(-1);  break;
    case Direcao::DIREITA:  menu.aoLado(+1);  break;
    case Direcao::NENHUMA:  break;
  }
  if (cmd.clique) menu.aoSelecionar();
#if REINICIO_DEPURACAO
  // Depuracao: segurar o clique por TEMPO_REINICIO_MS reinicia a placa, para conferir que o chamado
  // volta da flash (no Wokwi nao ha botao de reset). O clique longo nao seleciona nada.
  if (cmd.cliqueLongo) {
    LOG("[DEPURACAO] Reiniciando a placa (clique do joystick seguro)...");
    Serial.flush();
    ESP.restart();
  }
#endif

  chamados.atualizar();
  menu.atualizar();
  leds.atualizar(chamados.estado(), chamados.urgente(), rede.wifiConectado(), rede.brokerConectado());

  delay(5);
}
