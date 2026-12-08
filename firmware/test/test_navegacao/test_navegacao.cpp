// Testes do dominio/ (Navegacao + catalogo). Rodam no PC: pio test -e native
#include <unity.h>
#include "dominio/Navegacao.h"
#include "config/Config.h"

void setUp() {}
void tearDown() {}

void test_menu_principal_tem_6_itens_e_7_com_chamado_ativo() {
  Navegacao n;
  TEST_ASSERT_EQUAL_UINT8(6, n.qtdItens(false));
  TEST_ASSERT_EQUAL_UINT8(7, n.qtdItens(true));
}

void test_com_chamado_ativo_primeiro_item_e_ver_chamado() {
  Navegacao n;
  TEST_ASSERT_EQUAL(VER_CHAMADO, n.itemEm(0, true).tipo);
  TEST_ASSERT_EQUAL_STRING("Ar-condicionado", n.itemEm(1, true).texto);
  TEST_ASSERT_EQUAL_STRING("Ar-condicionado", n.itemEm(0, false).texto);
}

void test_mover_para_cima_no_primeiro_vai_para_o_ultimo() {
  Navegacao n;
  n.mover(-1, false);
  TEST_ASSERT_EQUAL_UINT8(5, n.cursor);
  TEST_ASSERT_EQUAL_UINT8(0, n.topo);   // 6 itens cabem nas 6 linhas
}

void test_mover_para_baixo_no_ultimo_volta_ao_primeiro() {
  Navegacao n;
  n.cursor = 5;
  n.mover(+1, false);
  TEST_ASSERT_EQUAL_UINT8(0, n.cursor);
}

void test_rolagem_acompanha_o_cursor_com_lista_maior_que_a_tela() {
  Navegacao n;                 // principal + chamado ativo = 7 itens > 6 linhas
  for (int i = 0; i < 6; i++) n.mover(+1, true);
  TEST_ASSERT_EQUAL_UINT8(6, n.cursor);
  TEST_ASSERT_EQUAL_UINT8(1, n.topo);
  n.mover(+1, true);           // volta ao inicio
  TEST_ASSERT_EQUAL_UINT8(0, n.cursor);
  TEST_ASSERT_EQUAL_UINT8(0, n.topo);
}

void test_entrar_e_voltar_de_submenu_restaura_o_cursor() {
  Navegacao n;
  n.cursor = 2;                // Manutencao
  const Item& it = n.itemSelecionado(false);
  TEST_ASSERT_EQUAL(SUBMENU, it.tipo);
  n.entrar(it.destino);
  TEST_ASSERT_EQUAL_UINT8(MENU_MANUT, n.menuAtual);
  TEST_ASSERT_EQUAL_UINT8(0, n.cursor);
  n.voltar();
  TEST_ASSERT_EQUAL_UINT8(MENU_PRINCIPAL, n.menuAtual);
  TEST_ASSERT_EQUAL_UINT8(2, n.cursor);
}

void test_menu_emergencia_exige_confirmacao() {
  Navegacao n;
  n.entrar(MENU_EMERG);
  TEST_ASSERT_EQUAL_UINT8(2, n.qtdItens(false));
  TEST_ASSERT_TRUE(ehPrioridadeAlta(n.itemEm(0, false)));
  TEST_ASSERT_EQUAL(VOLTAR, n.itemEm(1, false).tipo);
}

void test_reiniciar_zera_a_navegacao() {
  Navegacao n;
  n.entrar(MENU_AR);
  n.mover(+1, false);
  n.reiniciar();
  TEST_ASSERT_EQUAL_UINT8(MENU_PRINCIPAL, n.menuAtual);
  TEST_ASSERT_EQUAL_UINT8(0, n.cursor);
  TEST_ASSERT_EQUAL_UINT8(0, n.topo);
}

void test_todo_pedido_do_catalogo_tem_codigo_e_descricao() {
  for (uint8_t m = 0; m < 4; m++)
    for (uint8_t i = 0; i < MENUS[m].n; i++) {
      const Item& it = MENUS[m].itens[i];
      if (it.tipo != PEDIDO) continue;
      TEST_ASSERT_TRUE(strlen(it.codigo) > 0);
      TEST_ASSERT_TRUE(strlen(it.descricao) > 0);
    }
}

