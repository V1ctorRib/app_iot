// Testes do MenuController: pergunta antes de trocar o pedido (D5) e tela ao religar com chamado
// retomado da flash (D2). Rodam no PC: pio test -e native
#include <unity.h>
#include <string.h>
#include "aplicacao/ChamadoService.h"
#include "aplicacao/MenuController.h"
#include "config/Config.h"
#include "PortasFalsas.h"

struct FakeTela : ITela {
  int confirmacoes = 0, status = 0, menus = 0, mensagens = 0;
  TipoAviso ultimoAviso = TipoAviso::INFO;
  uint8_t cursorConfirma = 0xFF;
  const char* novoPedido = nullptr;
  void iniciar() override {}
  void desenharMenu(const ContextoTela&) override { menus++; }
  void desenharListaMenu(const ContextoTela&) override {}
  void desenharLinhaMenu(const ContextoTela&, uint8_t) override {}
  void desenharStatus(const ContextoTela&) override { status++; }
  void desenharBotoesStatus(const ContextoTela&) override {}
  void desenharConfirmacao(const ContextoTela&, const Item& novo, uint8_t cursor, bool) override {
    confirmacoes++;
    cursorConfirma = cursor;
    novoPedido = novo.codigo;
  }
  void mensagem(TipoAviso t, const char*, const char*) override {
    mensagens++;
    ultimoAviso = t;
  }
  void atualizarIconeRede() override {}
};

static FakeMensageria    msg;
static FakeRelogio       rel;
static FakePersistencia  mem;
static FakeConectividade conn;
static FakeTela          tela;

#define NOVO_MENU() \
  msg = FakeMensageria(); rel = FakeRelogio(); mem = FakePersistencia(); tela = FakeTela(); \
  ChamadoService s(msg, rel, mem); \
  MenuController m(s, tela, rel, conn); \
  s.definirEventos(&m); m.iniciar()

// Passa o tempo de uma mensagem temporaria (qualquer botao so a fecharia).
static void esperar() { rel.t += TEMPO_MSG_MS + 100; }

// Leva o cursor do menu principal ate a linha e aperta OK.
static void escolher(MenuController& m, uint8_t linha) {
  esperar();
  for (uint8_t i = 0; i < linha; i++) m.aoMover(+1);
  m.aoSelecionar();
}

// Menu principal sem chamado: 0 Ar >, 1 Apoio, 2 Manut >, 3 Limpeza, 4 TI, 5 Emergencia >
// Com chamado ativo entra "Ver meu chamado" no topo e tudo desce uma linha.
static void pedirLimpezaEVoltarAoMenu(MenuController& m) {
  escolher(m, 3);                       // Limpeza
  esperar();
  m.aoSelecionar();                     // na tela de status, "Menu" ja vem selecionado
}

void setUp() {}
void tearDown() {}

void test_pedido_diferente_com_chamado_ativo_pergunta_antes_de_trocar() {
  NOVO_MENU();
  pedirLimpezaEVoltarAoMenu(m);
  TEST_ASSERT_EQUAL(MenuController::TELA_MENU, m.tela());
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);

  escolher(m, 2);                       // Apoio (linha 2 com "Ver meu chamado" no topo)
  TEST_ASSERT_EQUAL(MenuController::TELA_CONFIRMA, m.tela());
  TEST_ASSERT_EQUAL_STRING("apoio", tela.novoPedido);
  TEST_ASSERT_EQUAL_UINT8(0, tela.cursorConfirma);   // comeca no "Nao"
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
}

void test_nao_mantem_o_pedido_atual() {
  NOVO_MENU();
  pedirLimpezaEVoltarAoMenu(m);
  escolher(m, 2);
  m.aoSelecionar();                     // "Nao"
  TEST_ASSERT_EQUAL(MenuController::TELA_MENU, m.tela());
  TEST_ASSERT_EQUAL_STRING("limpeza", s.pedidoAtual()->codigo);
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
}

void test_sim_cancela_o_atual_e_envia_o_novo() {
  NOVO_MENU();
  pedirLimpezaEVoltarAoMenu(m);
  escolher(m, 2);
  m.aoMover(+1);                        // "Sim"
  TEST_ASSERT_EQUAL_UINT8(1, tela.cursorConfirma);
  m.aoSelecionar();
  TEST_ASSERT_EQUAL_STRING("CXC", msg.sequencia);
  TEST_ASSERT_EQUAL_STRING("apoio", s.pedidoAtual()->codigo);
  TEST_ASSERT_EQUAL(AGUARDANDO, s.estado());
  TEST_ASSERT_EQUAL(MenuController::TELA_STATUS, m.tela());
}

