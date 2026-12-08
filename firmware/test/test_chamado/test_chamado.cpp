// Testes do ChamadoService com portas falsas (sem rede, sem tela). Rodam no PC: pio test -e native
#include <unity.h>
#include <string.h>
#include "aplicacao/ChamadoService.h"
#include "config/Config.h"
#include "PortasFalsas.h"

// ---------------- portas falsas ----------------
// (mensageria, relogio e flash ficam em test/fakes/PortasFalsas.h)
struct FakeEventos : IChamadoEventos {
  int mudancas = 0, mensagens = 0, voltouMenu = 0;
  bool ultimoPendente = false;
  char ultimaMsg[40] = "";
  TipoAviso ultimoTipo = TipoAviso::INFO;
  void aoMudarEstado(bool) override { mudancas++; }
  void aoRedesenhar() override {}
  void aoMensagem(TipoAviso t, const char* l1, const char*) override {
    mensagens++;
    ultimoTipo = t;
    strncpy(ultimaMsg, l1, sizeof(ultimaMsg) - 1);
  }
  void aoMostrarStatus(bool) override {}
  void aoPrepararEnvio() override {}
  void aoEnvioConcluido(bool pendente, bool) override { ultimoPendente = pendente; }
  void aoVoltarMenuInicial() override { voltouMenu++; }
  void aoLiberarMensagem() override {}
};

static FakeMensageria msg;
static FakeRelogio    rel;
static FakeEventos    ev;
static FakePersistencia mem;

static const Item LIGAR_AR  = {"Ligar", PEDIDO, 0, "ar_ligar",   "Ar-cond.: ligar", "normal"};
static const Item LIMPEZA   = {"Limpeza", PEDIDO, 0, "limpeza",  "Limpeza da sala", "normal"};
static const Item EMERGENCIA = {"SIM", PEDIDO, 0, "emergencia",  "EMERGENCIA",      "alta"};

#define NOVO_SERVICO() \
  msg = FakeMensageria(); rel = FakeRelogio(); ev = FakeEventos(); mem = FakePersistencia(); \
  ChamadoService s(msg, rel, mem); s.definirEventos(&ev)

// Simula o reinicio da placa: um ChamadoService novo, com a mesma "flash" (mem) e a rede caida
// ate o broker conectar de novo.
#define REINICIAR(nome) \
  msg = FakeMensageria(); msg.online = false; ev = FakeEventos(); \
  ChamadoService nome(msg, rel, mem); nome.definirEventos(&ev); nome.restaurar(); \
  msg.online = true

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
  TEST_ASSERT_EQUAL_STRING("Aguarde um pouco", ev.ultimaMsg);
  TEST_ASSERT_TRUE(ev.ultimoTipo == TipoAviso::ATENCAO);
}

void test_mesmo_pedido_ja_enviado_nao_duplica() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  rel.t += 5000;
  s.iniciar(LIGAR_AR);
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
  TEST_ASSERT_EQUAL_STRING("Pedido já enviado", ev.ultimaMsg);
  TEST_ASSERT_TRUE(ev.ultimoTipo == TipoAviso::INFO);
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

void test_reenvia_a_cada_30s_nas_primeiras_tentativas() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  for (int i = 0; i < 5; i++) {      // depois da 3a, o proximo reenvio so sai em 2 min
    rel.t += TEMPO_REENVIO_MS + 1;
    s.atualizar();
  }
  TEST_ASSERT_EQUAL_INT(MAX_TENTATIVAS, msg.chamados);
  TEST_ASSERT_EQUAL_UINT8(MAX_TENTATIVAS, s.tentativas());
}

// D3: sem resposta, nunca desiste; so espera mais entre um envio e outro.
void test_depois_das_tentativas_rapidas_continua_reenviando_a_cada_2min() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  for (int i = 1; i < MAX_TENTATIVAS; i++) { rel.t += TEMPO_REENVIO_MS + 1; s.atualizar(); }
  TEST_ASSERT_EQUAL_INT(MAX_TENTATIVAS, msg.chamados);

  rel.t += TEMPO_REENVIO_LONGO_MS - 1000;
  s.atualizar();
  TEST_ASSERT_EQUAL_INT(MAX_TENTATIVAS, msg.chamados);
  rel.t += 2000;
  s.atualizar();
  TEST_ASSERT_EQUAL_INT(MAX_TENTATIVAS + 1, msg.chamados);
  rel.t += TEMPO_REENVIO_LONGO_MS + 1;
  s.atualizar();
  TEST_ASSERT_EQUAL_INT(MAX_TENTATIVAS + 2, msg.chamados);
  TEST_ASSERT_EQUAL_STRING("aguardando", msg.ultimoEstado);
}