// O contrato MQTT: codigo, descricao e prioridade de cada pedido vao no JSON do chamado e nao
// mudam com o texto da tela (que ganhou acentos). Se este teste falhar, o painel da seguranca
// deixa de reconhecer o pedido: combine a mudanca com o autor do firmware antes.
void test_catalogo_mantem_o_contrato_mqtt() {
  struct Esperado { const char* codigo; const char* descricao; const char* prioridade; };
  static const Esperado ESPERADOS[] = {
    {"apoio", "Apoio da seguranca", "normal"},       {"limpeza", "Limpeza da sala", "normal"},
    {"ti", "Internet / TI", "normal"},               {"ar_ligar", "Ar-cond.: ligar", "normal"},
    {"ar_desligar", "Ar-cond.: desligar", "normal"}, {"ar_mais_frio", "Ar-cond.: mais frio", "normal"},
    {"ar_menos_frio", "Ar-cond.: menos frio", "normal"},
    {"manut_luz", "Manut.: iluminacao", "normal"},   {"manut_projetor", "Manut.: projetor/TV", "normal"},
    {"manut_energia", "Manut.: tomada", "normal"},   {"manut_porta", "Manut.: porta", "normal"},
    {"manut_outro", "Manut.: outro", "normal"},      {"emergencia", "EMERGENCIA", "alta"},
  };
  uint8_t pedidos = 0;
  for (uint8_t m = 0; m < 4; m++)
    for (uint8_t i = 0; i < MENUS[m].n; i++)
      if (MENUS[m].itens[i].tipo == PEDIDO) pedidos++;
  TEST_ASSERT_EQUAL_UINT8(sizeof(ESPERADOS) / sizeof(ESPERADOS[0]), pedidos);
  for (const Esperado& e : ESPERADOS) {
    const Item* it = buscarPedido(e.codigo);
    TEST_ASSERT_NOT_NULL_MESSAGE(it, e.codigo);
    TEST_ASSERT_EQUAL_STRING(e.descricao, it->descricao);
    TEST_ASSERT_EQUAL_STRING(e.prioridade, it->prioridade);
  }
}

void test_todo_pedido_tem_rotulo_com_acento_para_a_tela() {
  for (uint8_t m = 0; m < 4; m++)
    for (uint8_t i = 0; i < MENUS[m].n; i++) {
      const Item& it = MENUS[m].itens[i];
      if (it.tipo != PEDIDO) continue;
      TEST_ASSERT_NOT_NULL_MESSAGE(it.rotulo, it.codigo);
      TEST_ASSERT_EQUAL_STRING(it.rotulo, rotuloDe(it));
    }
  Item semRotulo = {"x", PEDIDO, 0, "x", "Descricao", "normal"};
  TEST_ASSERT_EQUAL_STRING("Descricao", rotuloDe(semRotulo));
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_menu_principal_tem_6_itens_e_7_com_chamado_ativo);
  RUN_TEST(test_com_chamado_ativo_primeiro_item_e_ver_chamado);
  RUN_TEST(test_mover_para_cima_no_primeiro_vai_para_o_ultimo);
  RUN_TEST(test_mover_para_baixo_no_ultimo_volta_ao_primeiro);
  RUN_TEST(test_rolagem_acompanha_o_cursor_com_lista_maior_que_a_tela);
  RUN_TEST(test_entrar_e_voltar_de_submenu_restaura_o_cursor);
  RUN_TEST(test_menu_emergencia_exige_confirmacao);
  RUN_TEST(test_reiniciar_zera_a_navegacao);
  RUN_TEST(test_todo_pedido_do_catalogo_tem_codigo_e_descricao);
  RUN_TEST(test_catalogo_mantem_o_contrato_mqtt);
  RUN_TEST(test_todo_pedido_tem_rotulo_com_acento_para_a_tela);
  return UNITY_END();
}