void test_emergencia_nao_pergunta() {
  NOVO_MENU();
  pedirLimpezaEVoltarAoMenu(m);
  escolher(m, 6);                       // "Emergência"
  m.aoSelecionar();                     // "Sim, enviar agora"
  TEST_ASSERT_EQUAL_INT(0, tela.confirmacoes);
  TEST_ASSERT_EQUAL_INT(2, msg.chamados);
  TEST_ASSERT_EQUAL_STRING("emergencia", msg.ultimoCodigo);
}

void test_pedido_enviado_avisa_com_sucesso_e_emergencia_com_urgente() {
  NOVO_MENU();
  escolher(m, 3);                       // Limpeza
  TEST_ASSERT_EQUAL_INT(1, tela.mensagens);
  TEST_ASSERT_TRUE(tela.ultimoAviso == TipoAviso::SUCESSO);
  esperar();
  m.aoSelecionar();                     // "Menu"
  escolher(m, 6);                       // "Emergência" (com "Ver meu chamado" no topo)
  m.aoSelecionar();                     // "Sim, enviar agora"
  TEST_ASSERT_EQUAL_STRING("emergencia", msg.ultimoCodigo);
  TEST_ASSERT_TRUE(tela.ultimoAviso == TipoAviso::URGENTE);
}

void test_inatividade_na_pergunta_volta_ao_menu_sem_trocar() {
  NOVO_MENU();
  pedirLimpezaEVoltarAoMenu(m);
  escolher(m, 2);
  rel.t += INATIVIDADE_MS + 1;
  m.atualizar();
  TEST_ASSERT_EQUAL(MenuController::TELA_MENU, m.tela());
  TEST_ASSERT_EQUAL_UINT8(0, m.navegacao().cursor);
  TEST_ASSERT_EQUAL_STRING("limpeza", s.pedidoAtual()->codigo);
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
}

void test_resposta_com_a_pergunta_aberta_fecha_a_pergunta_sem_trocar() {
  NOVO_MENU();
  pedirLimpezaEVoltarAoMenu(m);
  escolher(m, 2);
  TEST_ASSERT_EQUAL(MenuController::TELA_CONFIRMA, m.tela());
  s.aoRespostaSeguranca("a_caminho");
  TEST_ASSERT_EQUAL(MenuController::TELA_STATUS, m.tela());
  m.aoSelecionar();                     // um OK depois nao confirma a troca que nao esta mais na tela
  TEST_ASSERT_EQUAL_STRING("limpeza", s.pedidoAtual()->codigo);
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
  TEST_ASSERT_EQUAL(A_CAMINHO, s.estado());
}

void test_ao_religar_com_chamado_salvo_mostra_o_andamento() {
  msg = FakeMensageria(); rel = FakeRelogio(); mem = FakePersistencia(); tela = FakeTela();
  mem.temChamado = true;
  strncpy(mem.chamado.codigo, "limpeza", sizeof(mem.chamado.codigo));
  strncpy(mem.chamado.id, "sala-03-7-100", sizeof(mem.chamado.id));
  mem.chamado.versao = VERSAO_MEMORIA;
  mem.chamado.tentativas = 1;
  mem.chamado.estado = AGUARDANDO;

  ChamadoService s(msg, rel, mem);
  MenuController m(s, tela, rel, conn);
  s.definirEventos(&m);
  s.restaurar();
  m.iniciar();
  TEST_ASSERT_EQUAL(MenuController::TELA_STATUS, m.tela());
  TEST_ASSERT_EQUAL_INT(1, tela.status);
  TEST_ASSERT_EQUAL_INT(0, tela.menus);
}

// ---- lados do joystick (aoLado) ----

void test_direita_entra_no_submenu_e_esquerda_volta_para_onde_estava() {
  NOVO_MENU();
  esperar();
  m.aoMover(+1);
  m.aoMover(+1);                        // cursor em "Manutencao  >" (linha 2)
  m.aoLado(+1);
  TEST_ASSERT_EQUAL_UINT8(MENU_MANUT, m.navegacao().menuAtual);
  TEST_ASSERT_EQUAL_UINT8(0, m.navegacao().cursor);
  m.aoLado(-1);
  TEST_ASSERT_EQUAL_UINT8(MENU_PRINCIPAL, m.navegacao().menuAtual);
  TEST_ASSERT_EQUAL_UINT8(2, m.navegacao().cursor);
}

