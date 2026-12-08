// Testes do InterpretadorJoystick: zona morta, direcao, repeticao ao segurar, clique e o gesto de
// reinicio. Rodam no PC: pio test -e native
// Quase todos usam o sentido do Wokwi (VERT alto = cima, HORZ alto = esquerda).
#include <unity.h>
#include "aplicacao/InterpretadorJoystick.h"
#include "config/Config.h"

static const uint16_t C = JOY_CENTRO;
static const uint16_t ALTO = JOY_ADC_MAX, BAIXO = 0;

void setUp() {}
void tearDown() {}

// Joystick no sentido do Wokwi, ja ligado ha 100 ms com o botao solto (o clique esta armado).
static InterpretadorJoystick wokwi() {
  InterpretadorJoystick j(true, false);
  for (uint32_t t = 0; t < 100; t += 5) j.ler(C, C, false, false, t);
  return j;
}

static ComandoJoystick ler(InterpretadorJoystick& j, uint16_t x, uint16_t y, uint32_t t,
                           bool apertado = false, bool apertou = false) {
  return j.ler(x, y, apertado, apertou, t);
}

// Repete a mesma leitura de t0 ate t1 (a cada 5 ms) e conta cliques, direcoes e reinicios.
struct Contagem { int cliques = 0, direcoes = 0, reinicios = 0; };
static Contagem segurar(InterpretadorJoystick& j, uint16_t x, uint16_t y, bool apertado,
                        uint32_t t0, uint32_t t1) {
  Contagem n;
  for (uint32_t t = t0; t < t1; t += 5) {
    ComandoJoystick c = j.ler(x, y, apertado, false, t);
    n.cliques += c.clique;
    n.direcoes += c.direcao != Direcao::NENHUMA;
    n.reinicios += c.reinicio;
  }
  return n;
}

// ---------------- alavanca ----------------

void test_parado_no_centro_nao_gera_nada() {
  InterpretadorJoystick j(true, false);
  Contagem n = segurar(j, C, C, false, 0, 3000);
  TEST_ASSERT_EQUAL(0, n.cliques + n.direcoes + n.reinicios);
}

void test_inclinacao_dentro_da_zona_morta_nao_move() {
  InterpretadorJoystick j = wokwi();
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, ler(j, C, C + JOY_LIMIAR_ATIVA - 1, 100).direcao);
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, ler(j, C - JOY_LIMIAR_ATIVA + 1, C, 110).direcao);
}

void test_quatro_direcoes_no_sentido_do_wokwi() {
  InterpretadorJoystick j = wokwi();
  TEST_ASSERT_EQUAL(Direcao::CIMA, ler(j, C, ALTO, 100).direcao);
  ler(j, C, C, 110);
  TEST_ASSERT_EQUAL(Direcao::BAIXO, ler(j, C, BAIXO, 120).direcao);
  ler(j, C, C, 130);
  TEST_ASSERT_EQUAL(Direcao::ESQUERDA, ler(j, ALTO, C, 140).direcao);
  ler(j, C, C, 150);
  TEST_ASSERT_EQUAL(Direcao::DIREITA, ler(j, BAIXO, C, 160).direcao);
}

void test_sentido_padrao_e_o_da_placa_fisica() {
  InterpretadorJoystick j;   // JOY_CIMA_E_ALTO = 0 e JOY_DIREITA_E_ALTO = 1 (Config.h)
  TEST_ASSERT_EQUAL(Direcao::CIMA, ler(j, C, BAIXO, 0).direcao);
  ler(j, C, C, 10);
  TEST_ASSERT_EQUAL(Direcao::DIREITA, ler(j, ALTO, C, 20).direcao);
}

void test_um_toque_por_inclinacao_ate_voltar_ao_centro() {
  InterpretadorJoystick j = wokwi();
  TEST_ASSERT_EQUAL(Direcao::BAIXO, ler(j, C, BAIXO, 100).direcao);
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, ler(j, C, BAIXO, 200).direcao);   // antes de repetir
  ler(j, C, C, 300);
  TEST_ASSERT_EQUAL(Direcao::BAIXO, ler(j, C, BAIXO, 400).direcao);     // toque novo
}

