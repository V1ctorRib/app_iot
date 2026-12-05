#pragma once
// Stub minimo de Arduino.h para compilar dominio/ + aplicacao/ no PC (env:native).
// So o necessario para config/Log.h (Serial.printf).
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>

struct SerialStub {
  void printf(const char* fmt, ...) {
    va_list ap;
    va_start(ap, fmt);
    vprintf(fmt, ap);
    va_end(ap);
  }
};

static SerialStub Serial;
