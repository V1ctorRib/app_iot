// Testes da fiacao (config/Config.h): os pinos batem com a montagem do Bruno e nao brigam entre si.
// Rodam no PC: pio test -e native
#include <unity.h>
#include <string.h>
#include "config/Config.h"

void setUp() {}
void tearDown() {}

static const uint8_t PINOS[] = {PIN_JOY_Y, PIN_JOY_X, PIN_JOY_CLIQUE, PIN_TFT_CS,
                                PIN_TFT_DC, PIN_TFT_RST, PIN_TOUCH_CS};
static const uint8_t SPI_SCK = 18, SPI_MISO = 19, SPI_MOSI = 23;

void test_fiacao_igual_a_montagem_do_bruno() {
  TEST_ASSERT_EQUAL_UINT8(34, PIN_JOY_Y);
  TEST_ASSERT_EQUAL_UINT8(35, PIN_JOY_X);
  TEST_ASSERT_EQUAL_UINT8(32, PIN_JOY_CLIQUE);
  TEST_ASSERT_EQUAL_UINT8(13, PIN_TFT_CS);
  TEST_ASSERT_EQUAL_UINT8(14, PIN_TFT_DC);
  TEST_ASSERT_EQUAL_UINT8(22, PIN_TFT_RST);
  TEST_ASSERT_EQUAL_UINT8(21, PIN_TOUCH_CS);
}

void test_nenhum_pino_repetido_nem_no_spi() {
  const uint8_t n = sizeof(PINOS);
  for (uint8_t i = 0; i < n; i++) {
    TEST_ASSERT_NOT_EQUAL(SPI_SCK, PINOS[i]);
    TEST_ASSERT_NOT_EQUAL(SPI_MISO, PINOS[i]);
    TEST_ASSERT_NOT_EQUAL(SPI_MOSI, PINOS[i]);
    for (uint8_t j = i + 1; j < n; j++) TEST_ASSERT_NOT_EQUAL(PINOS[i], PINOS[j]);
  }
}

// O ADC2 nao le com o Wi-Fi ligado: os eixos precisam estar no ADC1 (GPIO 32 a 39).
void test_eixos_do_joystick_no_adc1() {
  TEST_ASSERT_TRUE(PIN_JOY_X >= 32 && PIN_JOY_X <= 39);
  TEST_ASSERT_TRUE(PIN_JOY_Y >= 32 && PIN_JOY_Y <= 39);
}

// GPIO 34 a 39 so leem (sem saida e sem pull-up): nao servem para a tela nem para o clique.
void test_saidas_e_clique_fora_dos_pinos_so_de_entrada() {
  const uint8_t precisamDeSaidaOuPullup[] = {PIN_TFT_CS, PIN_TFT_DC, PIN_TFT_RST, PIN_TOUCH_CS,
                                             PIN_JOY_CLIQUE};
  for (uint8_t p : precisamDeSaidaOuPullup) TEST_ASSERT_TRUE(p < 34);
}

// Na placa (build sem TELA_INVERTIDA=0), a tela gira 180 graus para caber na caixa impressa.
void test_tela_de_cabeca_para_baixo_na_placa() {
  TEST_ASSERT_EQUAL_UINT8(2, ROTACAO_TELA);
}

// O canal 6 e o da Wokwi-GUEST. Forcado numa rede de verdade, a placa so conecta se a rede estiver
// por acaso nesse canal ("rede nao encontrada" na placa do Victor, antes do #13).
void test_canal_6_fixo_so_na_rede_do_simulador() {
  if (strcmp(WIFI_SSID, "Wokwi-GUEST") == 0) {
    TEST_ASSERT_EQUAL_INT(1, WIFI_DO_SIMULADOR);
    TEST_ASSERT_EQUAL_INT(6, WIFI_CANAL);
  } else {
    // Rede do Segredos.h (so existe na maquina de quem grava a placa; no CI este ramo nao roda)
    TEST_ASSERT_EQUAL_INT(0, WIFI_DO_SIMULADOR);
#ifdef WIFI_CANAL_PADRAO
    TEST_ASSERT_EQUAL_INT(0, WIFI_CANAL);          // sem canal no Segredos.h: procura em todos
#else
    TEST_ASSERT_TRUE(WIFI_CANAL >= 1 && WIFI_CANAL <= 13);   // canal escolhido no Segredos.h
#endif
  }
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_fiacao_igual_a_montagem_do_bruno);
  RUN_TEST(test_nenhum_pino_repetido_nem_no_spi);
  RUN_TEST(test_eixos_do_joystick_no_adc1);
  RUN_TEST(test_saidas_e_clique_fora_dos_pinos_so_de_entrada);
  RUN_TEST(test_tela_de_cabeca_para_baixo_na_placa);
  RUN_TEST(test_canal_6_fixo_so_na_rede_do_simulador);
  return UNITY_END();
}