void test_numero_da_tentativa_para_em_99() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  for (int i = 0; i < 150; i++) { rel.t += TEMPO_REENVIO_LONGO_MS + 1; s.atualizar(); }
  TEST_ASSERT_EQUAL_INT(151, msg.chamados);
  TEST_ASSERT_EQUAL_UINT8(TENTATIVAS_TETO, s.tentativas());
  TEST_ASSERT_EQUAL_UINT8(TENTATIVAS_TETO, msg.ultimaTentativa);
}

void test_mesmo_pedido_depois_das_tentativas_rapidas_continua_sem_duplicar() {
  NOVO_SERVICO();
  s.iniciar(LIGAR_AR);
  for (int i = 1; i < MAX_TENTATIVAS; i++) { rel.t += TEMPO_REENVIO_MS + 1; s.atualizar(); }
  char id[40];
  strncpy(id, s.idAtual(), sizeof(id));
  rel.t += 5000;
  s.iniciar(LIGAR_AR);                // antes abria outro chamado aqui
  TEST_ASSERT_EQUAL_INT(MAX_TENTATIVAS, msg.chamados);
  TEST_ASSERT_EQUAL_STRING(id, s.idAtual());
}

// ---------------- chamado na flash (D2) ----------------
void test_chamado_aguardando_volta_da_flash_e_reenvia_o_mesmo_id() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  char id[40];
  strncpy(id, s.idAtual(), sizeof(id));
  TEST_ASSERT_TRUE(mem.temChamado);

  REINICIAR(depois);
  TEST_ASSERT_EQUAL(AGUARDANDO, depois.estado());
  TEST_ASSERT_TRUE(depois.envioPendente());
  TEST_ASSERT_EQUAL_STRING(id, depois.idAtual());
  TEST_ASSERT_EQUAL_STRING("limpeza", depois.pedidoAtual()->codigo);
  TEST_ASSERT_EQUAL_INT(0, msg.chamados);       // so envia quando o broker conectar

  depois.aoBrokerConectado();
  TEST_ASSERT_EQUAL_INT(1, msg.chamados);
  TEST_ASSERT_EQUAL_STRING(id, msg.ultimoId);
  TEST_ASSERT_EQUAL_UINT8(2, msg.ultimaTentativa);   // > 1: o servidor trata como reenvio
}

void test_chamado_a_caminho_volta_da_flash_sem_reenviar() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  s.aoRespostaSeguranca("a_caminho");

  REINICIAR(depois);
  TEST_ASSERT_EQUAL(A_CAMINHO, depois.estado());
  TEST_ASSERT_FALSE(depois.envioPendente());
  depois.aoBrokerConectado();
  rel.t += TEMPO_REENVIO_LONGO_MS * 2;
  depois.atualizar();
  TEST_ASSERT_EQUAL_INT(0, msg.chamados);
  TEST_ASSERT_EQUAL_STRING("a_caminho", msg.ultimoEstado);

  depois.aoRespostaSeguranca("concluido");
  TEST_ASSERT_EQUAL(ATENDIDO, depois.estado());
  TEST_ASSERT_FALSE(mem.temChamado);
}

void test_atendido_e_cancelado_apagam_o_chamado_da_flash() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  s.aoRespostaSeguranca("concluido");
  TEST_ASSERT_FALSE(mem.temChamado);

  rel.t += 5000;
  s.iniciar(LIGAR_AR);
  TEST_ASSERT_TRUE(mem.temChamado);
  s.cancelar();
  TEST_ASSERT_FALSE(mem.temChamado);

  REINICIAR(depois);
  TEST_ASSERT_EQUAL(OCIOSO, depois.estado());
  TEST_ASSERT_NULL(depois.pedidoAtual());
}

void test_gravacao_com_pedido_desconhecido_e_descartada() {
  NOVO_SERVICO();
  mem.temChamado = true;
  strncpy(mem.chamado.codigo, "nao_existe", sizeof(mem.chamado.codigo));
  strncpy(mem.chamado.id, "sala-03-1-100", sizeof(mem.chamado.id));
  mem.chamado.versao = VERSAO_MEMORIA;
  mem.chamado.estado = AGUARDANDO;
  s.restaurar();
  TEST_ASSERT_EQUAL(OCIOSO, s.estado());
  TEST_ASSERT_FALSE(s.envioPendente());
  TEST_ASSERT_FALSE(mem.temChamado);
}

void test_contador_sobrevive_ao_reinicio_e_o_id_nao_repete() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  char id[40];
  strncpy(id, s.idAtual(), sizeof(id));
  s.cancelar();
  TEST_ASSERT_EQUAL_UINT32(1, mem.contador);

  REINICIAR(depois);                 // mesmo segundo do relogio: so o contador diferencia
  depois.iniciar(LIMPEZA);
  TEST_ASSERT_EQUAL_UINT32(2, mem.contador);
  TEST_ASSERT_TRUE(strcmp(id, depois.idAtual()) != 0);
}

