#include "adaptadores/rede/RelogioNtp.h"
#include <WiFi.h>
#include <string.h>
#include <time.h>

void RelogioNtp::atualizar() {
  if (!ntpConfigurado_ && WiFi.status() == WL_CONNECTED) {
    configTime(-3 * 3600, 0, "pool.ntp.org", "time.google.com");   // horario de Brasilia
    ntpConfigurado_ = true;
  }
}

void RelogioNtp::hora(char* buf, size_t n) {
  struct tm t;
  if (getLocalTime(&t, 10)) {
    strftime(buf, n, "%H:%M:%S", &t);
  } else {
    strncpy(buf, "--:--:--", n);
    buf[n - 1] = '\0';
  }
}
