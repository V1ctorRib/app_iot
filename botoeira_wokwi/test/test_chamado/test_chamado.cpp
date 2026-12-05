// Testes do ChamadoService com portas falsas (sem rede, sem tela). Rodam no PC: pio test -e native
#include <unity.h>
#include <string.h>
#include "aplicacao/ChamadoService.h"
#include "config/Config.h"

// ---------------- portas falsas ----------------
struct FakeMensageria : IMensageria {
  bool online = true;
  bool aceita = true;
  int chamados = 0, cancelamentos = 0;
  uint8_t ultimaTentativa = 0;
  char ultimoCodigo[32] = "";
  char ultimoEstado[16] = "";
  bool conectado() override { return online; }
  bool publicarChamado(const DadosChamado& d) override {
    if (!aceita) return false;
    chamados++;
    ultimaTentativa = d.tentativa;
    strncpy(ultimoCodigo, d.codigo, sizeof(ultimoCodigo) - 1);
    return true;
  }
  void publicarCancelamento(const DadosCancelamento&) override { cancelamentos++; }
  void publicarEstado(const char* e) override { strncpy(ultimoEstado, e, sizeof(ultimoEstado) - 1); }
};

struct FakeRelogio : IRelogio {
  uint32_t t = 100000;      // longe do anti-spam inicial
  uint32_t agoraMs() override { return t; }
  void hora(char* b, size_t n) override { strncpy(b, "12:00:00", n); }
};

struct FakeSom : ISom {
  int bipes = 0;
  void bipe(int, int) override { bipes++; }
};

struct FakeEventos : IChamadoEventos {
  int mudancas = 0, mensagens = 0, voltouMenu = 0;
  bool ultimoPendente = false;
  char ultimaMsg[40] = "";
  void aoMudarEstado(bool) override { mudancas++; }
  void aoRedesenhar() override {}
  void aoMensagem(const char* l1, const char*) override { mensagens++; strncpy(ultimaMsg, l1, sizeof(ultimaMsg) - 1); }
  void aoMostrarStatus(bool) override {}
  void aoPrepararEnvio() override {}
  void aoEnvioConcluido(bool pendente, bool) override { ultimoPendente = pendente; }
  void aoVoltarMenuInicial() override { voltouMenu++; }
  void aoLiberarMensagem() override {}
};

static FakeMensageria msg;
static FakeRelogio    rel;
static FakeSom        som;
static FakeEventos    ev;

static const Item LIGAR_AR  = {"Ligar", PEDIDO, 0, "ar_ligar",   "Ar-cond.: ligar", "normal"};
static const Item LIMPEZA   = {"Limpeza", PEDIDO, 0, "limpeza",  "Limpeza da sala", "normal"};
static const Item EMERGENCIA = {"SIM", PEDIDO, 0, "emergencia",  "EMERGENCIA",      "alta"};

#define NOVO_SERVICO() \
  msg = FakeMensageria(); rel = FakeRelogio(); som = FakeSom(); ev = FakeEventos(); \
  ChamadoService s(msg, rel, som); s.definirEventos(&ev)

void setUp() {}
void tearDown() {}

void test_iniciar_publica_chamado_e_fica_aguardando() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  TEST_ASSERT_EQUAL(AGUARDANDO, s.estado());
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
  TEST_ASSERT_EQUAL_STRING("ar_ligar", msg.ultimoCodigo);
  TEST_ASSERT_EQUAL_UINT8(1, msg.ultimaTentativa);
  TEST_ASSERT_EQUAL_STRING("aguardando", msg.ultimoEstado);
  TEST_ASSERT_FALSE(ev.ultimoPendente);
  TEST_ASSERT_TRUE(s.ativo());
}

void test_anti_spam_bloqueia_segundo_pedido_em_menos_de_2s() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  rel.t += 500;
  s.iniciar(LIMPEZA);
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
  TEST_ASSERT_EQUAL_STRING("  Aguarde um pouco", ev.ultimaMsg);
}

void test_mesmo_pedido_ja_enviado_nao_duplica() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  rel.t += 5000;
  s.iniciar(LIGAR_AR);
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
  TEST_ASSERT_EQUAL_STRING("  Pedido ja enviado", ev.ultimaMsg);
}

