#pragma once
// Log transversal (serial). Unica porta de saida de log permitida fora de adaptadores/.
#include <Arduino.h>

#define LOG(fmt, ...) Serial.printf(fmt "\n", ##__VA_ARGS__)