void test_histerese_ruido_perto_do_limiar_nao_repete_o_toque() {
  InterpretadorJoystick j = wokwi();
  uint16_t ativa = C + JOY_LIMIAR_ATIVA + 1;
  uint16_t entre = C + (JOY_LIMIAR_ATIVA + JOY_LIMIAR_SOLTA) / 2;   // entre soltar e ativar
  TEST_ASSERT_EQUAL(Direcao::CIMA, ler(j, C, ativa, 100).direcao);
  int toques = 0;
  for (uint32_t t = 110; t < 500; t += 10)            // oscila no meio da histerese
    if (ler(j, C, (t / 10) % 2 ? entre : ativa, t).direcao != Direcao::NENHUMA) toques++;
  TEST_ASSERT_EQUAL(0, toques);
  // abaixo do limiar de soltar, volta ao centro e pode tocar de novo
  ler(j, C, C + JOY_LIMIAR_SOLTA - 1, 500);
  TEST_ASSERT_EQUAL(Direcao::CIMA, ler(j, C, ativa, 510).direcao);
}

void test_diagonal_vale_o_eixo_mais_inclinado() {
  InterpretadorJoystick j = wokwi();
  TEST_ASSERT_EQUAL(Direcao::CIMA, ler(j, C + 1200, ALTO, 100).direcao);      // mais para cima
  ler(j, C, C, 110);
  TEST_ASSERT_EQUAL(Direcao::DIREITA, ler(j, BAIXO, C + 1200, 120).direcao);  // mais para a direita
}

void test_segurar_para_baixo_repete_e_marca_a_repeticao() {
  InterpretadorJoystick j = wokwi();
  ComandoJoystick primeiro = ler(j, C, BAIXO, 100);
  TEST_ASSERT_EQUAL(Direcao::BAIXO, primeiro.direcao);
  TEST_ASSERT_FALSE(primeiro.repeticao);
  int repeticoes = 0;
  for (uint32_t t = 105; t <= 1600; t += 5) {
    ComandoJoystick c = ler(j, C, BAIXO, t);
    if (c.direcao == Direcao::BAIXO) {
      TEST_ASSERT_TRUE(c.repeticao);
      repeticoes++;
    }
  }
  // repeticoes depois de REPETE_INICIO_MS, uma a cada ~REPETE_INTERVALO_MS
  TEST_ASSERT_INT_WITHIN(1, (1500 - REPETE_INICIO_MS) / REPETE_INTERVALO_MS, repeticoes);
}

void test_segurar_para_o_lado_nao_repete() {
  InterpretadorJoystick j = wokwi();
  TEST_ASSERT_EQUAL(1, segurar(j, ALTO, C, false, 100, 1600).direcoes);
}

// ---------------- clique ----------------

void test_clique_vale_ao_apertar_uma_vez() {
  InterpretadorJoystick j = wokwi();
  TEST_ASSERT_TRUE(ler(j, C, C, 100, true, true).clique);          // na primeira leitura apertado
  TEST_ASSERT_EQUAL(0, segurar(j, C, C, true, 105, 300).cliques);  // segurando: nada mais
  TEST_ASSERT_EQUAL(0, segurar(j, C, C, false, 300, 500).cliques); // soltar nao clica
}

void test_segurar_o_clique_muito_tempo_nao_perde_o_clique_nem_reinicia() {
  InterpretadorJoystick j = wokwi();
  Contagem n = segurar(j, C, C, true, 100, 100 + 2 * TEMPO_REINICIO_MS);
  TEST_ASSERT_EQUAL(1, n.cliques);       // a pessoa que segura EMERGENCIA envia na hora
  TEST_ASSERT_EQUAL(0, n.reinicios);     // so o clique, sem a alavanca para baixo, nao reinicia
}

