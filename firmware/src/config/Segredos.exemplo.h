#pragma once
// ============================================================================
//  Rede da placa fisica (build esp32). Copie este arquivo para Segredos.h, na
//  mesma pasta, e preencha. O Segredos.h fica fora do git: nunca versione a senha.
//  Sem o Segredos.h, a placa usa a rede do simulador (Wokwi-GUEST) e nao conecta.
// ============================================================================

#define WIFI_SSID    "NomeDaRede"      // rede 2,4 GHz (no roteador do celular, ative a banda 2,4 GHz)
#define WIFI_PASS    "SenhaDaRede"

// Opcional: outro broker (ex.: IP do notebook com o Mosquitto do infra/). Padrao: broker.hivemq.com
// #define MQTT_BROKER  "192.168.0.15"
// #define MQTT_PORT    1883