// ---------------- troca de pedido (D5) ----------------
void test_substituir_cancela_o_atual_e_abre_o_novo() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  char id[40];
  strncpy(id, s.idAtual(), sizeof(id));
  rel.t += 500;                      // dentro do anti-spam: a confirmacao na tela ja protege
  s.substituir(LIGAR_AR);

  TEST_ASSERT_EQUAL_STRING("CXC", msg.sequencia);
  TEST_ASSERT_EQUAL_STRING(id, msg.ultimoCancelado);
  TEST_ASSERT_EQUAL_STRING("ar_ligar", msg.ultimoCodigo);
  TEST_ASSERT_TRUE(strcmp(id, msg.ultimoId) != 0);
  TEST_ASSERT_EQUAL_UINT8(1, msg.ultimaTentativa);
  TEST_ASSERT_EQUAL(AGUARDANDO, s.estado());
  TEST_ASSERT_EQUAL_STRING("ar_ligar", mem.chamado.codigo);
}

void test_substituir_sem_rede_guarda_o_cancelamento_e_o_novo_e_envia_na_ordem() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  char id[40];
  strncpy(id, s.idAtual(), sizeof(id));
  msg.online = false;
  rel.t += 5000;
  s.substituir(LIGAR_AR);
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
  TEST_ASSERT_TRUE(s.cancelamentoPendente());
  TEST_ASSERT_TRUE(mem.temCancelar);
  TEST_ASSERT_TRUE(s.envioPendente());

  msg.online = true;
  msg.ordem[0] = '\0';
  s.aoBrokerConectado();
  TEST_ASSERT_EQUAL_STRING("XEC", msg.ordem);          // cancelamento, estado, chamado novo
  TEST_ASSERT_EQUAL_STRING(id, msg.ultimoCancelado);
  TEST_ASSERT_EQUAL_STRING("ar_ligar", msg.ultimoCodigo);
  TEST_ASSERT_EQUAL_UINT8(1, msg.ultimaTentativa);
  TEST_ASSERT_FALSE(s.cancelamentoPendente());
  TEST_ASSERT_FALSE(mem.temCancelar);
}

void test_cancelar_sem_rede_envia_o_cancelamento_antes_do_estado_ao_reconectar() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  msg.online = false;
  s.cancelar();
  TEST_ASSERT_EQUAL(OCIOSO, s.estado());
  TEST_ASSERT_TRUE(mem.temCancelar);
  msg.online = true;
  msg.ordem[0] = '\0';
  s.aoBrokerConectado();
  TEST_ASSERT_EQUAL_STRING("XE", msg.ordem);   // o servidor cancela antes de ver o "ocioso"
  TEST_ASSERT_EQUAL_STRING("ocioso", msg.ultimoEstado);
}

// A conexao cai bem na hora do cancelamento: o broker parecia conectado, mas a publicacao falhou.
// O cancelamento nao pode ser dado como entregue: fica na flash e sai primeiro na reconexao.
void test_cancelamento_que_falha_com_a_rede_de_pe_fica_na_fila() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  msg.aceitaCancelamento = false;
  s.cancelar();
  TEST_ASSERT_EQUAL(OCIOSO, s.estado());
  TEST_ASSERT_TRUE(s.cancelamentoPendente());
  TEST_ASSERT_TRUE(mem.temCancelar);
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);

  msg.aceitaCancelamento = true;
  msg.ordem[0] = '\0';
  s.aoBrokerConectado();
  TEST_ASSERT_EQUAL_STRING("XE", msg.ordem);
  TEST_ASSERT_FALSE(s.cancelamentoPendente());
  TEST_ASSERT_FALSE(mem.temCancelar);
}

void test_cancelamento_pendente_sobrevive_ao_reinicio() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  char id[40];
  strncpy(id, s.idAtual(), sizeof(id));
  msg.online = false;
  s.cancelar();

  REINICIAR(depois);
  TEST_ASSERT_TRUE(depois.cancelamentoPendente());
  TEST_ASSERT_EQUAL(OCIOSO, depois.estado());
  depois.aoBrokerConectado();
  TEST_ASSERT_EQUAL_INT(1, msg.cancelamentos);
  TEST_ASSERT_EQUAL_STRING(id, msg.ultimoCancelado);
  TEST_ASSERT_FALSE(mem.temCancelar);
}

