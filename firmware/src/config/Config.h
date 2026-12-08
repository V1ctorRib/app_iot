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
#define WIFI_SSID    "Wokwi-GUEST"      // rede do simulador
#define WIFI_PASS    ""
#define MQTT_BROKER  "broker.hivemq.com"
#define MQTT_PORT    1883
#define TOPICO_RAIZ  "hubgoias7f3a/botoeira"   // igual ao do painel da seguranca

// ======================= PINOS ===========================================
// Joystick analogico (KY-023 ou o do Wokwi), alimentado em 3V3. Os eixos ficam no ADC1 (GPIO 32-39):
// o ADC2 nao le com o Wi-Fi ligado. O clique fecha no GND (INPUT_PULLUP).
#define PIN_JOY_Y         34   // VRy / VERT
#define PIN_JOY_X         35   // VRx / HORZ
#define PIN_JOY_CLIQUE    27   // SW / SEL
#define PIN_LED_REDE      33
#define PIN_LED_AGUARDO   25
#define PIN_LED_ATENDIDO  32
#define PIN_BUZZER        26
// TFT ILI9341 (SPI): MOSI = 23, SCK = 18, MISO = 19
#define PIN_TFT_CS            15
#define PIN_TFT_DC            2
#define PIN_TFT_RST           4

// ======================= TEMPOS ==========================================
constexpr uint32_t DEBOUNCE_MS         = 40;     // clique do joystick
constexpr uint32_t REPETE_INICIO_MS    = 500;    // segurar o joystick para cima/baixo rola a lista
constexpr uint32_t REPETE_INTERVALO_MS = 180;
constexpr uint32_t ANTI_SPAM_MS        = 2000;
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
// Sentido dos eixos. No Wokwi, VERT vai a 4095 em cima e HORZ vai a 0 na direita. No modulo fisico
// do teste do Bruno, CIMA era o valor baixo: se o joystick navegar ao contrario, inverta aqui.
constexpr bool     JOY_CIMA_E_ALTO     = true;
constexpr bool     JOY_DIREITA_E_ALTO  = false;

// ======================= DEPURACAO =======================================
// Segurar o clique do joystick por TEMPO_REINICIO_MS reinicia a placa (ESP.restart()), para testar
// no Wokwi que o chamado volta da flash. Desligue (0) na botoeira do piloto.
#define REINICIO_DEPURACAO 1
constexpr uint32_t TEMPO_REINICIO_MS   = 5000;

// ======================= INTERFACE =======================================
constexpr uint8_t  LINHAS_MENU         = 6;      // opcoes visiveis por vez (tela em pe)