void test_repique_ao_apertar_e_ao_soltar_conta_um_clique() {
  InterpretadorJoystick j = wokwi();
  int cliques = 0;
  uint32_t t = 100;
  bool apertando[] = {true, false, true, false, true, true, true, true};   // repique ao apertar
  for (bool b : apertando) { cliques += ler(j, C, C, t, b, b).clique; t += 5; }
  bool soltando[] = {false, true, false, true, false, false};               // repique ao soltar
  for (bool b : soltando) { cliques += ler(j, C, C, t, b, b).clique; t += 5; }
  cliques += segurar(j, C, C, false, t, t + 200).cliques;
  TEST_ASSERT_EQUAL(1, cliques);
  // depois de DEBOUNCE_MS solto, um clique novo vale
  TEST_ASSERT_TRUE(ler(j, C, C, t + 300, true, true).clique);
}

void test_clique_com_o_loop_travado_nao_se_perde() {
  InterpretadorJoystick j = wokwi();
  // apertou e soltou enquanto o loop estava parado (reconexao): a interrupcao viu o aperto
  ComandoJoystick c = ler(j, C, C, 3100, false, true);
  TEST_ASSERT_TRUE(c.clique);
}

void test_botao_apertado_ao_ligar_nao_clica_ate_soltar() {
  InterpretadorJoystick j(true, false);
  Contagem n = segurar(j, C, C, true, 0, 2000);
  TEST_ASSERT_EQUAL(0, n.cliques);
  segurar(j, C, C, false, 2000, 2100);
  TEST_ASSERT_TRUE(ler(j, C, C, 2100, true, true).clique);
}

void test_com_o_clique_apertado_a_alavanca_nao_navega() {
  InterpretadorJoystick j = wokwi();
  ler(j, C, C, 100, true, true);
  TEST_ASSERT_EQUAL(0, segurar(j, C, BAIXO, true, 105, 1500).direcoes);
}

void test_clique_nunca_vem_junto_com_direcao() {
  InterpretadorJoystick j = wokwi();
  ComandoJoystick c = ler(j, BAIXO, C, 100, true, true);   // aperta ja inclinado para a direita
  TEST_ASSERT_TRUE(c.clique);
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, c.direcao);
}

void test_depois_do_clique_a_alavanca_so_navega_ao_voltar_ao_centro() {
  InterpretadorJoystick j = wokwi();
  ler(j, C, C, 100, true, true);                                   // clique
  // solta com o polegar escorregando para a direita: nao vira "Sim" sozinho
  TEST_ASSERT_EQUAL(0, segurar(j, BAIXO, C, false, 105, 800).direcoes);
  ler(j, C, C, 800);                                               // voltou ao centro
  TEST_ASSERT_EQUAL(Direcao::DIREITA, ler(j, BAIXO, C, 810).direcao);
}

// ---------------- gesto de reinicio (so o build do Wokwi usa) ----------------

void test_clique_e_alavanca_para_baixo_por_5s_pede_reinicio_uma_vez() {
  InterpretadorJoystick j = wokwi();
  ler(j, C, C, 100, true, true);                                   // clique
  Contagem n = segurar(j, C, BAIXO, true, 105, 105 + TEMPO_REINICIO_MS + 2000);
  TEST_ASSERT_EQUAL(1, n.reinicios);
  TEST_ASSERT_EQUAL(0, n.direcoes);
}

void test_reinicio_antes_dos_5s_nao_acontece_e_soltar_recomeca() {
  InterpretadorJoystick j = wokwi();
  ler(j, C, C, 100, true, true);
  TEST_ASSERT_EQUAL(0, segurar(j, C, BAIXO, true, 105, 100 + TEMPO_REINICIO_MS - 100).reinicios);
  uint32_t t = 100 + TEMPO_REINICIO_MS - 100;
  ler(j, C, C, t, true);                                           // a alavanca voltou: recomeca
  TEST_ASSERT_EQUAL(0, segurar(j, C, BAIXO, true, t + 5, t + TEMPO_REINICIO_MS - 100).reinicios);
}

