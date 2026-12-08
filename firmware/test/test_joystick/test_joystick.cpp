// Testes do InterpretadorJoystick: zona morta, direcao, repeticao ao segurar e clique.
// Rodam no PC: pio test -e native
// Leituras no sentido do Wokwi (Config.h): VERT alto = cima, HORZ alto = esquerda.
#include <unity.h>
#include "aplicacao/InterpretadorJoystick.h"
#include "config/Config.h"

static const uint16_t C = JOY_CENTRO;
static const uint16_t ALTO = JOY_ADC_MAX, BAIXO = 0;

void setUp() {}
void tearDown() {}

// Le parado no centro, sem clique.
static ComandoJoystick repouso(InterpretadorJoystick& j, uint32_t t) { return j.ler(C, C, false, t); }

void test_parado_no_centro_nao_gera_nada() {
  InterpretadorJoystick j;
  for (uint32_t t = 0; t < 2000; t += 10) {
    ComandoJoystick c = repouso(j, t);
    TEST_ASSERT_EQUAL(Direcao::NENHUMA, c.direcao);
    TEST_ASSERT_FALSE(c.clique);
    TEST_ASSERT_FALSE(c.cliqueLongo);
  }
}

void test_inclinacao_dentro_da_zona_morta_nao_move() {
  InterpretadorJoystick j;
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, j.ler(C, C + JOY_LIMIAR_ATIVA - 1, false, 0).direcao);
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, j.ler(C - JOY_LIMIAR_ATIVA + 1, C, false, 10).direcao);
}

void test_quatro_direcoes_no_sentido_do_wokwi() {
  InterpretadorJoystick j;
  TEST_ASSERT_EQUAL(Direcao::CIMA, j.ler(C, ALTO, false, 0).direcao);
  repouso(j, 10);
  TEST_ASSERT_EQUAL(Direcao::BAIXO, j.ler(C, BAIXO, false, 20).direcao);
  repouso(j, 30);
  TEST_ASSERT_EQUAL(Direcao::ESQUERDA, j.ler(ALTO, C, false, 40).direcao);
  repouso(j, 50);
  TEST_ASSERT_EQUAL(Direcao::DIREITA, j.ler(BAIXO, C, false, 60).direcao);
}

void test_um_toque_por_inclinacao_ate_voltar_ao_centro() {
  InterpretadorJoystick j;
  TEST_ASSERT_EQUAL(Direcao::BAIXO, j.ler(C, BAIXO, false, 0).direcao);
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, j.ler(C, BAIXO, false, 100).direcao);   // antes de repetir
  repouso(j, 200);
  TEST_ASSERT_EQUAL(Direcao::BAIXO, j.ler(C, BAIXO, false, 300).direcao);     // toque novo
}

void test_histerese_ruido_perto_do_limiar_nao_repete_o_toque() {
  InterpretadorJoystick j;
  uint16_t ativa = C + JOY_LIMIAR_ATIVA + 1;
  uint16_t entre = C + (JOY_LIMIAR_ATIVA + JOY_LIMIAR_SOLTA) / 2;   // entre soltar e ativar
  TEST_ASSERT_EQUAL(Direcao::CIMA, j.ler(C, ativa, false, 0).direcao);
  int toques = 0;
  for (uint32_t t = 10; t < 400; t += 10)            // oscila no meio da histerese
    if (j.ler(C, (t / 10) % 2 ? entre : ativa, false, t).direcao != Direcao::NENHUMA) toques++;
  TEST_ASSERT_EQUAL(0, toques);
  // abaixo do limiar de soltar, volta ao centro e pode tocar de novo
  j.ler(C, C + JOY_LIMIAR_SOLTA - 1, false, 400);
  TEST_ASSERT_EQUAL(Direcao::CIMA, j.ler(C, ativa, false, 410).direcao);
}

void test_diagonal_vale_o_eixo_mais_inclinado() {
  InterpretadorJoystick j;
  TEST_ASSERT_EQUAL(Direcao::CIMA, j.ler(C + 1200, ALTO, false, 0).direcao);     // mais para cima
  repouso(j, 10);
  TEST_ASSERT_EQUAL(Direcao::DIREITA, j.ler(BAIXO, C + 1200, false, 20).direcao);   // mais para a direita
}

void test_segurar_para_baixo_repete_como_os_botoes() {
  InterpretadorJoystick j;
  int toques = 0;
  for (uint32_t t = 0; t <= 1500; t += 5)
    if (j.ler(C, BAIXO, false, t).direcao == Direcao::BAIXO) toques++;
  // 1 toque + repeticoes depois de REPETE_INICIO_MS, uma a cada ~REPETE_INTERVALO_MS
  uint32_t esperadas = 1 + (1500 - REPETE_INICIO_MS) / REPETE_INTERVALO_MS;
  TEST_ASSERT_INT_WITHIN(1, esperadas, toques);
  TEST_ASSERT_GREATER_THAN(1, toques);
}

void test_segurar_para_o_lado_nao_repete() {
  InterpretadorJoystick j;
  int toques = 0;
  for (uint32_t t = 0; t <= 1500; t += 5)
    if (j.ler(ALTO, C, false, t).direcao != Direcao::NENHUMA) toques++;
  TEST_ASSERT_EQUAL(1, toques);
}