// A placa caiu depois de guardar o cancelamento e antes de apagar o chamado: o chamado nao volta.
void test_chamado_ja_cancelado_nao_e_retomado_da_flash() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  ChamadoSalvo antes = mem.chamado;
  msg.online = false;
  s.cancelar();
  mem.chamado = antes;               // simula a queda antes de apagar
  mem.temChamado = true;

  REINICIAR(depois);
  TEST_ASSERT_EQUAL(OCIOSO, depois.estado());
  TEST_ASSERT_FALSE(depois.envioPendente());
  TEST_ASSERT_FALSE(mem.temChamado);
  depois.aoBrokerConectado();
  TEST_ASSERT_EQUAL_STRING("XE", msg.ordem);
  TEST_ASSERT_EQUAL_INT(0, msg.chamados);
}

void test_chamado_que_nunca_saiu_nao_precisa_de_cancelamento() {
  NOVO_SERVICO();
  msg.online = false;
  s.iniciar(LIMPEZA);              // sem rede desde o pedido: o servidor nao conhece
  s.cancelar();
  TEST_ASSERT_FALSE(s.cancelamentoPendente());
  TEST_ASSERT_FALSE(mem.temCancelar);
  msg.online = true;
  s.aoBrokerConectado();
  TEST_ASSERT_EQUAL_INT(0, msg.cancelamentos);
}

// A rede cai no meio do chamado: ao voltar, o mesmo id sai com a tentativa seguinte, e nao com 1.
void test_reconexao_continua_a_contagem_de_tentativas() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  rel.t += TEMPO_REENVIO_MS + 1;
  s.atualizar();
  TEST_ASSERT_EQUAL_UINT8(2, msg.ultimaTentativa);
  msg.online = false;
  rel.t += TEMPO_REENVIO_MS + 1;
  s.atualizar();                       // o reenvio fica na fila
  TEST_ASSERT_TRUE(s.envioPendente());
  msg.online = true;
  s.aoBrokerConectado();
  TEST_ASSERT_EQUAL_UINT8(3, msg.ultimaTentativa);
}

void test_tentativas_lidas_da_flash_tem_teto() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  mem.chamado.tentativas = 200;      // gravacao corrompida ou de outra versao
  REINICIAR(depois);
  TEST_ASSERT_EQUAL_UINT8(TENTATIVAS_TETO, depois.tentativas());
  depois.aoBrokerConectado();
  TEST_ASSERT_EQUAL_UINT8(TENTATIVAS_TETO, msg.ultimaTentativa);
}

void test_gravacao_de_outra_versao_e_descartada() {
  NOVO_SERVICO();
  s.iniciar(LIMPEZA);
  mem.chamado.versao = VERSAO_MEMORIA + 1;
  REINICIAR(depois);
  TEST_ASSERT_EQUAL(OCIOSO, depois.estado());
  TEST_ASSERT_FALSE(mem.temChamado);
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
  RUN_TEST(test_reenvia_a_cada_30s_nas_primeiras_tentativas);
  RUN_TEST(test_depois_das_tentativas_rapidas_continua_reenviando_a_cada_2min);
  RUN_TEST(test_numero_da_tentativa_para_em_99);
  RUN_TEST(test_mesmo_pedido_depois_das_tentativas_rapidas_continua_sem_duplicar);
  RUN_TEST(test_nao_reenvia_antes_de_30s);
  RUN_TEST(test_depois_de_atendido_volta_a_ocioso_apos_8s);
  RUN_TEST(test_chamado_aguardando_volta_da_flash_e_reenvia_o_mesmo_id);
  RUN_TEST(test_chamado_a_caminho_volta_da_flash_sem_reenviar);
  RUN_TEST(test_atendido_e_cancelado_apagam_o_chamado_da_flash);
  RUN_TEST(test_gravacao_com_pedido_desconhecido_e_descartada);
  RUN_TEST(test_contador_sobrevive_ao_reinicio_e_o_id_nao_repete);
  RUN_TEST(test_substituir_cancela_o_atual_e_abre_o_novo);
  RUN_TEST(test_substituir_sem_rede_guarda_o_cancelamento_e_o_novo_e_envia_na_ordem);
  RUN_TEST(test_cancelar_sem_rede_envia_o_cancelamento_antes_do_estado_ao_reconectar);
  RUN_TEST(test_cancelamento_que_falha_com_a_rede_de_pe_fica_na_fila);
  RUN_TEST(test_cancelamento_pendente_sobrevive_ao_reinicio);
  RUN_TEST(test_chamado_ja_cancelado_nao_e_retomado_da_flash);
  RUN_TEST(test_chamado_que_nunca_saiu_nao_precisa_de_cancelamento);
  RUN_TEST(test_reconexao_continua_a_contagem_de_tentativas);
  RUN_TEST(test_tentativas_lidas_da_flash_tem_teto);
  RUN_TEST(test_gravacao_de_outra_versao_e_descartada);
  return UNITY_END();
}
