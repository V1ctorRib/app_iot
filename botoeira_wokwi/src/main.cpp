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
     [CIMA]/[BAIXO] movem a selecao (segure para rolar) | [OK] seleciona.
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
#include "adaptadores/entrada/Botao.h"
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
Botao      botaoCima(PIN_BTN_CIMA, true);
Botao      botaoBaixo(PIN_BTN_BAIXO, true);
Botao      botaoOk(PIN_BTN_OK, false);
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
  botaoCima.iniciar();
  botaoBaixo.iniciar();
  botaoOk.iniciar();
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

#if REINICIO_DEPURACAO
// Depuracao: CIMA + BAIXO seguros juntos por TEMPO_REINICIO_MS reiniciam a placa, para conferir que
// o chamado volta da flash (no Wokwi nao ha botao de reset). Le os pinos direto (INPUT_PULLUP).
// Devolve true enquanto os dois estao apertados: nesse tempo o menu nao navega (o gesto nao pode
// deixar o cursor em "Cancelar" ou "Sim" se a pessoa soltar antes dos 5 s).
static bool verificarReinicioDepuracao() {
  static uint32_t desde = 0;
  bool juntos = digitalRead(PIN_BTN_CIMA) == LOW && digitalRead(PIN_BTN_BAIXO) == LOW;
  if (!juntos) { desde = 0; return false; }
  if (!desde) desde = millis();
  if (millis() - desde > TEMPO_REINICIO_MS) {
    LOG("[DEPURACAO] Reiniciando a placa (CIMA + BAIXO)...");
    Serial.flush();
    ESP.restart();
  }
  return true;
}
#endif

void loop() {
  bool gestoReinicio = false;
#if REINICIO_DEPURACAO
  gestoReinicio = verificarReinicioDepuracao();
#endif
  rede.atualizar();
  relogio.atualizar();

  // Le os botoes sempre (o debounce e a repeticao dependem disso), mas ignora durante o gesto
  bool cima = botaoCima.foiPressionado(), baixo = botaoBaixo.foiPressionado();
  if (cima && !gestoReinicio)  menu.aoMover(-1);
  if (baixo && !gestoReinicio) menu.aoMover(+1);
  if (botaoOk.foiPressionado())    menu.aoSelecionar();

  chamados.atualizar();
  menu.atualizar();
  leds.atualizar(chamados.estado(), chamados.urgente(), rede.wifiConectado(), rede.brokerConectado());

  delay(5);
}
