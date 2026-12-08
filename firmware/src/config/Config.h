#pragma once
// ============================================================================
//  config/ - Configuracao unica da botoeira (sala, rede, pinos, tempos).
//  Modulo transversal: todos os modulos podem incluir, ele nao inclui ninguem.
// ============================================================================
#include <stdint.h>

// ======================= CONFIGURACAO DA SALA ============================
#define SALA_ID      "sala-03"          // identificador unico (sem espacos)
#define SALA_NOME    "Sala 03"          // nome exibido (max. 8 caracteres)

// ======================= REDE ============================================
// Wi-Fi da placa fisica: copie include/rede_local.exemplo.h para include/rede_local.h e preencha o
// nome e a senha da rede (2,4 GHz). O rede_local.h fica fora do git. Sem ele, e no build do Wokwi,
// a botoeira usa a rede do simulador.
#if !defined(WOKWI) && __has_include("rede_local.h")
#include "rede_local.h"
#endif
#ifndef WIFI_SSID
#define WIFI_SSID    "Wokwi-GUEST"      // rede do simulador
#define WIFI_PASS    ""
#define WIFI_DO_SIMULADOR 1
#endif
#ifndef WIFI_DO_SIMULADOR
#define WIFI_DO_SIMULADOR 0
#endif
// Canal: o Wokwi-GUEST fica no canal 6, e informar o canal acelera a conexao no simulador. Numa rede
// de verdade o canal nao e fixo: 0 faz o ESP32 procurar em todos. Forcar o 6 numa rede em outro
// canal impede a conexao.
#ifndef WIFI_CANAL
#define WIFI_CANAL   (WIFI_DO_SIMULADOR ? 6 : 0)
#endif
#define MQTT_BROKER  "broker.hivemq.com"
#define MQTT_PORT    1883
#define TOPICO_RAIZ  "hubgoias7f3a/botoeira"   // igual ao do painel da seguranca

// ======================= PINOS ===========================================
// A fiacao segue a montagem do Bruno (brunomcalura/botoeira-iot-tft-28): a mesma placa serve aos
// dois firmwares sem trocar fios. Os LEDs (25 e 26), o buzzer (33) e o botao de cancelar (27) da
// montagem dele nao sao usados aqui.
//
// Joystick analogico (KY-023 ou o do Wokwi), alimentado em 3V3. Os eixos ficam no ADC1 (GPIO 32-39):
// o ADC2 nao le com o Wi-Fi ligado. O clique fecha no GND (INPUT_PULLUP).
#define PIN_JOY_Y         34   // VRy / VERT
#define PIN_JOY_X         35   // VRx / HORZ
#define PIN_JOY_CLIQUE    32   // SW / SEL
// TFT 2,8" ILI9341 (SPI do ESP32): MOSI = 23, SCK = 18, MISO = 19
#define PIN_TFT_CS        13
#define PIN_TFT_DC        14
#define PIN_TFT_RST       22
// Touch XPT2046 do mesmo modulo, no mesmo SPI. Nao e usado, mas o CS fica em nivel alto para o
// touch nao responder no barramento da tela (T_CLK, T_DIN e T_DO dividem os fios do SPI).
#define PIN_TOUCH_CS      21
// Velocidade do SPI da tela. 16 MHz, como na montagem do Bruno: folga para fios longos na
// protoboard. Com fios curtos, da para subir (40 MHz redesenha a tela inteira em ~40 ms).
#ifndef TFT_SPI_HZ
#define TFT_SPI_HZ        16000000
#endif
// A caixa impressa em 3D so encaixa a tela de cabeca para baixo: na placa, a imagem gira 180 graus
// (em pe, rotacao 2 do ILI9341) e aparece certa para quem olha. O build do Wokwi (env:wokwi no
// platformio.ini) desliga, porque no simulador a tela esta na posicao normal. O joystick nao muda.
#ifndef TELA_INVERTIDA
#define TELA_INVERTIDA    1
#endif
constexpr uint8_t ROTACAO_TELA = TELA_INVERTIDA ? 2 : 0;   // 0 = em pe; 2 = em pe, girada 180 graus

// ======================= TEMPOS ==========================================
constexpr uint32_t DEBOUNCE_MS         = 40;     // clique do joystick
constexpr uint32_t REPETE_INICIO_MS    = 500;    // segurar o joystick para cima/baixo rola a lista
constexpr uint32_t REPETE_INTERVALO_MS = 180;
constexpr uint32_t ANTI_SPAM_MS        = 2000;
constexpr uint32_t TEMPO_TENTATIVA_MQTT_MS = 5000;  // sem broker, nova tentativa de conexao
constexpr uint32_t TEMPO_REENVIO_MS    = 30000;  // reenvia se ninguem responder
constexpr uint8_t  MAX_TENTATIVAS      = 3;      // reenvios rapidos; depois, "Sem resposta... aguarde"
// Depois das tentativas rapidas, continua reenviando com intervalo maior, sem limite, ate alguem
// responder ou a sala cancelar: o chamado nunca se perde se o servidor estiver fora do ar (D3).
constexpr uint32_t TEMPO_REENVIO_LONGO_MS = 120000;
constexpr uint8_t  TENTATIVAS_TETO     = 99;     // o numero da tentativa para de subir aqui
constexpr uint32_t TEMPO_ATENDIDO_MS   = 8000;
constexpr uint32_t TEMPO_MSG_MS        = 1500;
constexpr uint32_t INATIVIDADE_MS      = 30000;  // volta ao menu inicial

// ======================= JOYSTICK ========================================
// Leitura de 12 bits (0..4095), repouso no meio. A zona morta tem histerese: passa a valer como
// direcao a JOY_LIMIAR_ATIVA do centro e so solta abaixo de JOY_LIMIAR_SOLTA. O teste do Bruno
// (botoeira-iot-tft-28) usava 950 e 3150, cerca de 1100 do centro.
constexpr uint16_t JOY_ADC_MAX         = 4095;
constexpr uint16_t JOY_CENTRO          = 2048;
constexpr uint16_t JOY_LIMIAR_ATIVA    = 1100;
constexpr uint16_t JOY_LIMIAR_SOLTA    = 700;
// Sentido dos eixos: 1 se CIMA (ou DIREITA) e o valor alto do eixo. O padrao aqui e o da placa
// fisica (no KY-023 do teste do Bruno, CIMA era o valor baixo; o eixo X ainda precisa ser conferido
// na placa). O build do Wokwi (env:wokwi no platformio.ini) troca para o sentido do simulador:
// VERT vai a 4095 em cima e HORZ vai a 0 na direita.
#ifndef JOY_CIMA_E_ALTO
#define JOY_CIMA_E_ALTO     0
#endif
#ifndef JOY_DIREITA_E_ALTO
#define JOY_DIREITA_E_ALTO  1
#endif

// ======================= DEPURACAO =======================================
// Apertar o clique do joystick e, com ele apertado, segurar a alavanca toda para baixo por
// TEMPO_REINICIO_MS reinicia a placa (ESP.restart()), para testar no Wokwi que o chamado volta da
// flash (o simulador nao tem botao de reset). So o build do Wokwi liga (env:wokwi); na placa
// fisica fica desligado.
#ifndef REINICIO_DEPURACAO
#define REINICIO_DEPURACAO 0
#endif
constexpr uint32_t TEMPO_REINICIO_MS   = 5000;

// ======================= INTERFACE =======================================
constexpr uint8_t  LINHAS_MENU         = 6;      // opcoes visiveis por vez (tela em pe)