// Aperta o botao de t0 ate t1 (leitura a cada 5 ms) e conta os cliques.
static int apertar(InterpretadorJoystick& j, uint32_t t0, uint32_t t1, int* longos = nullptr) {
  int cliques = 0;
  for (uint32_t t = t0; t < t1; t += 5) {
    ComandoJoystick c = j.ler(C, C, true, t);
    cliques += c.clique;
    if (longos) *longos += c.cliqueLongo;
  }
  for (uint32_t t = t1; t < t1 + 200; t += 5) {
    ComandoJoystick c = j.ler(C, C, false, t);
    cliques += c.clique;
    if (longos) *longos += c.cliqueLongo;
  }
  return cliques;
}

void test_clique_vale_uma_vez_ao_soltar() {
  InterpretadorJoystick j;
  uint32_t t = 0;
  for (; t < 200; t += 5) TEST_ASSERT_FALSE(j.ler(C, C, true, t).clique);   // apertado: ainda nada
  int cliques = 0;
  for (; t < 400; t += 5) cliques += j.ler(C, C, false, t).clique;
  TEST_ASSERT_EQUAL(1, cliques);
}

void test_debounce_ignora_repique_curto() {
  InterpretadorJoystick j;
  int cliques = 0;
  // repique de 10 ms (menor que DEBOUNCE_MS) nao conta como clique
  for (uint32_t t = 0; t < 10; t += 5) cliques += j.ler(C, C, true, t).clique;
  for (uint32_t t = 10; t < 300; t += 5) cliques += j.ler(C, C, false, t).clique;
  TEST_ASSERT_EQUAL(0, cliques);
  // e um clique com repique no meio conta uma vez so
  bool bruto[] = {true, false, true, true, true, true, true, true, true, true, true, true, true};
  uint32_t t = 300;
  for (bool b : bruto) { cliques += j.ler(C, C, b, t).clique; t += 5; }
  for (int i = 0; i < 40; i++) { cliques += j.ler(C, C, i == 1, t).clique; t += 5; }
  TEST_ASSERT_EQUAL(1, cliques);
}

void test_segurar_o_clique_vira_clique_longo_e_nao_seleciona() {
  InterpretadorJoystick j;
  int longos = 0;
  int cliques = apertar(j, 0, TEMPO_REINICIO_MS + 500, &longos);
  TEST_ASSERT_EQUAL(1, longos);        // avisa uma vez so
  TEST_ASSERT_EQUAL(0, cliques);       // e ao soltar nao seleciona
  // o proximo clique curto volta a valer
  TEST_ASSERT_EQUAL(1, apertar(j, TEMPO_REINICIO_MS + 1000, TEMPO_REINICIO_MS + 1200));
}

void test_com_o_clique_apertado_a_alavanca_nao_navega() {
  InterpretadorJoystick j;
  for (uint32_t t = 0; t < 100; t += 5) j.ler(C, C, true, t);   // clique ja firme
  for (uint32_t t = 100; t < 1500; t += 5)
    TEST_ASSERT_EQUAL(Direcao::NENHUMA, j.ler(C, BAIXO, true, t).direcao);
}

void test_calibrar_usa_o_centro_do_modulo() {
  InterpretadorJoystick j;
  TEST_ASSERT_TRUE(j.calibrar(1850, 1900));                      // modulo que para fora do meio
  TEST_ASSERT_EQUAL_UINT16(1850, j.centroX());
  TEST_ASSERT_EQUAL_UINT16(1900, j.centroY());
  // Contado do centro teorico (2048) isto passaria do limiar para baixo; do centro do modulo, nao
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, j.ler(1850, 1900 - JOY_LIMIAR_ATIVA + 50, false, 0).direcao);
  // e isto, que do centro teorico ficaria na zona morta, ja e CIMA a partir do centro do modulo
  repouso(j, 10);
  TEST_ASSERT_EQUAL(Direcao::CIMA, j.ler(1850, 1900 + JOY_LIMIAR_ATIVA + 50, false, 20).direcao);
}

void test_calibrar_recusa_alavanca_mexida_ao_ligar() {
  InterpretadorJoystick j;
  TEST_ASSERT_FALSE(j.calibrar(C, ALTO));
  TEST_ASSERT_EQUAL_UINT16(C, j.centroY());
  TEST_ASSERT_EQUAL_UINT16(C, j.centroX());
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_parado_no_centro_nao_gera_nada);
  RUN_TEST(test_inclinacao_dentro_da_zona_morta_nao_move);
  RUN_TEST(test_quatro_direcoes_no_sentido_do_wokwi);
  RUN_TEST(test_um_toque_por_inclinacao_ate_voltar_ao_centro);
  RUN_TEST(test_histerese_ruido_perto_do_limiar_nao_repete_o_toque);
  RUN_TEST(test_diagonal_vale_o_eixo_mais_inclinado);
  RUN_TEST(test_segurar_para_baixo_repete_como_os_botoes);
  RUN_TEST(test_segurar_para_o_lado_nao_repete);
  RUN_TEST(test_clique_vale_uma_vez_ao_soltar);
  RUN_TEST(test_debounce_ignora_repique_curto);
  RUN_TEST(test_segurar_o_clique_vira_clique_longo_e_nao_seleciona);
  RUN_TEST(test_com_o_clique_apertado_a_alavanca_nao_navega);
  RUN_TEST(test_calibrar_usa_o_centro_do_modulo);
  RUN_TEST(test_calibrar_recusa_alavanca_mexida_ao_ligar);
  return UNITY_END();
}