void test_reinicio_nao_dispara_com_o_loop_travado() {
  InterpretadorJoystick j = wokwi();
  ler(j, C, C, 100, true, true);
  ler(j, C, BAIXO, 200, true);                                     // comecou o gesto
  // loop travado por mais de 5 s; nesse tempo a pessoa soltou e apertou de novo
  ComandoJoystick c = ler(j, C, BAIXO, 200 + TEMPO_REINICIO_MS + 100, true, true);
  TEST_ASSERT_FALSE(c.reinicio);
  // e se na volta o botao ja esta solto, tambem nao
  InterpretadorJoystick k = wokwi();
  ler(k, C, C, 100, true, true);
  ler(k, C, BAIXO, 200, true);
  TEST_ASSERT_FALSE(ler(k, C, BAIXO, 200 + TEMPO_REINICIO_MS + 100, false).reinicio);
}

// ---------------- calibracao ----------------

void test_calibrar_usa_o_centro_do_modulo() {
  InterpretadorJoystick j(true, false);
  TEST_ASSERT_TRUE(j.calibrar(1850, 1900));                      // modulo que para fora do meio
  TEST_ASSERT_EQUAL_UINT16(1850, j.centroX());
  TEST_ASSERT_EQUAL_UINT16(1900, j.centroY());
  // Contado do centro teorico (2048) isto passaria do limiar para baixo; do centro do modulo, nao
  TEST_ASSERT_EQUAL(Direcao::NENHUMA, ler(j, 1850, 1900 - JOY_LIMIAR_ATIVA + 50, 0).direcao);
  // e isto, que do centro teorico ficaria na zona morta, ja e CIMA a partir do centro do modulo
  ler(j, 1850, 1900, 10);
  TEST_ASSERT_EQUAL(Direcao::CIMA, ler(j, 1850, 1900 + JOY_LIMIAR_ATIVA + 50, 20).direcao);
}

void test_calibrar_recusa_alavanca_mexida_ao_ligar() {
  InterpretadorJoystick j(true, false);
  TEST_ASSERT_FALSE(j.calibrar(C, ALTO));
  TEST_ASSERT_EQUAL_UINT16(C, j.centroY());
  TEST_ASSERT_EQUAL_UINT16(C, j.centroX());
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_parado_no_centro_nao_gera_nada);
  RUN_TEST(test_inclinacao_dentro_da_zona_morta_nao_move);
  RUN_TEST(test_quatro_direcoes_no_sentido_do_wokwi);
  RUN_TEST(test_sentido_padrao_e_o_da_placa_fisica);
  RUN_TEST(test_um_toque_por_inclinacao_ate_voltar_ao_centro);
  RUN_TEST(test_histerese_ruido_perto_do_limiar_nao_repete_o_toque);
  RUN_TEST(test_diagonal_vale_o_eixo_mais_inclinado);
  RUN_TEST(test_segurar_para_baixo_repete_e_marca_a_repeticao);
  RUN_TEST(test_segurar_para_o_lado_nao_repete);
  RUN_TEST(test_clique_vale_ao_apertar_uma_vez);
  RUN_TEST(test_segurar_o_clique_muito_tempo_nao_perde_o_clique_nem_reinicia);
  RUN_TEST(test_repique_ao_apertar_e_ao_soltar_conta_um_clique);
  RUN_TEST(test_clique_com_o_loop_travado_nao_se_perde);
  RUN_TEST(test_botao_apertado_ao_ligar_nao_clica_ate_soltar);
  RUN_TEST(test_com_o_clique_apertado_a_alavanca_nao_navega);
  RUN_TEST(test_clique_nunca_vem_junto_com_direcao);
  RUN_TEST(test_depois_do_clique_a_alavanca_so_navega_ao_voltar_ao_centro);
  RUN_TEST(test_clique_e_alavanca_para_baixo_por_5s_pede_reinicio_uma_vez);
  RUN_TEST(test_reinicio_antes_dos_5s_nao_acontece_e_soltar_recomeca);
  RUN_TEST(test_reinicio_nao_dispara_com_o_loop_travado);
  RUN_TEST(test_calibrar_usa_o_centro_do_modulo);
  RUN_TEST(test_calibrar_recusa_alavanca_mexida_ao_ligar);
  return UNITY_END();
}
