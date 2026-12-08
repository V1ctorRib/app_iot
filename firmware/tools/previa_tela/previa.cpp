// Previa da tela no PC: desenha cada tela da botoeira com a mesma TelaLvgl da placa e grava PNGs.
//   cd firmware && tools/previa_tela/gerar.sh [pasta de saida]
// Serve para revisar o visual sem placa e sem simulador (e para as capturas dos PRs).
#include <stdio.h>
#include <string.h>
#include <string>
#include "adaptadores/saida/TelaLvgl.h"

static const int L = 240, A = 320;
static uint16_t quadro[L * A];

struct PainelImagem : Painel {
  void iniciar() override { memset(quadro, 0, sizeof(quadro)); }
  void enviar(int16_t x, int16_t y, int16_t w, int16_t h, const uint16_t* px) override {
    for (int j = 0; j < h; j++) memcpy(&quadro[(y + j) * L + x], &px[j * w], w * 2);
  }
};

struct RedeFalsa : IConectividade {
  bool wifi = true, broker = true;
  bool wifiConectado() override { return wifi; }
  bool brokerConectado() override { return broker; }
};

static std::string pasta;
static uint32_t agora = 0;
static uint32_t maiorUso = 0;

static void gravar(TelaLvgl& tela, const char* nome) {
  for (int i = 0; i < 30; i++) tela.atualizar(agora += 20);   // deixa a LVGL terminar o desenho
  tela.desenharAgora();
  std::string caminho = pasta + "/" + nome + ".ppm";
  FILE* f = fopen(caminho.c_str(), "wb");
  fprintf(f, "P6\n%d %d\n255\n", L, A);
  for (int i = 0; i < L * A; i++) {
    uint16_t c = quadro[i];
    uint8_t rgb[3] = {(uint8_t)(((c >> 11) & 0x1F) * 255 / 31), (uint8_t)(((c >> 5) & 0x3F) * 255 / 63),
                      (uint8_t)((c & 0x1F) * 255 / 31)};
    fwrite(rgb, 1, 3, f);
  }
  fclose(f);
  lv_mem_monitor_t mem;
  lv_mem_monitor(&mem);
  uint32_t uso = mem.total_size - mem.free_size;
  if (uso > maiorUso) maiorUso = uso;
  printf("  %s (memoria da LVGL: %u de %u bytes)\n", caminho.c_str(), (unsigned)uso, (unsigned)mem.total_size);
}

int main(int argc, char** argv) {
  pasta = argc > 1 ? argv[1] : ".";
  PainelImagem painel;
  RedeFalsa rede;
  TelaLvgl tela(rede, painel);

  tela.iniciar();
  gravar(tela, "01-abertura");

  Navegacao nav;
  ContextoTela ocioso{nav, OCIOSO, nullptr, false, 0, 1, false};
  tela.desenharMenu(ocioso);
  gravar(tela, "02-menu");

  nav.cursor = 5;
  tela.desenharListaMenu(ocioso);
  gravar(tela, "03-menu-emergencia");

  const Item* limpeza = buscarPedido("limpeza");
  Navegacao navAtivo;
  navAtivo.cursor = 0;
  ContextoTela comChamado{navAtivo, AGUARDANDO, limpeza, false, 1, 1, true};
  tela.desenharMenu(comChamado);
  gravar(tela, "04-menu-com-chamado");

  Navegacao navManut;
  navManut.entrar(MENU_MANUT);
  navManut.cursor = 1;
  ContextoTela manut{navManut, OCIOSO, nullptr, false, 0, 1, false};
  rede.broker = false;
  tela.desenharMenu(manut);
  gravar(tela, "05-submenu-sem-servidor");
  rede.broker = true;

  Navegacao navEmerg;
  navEmerg.entrar(MENU_EMERG);
  ContextoTela emerg{navEmerg, OCIOSO, nullptr, false, 0, 1, false};
  tela.desenharMenu(emerg);
  gravar(tela, "06-confirma-emergencia");

  tela.desenharStatus(comChamado);
  gravar(tela, "07-aguardando");

  ContextoTela cancelar{navAtivo, AGUARDANDO, limpeza, false, 1, 0, true};
  tela.desenharBotoesStatus(cancelar);
  gravar(tela, "08-aguardando-cancelar");

  ContextoTela caminho{navAtivo, A_CAMINHO, buscarPedido("apoio"), false, 1, 1, true};
  tela.desenharStatus(caminho);
  gravar(tela, "09-a-caminho");

  ContextoTela atendido{navAtivo, ATENDIDO, buscarPedido("apoio"), false, 1, 1, false};
  tela.desenharStatus(atendido);
  gravar(tela, "10-atendido");

  ContextoTela fila{navAtivo, AGUARDANDO, buscarPedido("manut_projetor"), true, 0, 1, true};
  rede.wifi = rede.broker = false;
  tela.desenharStatus(fila);
  gravar(tela, "11-sem-rede");
  rede.wifi = rede.broker = true;

  ContextoTela urgente{navAtivo, AGUARDANDO, buscarPedido("emergencia"), false, 1, 1, true};
  tela.desenharStatus(urgente);
  gravar(tela, "12-emergencia-aguardando");

  tela.desenharConfirmacao(comChamado, *buscarPedido("apoio"), 0, false);
  gravar(tela, "13-trocar-pedido");
  tela.desenharConfirmacao(comChamado, *buscarPedido("apoio"), 1, true);
  gravar(tela, "14-trocar-pedido-sim");

  tela.desenharMenu(ocioso);
  tela.mensagem(TipoAviso::SUCESSO, "Pedido enviado", "Aguarde a equipe");
  gravar(tela, "15-aviso-enviado");
  tela.mensagem(TipoAviso::URGENTE, "Emergência enviada", "A equipe foi avisada");
  gravar(tela, "16-aviso-emergencia");
  tela.mensagem(TipoAviso::INFO, "Chamado cancelado", "");
  gravar(tela, "17-aviso-cancelado");
  tela.mensagem(TipoAviso::ATENCAO, "Aguarde um pouco", "e tente de novo");
  gravar(tela, "18-aviso-aguarde");

  // Uma tela inteira refeita muitas vezes nao pode vazar memoria
  for (int i = 0; i < 200; i++) {
    tela.desenharStatus(comChamado);
    tela.desenharMenu(comChamado);
    tela.mensagem(TipoAviso::SUCESSO, "Pedido enviado", "Aguarde a equipe");
    tela.atualizar(agora += 20);
  }
  lv_mem_monitor_t mem;
  lv_mem_monitor(&mem);
  uint32_t depois = mem.total_size - mem.free_size;
  printf("Memoria da LVGL: maior tela %u bytes de %u; depois de 200 trocas de tela, %u\n",
         (unsigned)maiorUso, (unsigned)mem.total_size, (unsigned)depois);
  // Falha se uma tela passar de 70% da memoria (no PC os ponteiros tem o dobro do tamanho) ou se
  // trocar de tela vazar memoria.
  return (maiorUso > mem.total_size * 7 / 10 || depois > maiorUso) ? 1 : 0;
}