void test_emergencia_ignora_anti_spam_e_duplicidade() {
  NOVO_SERVICO();
  s.iniciar(EMERGENCIA);
  s.iniciar(EMERGENCIA);
  TEST_ASSERT_EQUAL_INT(2, msg.chamados);
  TEST_ASSERT_TRUE(s.urgente());
}

void test_resposta_a_caminho_e_concluido_avancam_o_estado() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  s.aoRespostaSeguranca("a_caminho");
  TEST_ASSERT_EQUAL(A_CAMINHO, s.estado());
  s.aoRespostaSeguranca("concluido");
  TEST_ASSERT_EQUAL(ATENDIDO, s.estado());
  TEST_ASSERT_FALSE(s.ativo());
}

void test_resposta_sem_chamado_e_ignorada() {
  NOVO_SERVICO();
  s.aoRespostaSeguranca("a_caminho");
  TEST_ASSERT_EQUAL(OCIOSO, s.estado());
}

void test_resposta_desconhecida_e_ignorada() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  s.aoRespostaSeguranca("bla");
  TEST_ASSERT_EQUAL(AGUARDANDO, s.estado());
}

void test_cancelar_publica_cancelamento_e_volta_a_ocioso() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  s.cancelar();
  TEST_ASSERT_EQUAL_INT(1, msg.cancelamentos);
  TEST_ASSERT_EQUAL(OCIOSO, s.estado());
  TEST_ASSERT_NULL(s.pedidoAtual());
  TEST_ASSERT_EQUAL_INT(1, ev.voltouMenu);
}

void test_sem_rede_guarda_na_fila_e_envia_ao_reconectar() {
  NOVO_SERVICO();
  msg.online = false;
  s.iniciar(LIGAR_AR);
  TEST_ASSERT_TRUE(s.envioPendente());
  TEST_ASSERT_EQUAL_INT(0, msg.chamados);
  TEST_ASSERT_TRUE(ev.ultimoPendente);

  msg.online = true;
  s.aoBrokerConectado();
  TEST_ASSERT_FALSE(s.envioPendente());
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
  TEST_ASSERT_EQUAL_UINT8(1, msg.ultimaTentativa);
}

void test_reenvia_apos_30s_ate_3_tentativas() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  for (int i = 0; i < 5; i++) {
    rel.t += TEMPO_REENVIO_MS + 1;
    s.atualizar();
  }
  TEST_ASSERT_EQUAL_INT(MAX_TENTATIVAS, msg.chamados);
  TEST_ASSERT_EQUAL_UINT8(MAX_TENTATIVAS, s.tentativas());
}

void test_nao_reenvia_antes_de_30s() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  rel.t += TEMPO_REENVIO_MS - 1000;
  s.atualizar();
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
}

void test_depois_de_atendido_volta_a_ocioso_apos_8s() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  s.aoRespostaSeguranca("a_caminho");
  s.aoRespostaSeguranca("concluido");
  rel.t += TEMPO_ATENDIDO_MS - 100;
  s.atualizar();
  TEST_ASSERT_EQUAL(ATENDIDO, s.estado());
  rel.t += 200;
  s.atualizar();
  TEST_ASSERT_EQUAL(OCIOSO, s.estado());
  TEST_ASSERT_NULL(s.pedidoAtual());
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_iniciar_publica_chamado_e_fica_aguardando);
  RUN_TEST(test_anti_spam_bloqueia_segundo_pedido_em_menos_de_2s);
  RUN_TEST(test_mesmo_pedido_ja_enviado_nao_duplica);
  RUN_TEST(test_emergencia_ignora_anti_spam_e_duplicidade);
  RUN_TEST(test_resposta_a_caminho_e_concluido_avancam_o_estado);
  RUN_TEST(test_resposta_sem_chamado_e_ignorada);
  RUN_TEST(test_resposta_desconhecida_e_ignorada);
  RUN_TEST(test_cancelar_publica_cancelamento_e_volta_a_ocioso);
  RUN_TEST(test_sem_rede_guarda_na_fila_e_envia_ao_reconectar);
  RUN_TEST(test_reenvia_apos_30s_ate_3_tentativas);
  RUN_TEST(test_nao_reenvia_antes_de_30s);
  RUN_TEST(test_depois_de_atendido_volta_a_ocioso_apos_8s);
  return UNITY_END();
}