void test_direita_num_pedido_nao_envia_nada() {
  NOVO_MENU();
  esperar();
  m.aoMover(+1);                        // "Apoio": pedido, nao submenu
  m.aoLado(+1);
  m.aoLado(-1);                         // no menu principal a esquerda nao faz nada
  TEST_ASSERT_EQUAL(MenuController::TELA_MENU, m.tela());
  TEST_ASSERT_EQUAL_UINT8(MENU_PRINCIPAL, m.navegacao().menuAtual);
  TEST_ASSERT_EQUAL_UINT8(1, m.navegacao().cursor);
  TEST_ASSERT_EQUAL_INT(0, msg.chamados);
}

void test_lados_escolhem_nao_e_sim_na_pergunta() {
  NOVO_MENU();
  pedirLimpezaEVoltarAoMenu(m);
  escolher(m, 2);                       // pergunta "Trocar o pedido?", no "Nao"
  m.aoLado(+1);
  TEST_ASSERT_EQUAL_UINT8(1, tela.cursorConfirma);
  m.aoLado(+1);                         // ja no "Sim": continua no "Sim" (nao alterna)
  TEST_ASSERT_EQUAL_UINT8(1, tela.cursorConfirma);
  m.aoLado(-1);
  TEST_ASSERT_EQUAL_UINT8(0, tela.cursorConfirma);
  m.aoSelecionar();                     // "Nao"
  TEST_ASSERT_EQUAL_STRING("limpeza", s.pedidoAtual()->codigo);
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
}

void test_esquerda_no_andamento_escolhe_cancelar() {
  NOVO_MENU();
  escolher(m, 3);                       // Limpeza: tela de andamento, no "Menu"
  esperar();
  m.aoLado(+1);                         // ja no "Menu": nada muda
  m.aoLado(-1);                         // "Cancelar"
  m.aoSelecionar();
  TEST_ASSERT_EQUAL_INT(1, msg.cancelamentos);
}

void test_lado_com_mensagem_na_tela_so_fecha_a_mensagem() {
  NOVO_MENU();
  escolher(m, 3);                       // Limpeza: "Pedido enviado" na tela, cursor no "Menu"
  m.aoLado(-1);                         // fecha a mensagem e nao vai para "Cancelar"
  m.aoSelecionar();                     // "Menu"
  TEST_ASSERT_EQUAL(MenuController::TELA_MENU, m.tela());
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
}

void test_lado_na_tela_de_atendido_nao_faz_nada() {
  NOVO_MENU();
  escolher(m, 3);
  s.aoRespostaSeguranca("concluido");
  esperar();
  m.aoLado(-1);                         // atendido: so existe "Voltar ao menu"
  m.aoSelecionar();
  TEST_ASSERT_EQUAL(MenuController::TELA_MENU, m.tela());
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
}

void test_segurar_para_baixo_nao_alterna_nao_e_sim_mas_rola_o_menu() {
  NOVO_MENU();
  pedirLimpezaEVoltarAoMenu(m);
  escolher(m, 2);                       // pergunta, no "Nao"
  for (int i = 0; i < 5; i++) m.aoMover(+1, true);   // repeticoes de quem segura a alavanca
  TEST_ASSERT_EQUAL_UINT8(0, tela.cursorConfirma);
  m.aoSelecionar();                     // continua "Nao"
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
  // no menu, a repeticao rola a lista
  m.aoMover(+1, true);
  m.aoMover(+1, true);
  TEST_ASSERT_EQUAL_UINT8(4, m.navegacao().cursor);
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_pedido_diferente_com_chamado_ativo_pergunta_antes_de_trocar);
  RUN_TEST(test_nao_mantem_o_pedido_atual);
  RUN_TEST(test_sim_cancela_o_atual_e_envia_o_novo);
  RUN_TEST(test_emergencia_nao_pergunta);
  RUN_TEST(test_inatividade_na_pergunta_volta_ao_menu_sem_trocar);
  RUN_TEST(test_resposta_com_a_pergunta_aberta_fecha_a_pergunta_sem_trocar);
  RUN_TEST(test_ao_religar_com_chamado_salvo_mostra_o_andamento);
  RUN_TEST(test_direita_entra_no_submenu_e_esquerda_volta_para_onde_estava);
  RUN_TEST(test_lado_com_mensagem_na_tela_so_fecha_a_mensagem);
  RUN_TEST(test_pedido_enviado_avisa_com_sucesso_e_emergencia_com_urgente);
  RUN_TEST(test_lado_na_tela_de_atendido_nao_faz_nada);
  RUN_TEST(test_segurar_para_baixo_nao_alterna_nao_e_sim_mas_rola_o_menu);
  RUN_TEST(test_direita_num_pedido_nao_envia_nada);
  RUN_TEST(test_lados_escolhem_nao_e_sim_na_pergunta);
  RUN_TEST(test_esquerda_no_andamento_escolhe_cancelar);
  return UNITY_END();
}
