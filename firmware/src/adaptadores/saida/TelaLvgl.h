#pragma once
// adaptadores/saida - Implementa ITela com a LVGL, no visual do Base Nuvem (tema escuro).
// Contem SO desenho: nao decide navegacao nem regras (isso e do MenuController/ChamadoService).
// Nao usa nada do Arduino: a mesma tela roda na previa do PC (tools/previa_tela).
#include "lvgl.h"
#include "adaptadores/saida/Painel.h"
#include "aplicacao/portas/IConectividade.h"
#include "aplicacao/portas/ITela.h"
#include "config/Config.h"

class TelaLvgl : public ITela {
 public:
  TelaLvgl(IConectividade& rede, Painel& painel);

  void iniciar() override;
  void desenharMenu(const ContextoTela& c) override;
  void desenharListaMenu(const ContextoTela& c) override;
  void desenharLinhaMenu(const ContextoTela& c, uint8_t linha) override;
  void desenharStatus(const ContextoTela& c) override;
  void desenharBotoesStatus(const ContextoTela& c) override;
  void desenharConfirmacao(const ContextoTela& c, const Item& novo, uint8_t cursor, bool soBotoes) override;
  void mensagem(TipoAviso tipo, const char* linha1, const char* linha2) override;
  void atualizarIconeRede() override;

  // Chamar a cada volta do loop: passa o tempo da LVGL e desenha o que mudou.
  void atualizar(uint32_t agoraMs);
  // Desenha ja tudo o que esta pendente (a abertura, antes do loop; e a previa do PC).
  void desenharAgora();

 private:
  enum Pagina : uint8_t { NENHUMA, ABERTURA, MENU, STATUS, CONFIRMA };

  struct Linha {
    lv_obj_t* fundo;
    lv_obj_t* bloco;      // quadrado colorido com o icone
    lv_obj_t* icone;
    lv_obj_t* texto;
    lv_obj_t* seta;       // ">" dos submenus
  };

  static void aoEnviar(lv_disp_drv_t* drv, const lv_area_t* area, lv_color_t* pixels);

  lv_obj_t* novaPagina(Pagina p);
  void barraDoTopo(lv_obj_t* tela);
  void botoes(const char* esquerda, const char* direita, lv_color_t corEsquerda,
              lv_color_t corDireita, uint8_t selecionado);
  void atualizarLinha(const ContextoTela& c, uint8_t linha);
  void atualizarRolagem(const ContextoTela& c);

  IConectividade& rede_;
  Painel&         painel_;
  lv_disp_draw_buf_t bufDesenho_;
  lv_disp_drv_t      drv_;
  bool     iniciada_ = false;
  uint32_t ultimoTick_ = 0;

  Pagina    pagina_ = NENHUMA;
  lv_obj_t* redePonto_ = nullptr;
  lv_obj_t* redeTexto_ = nullptr;
  Linha     linhas_[LINHAS_MENU] = {};
  lv_obj_t* trilho_ = nullptr;     // barra de rolagem
  lv_obj_t* cursorRolagem_ = nullptr;
  lv_obj_t* botaoEsq_ = nullptr;
  lv_obj_t* botaoDir_ = nullptr;
  lv_obj_t* textoEsq_ = nullptr;
  lv_obj_t* textoDir_ = nullptr;
  lv_obj_t* botaoUnico_ = nullptr;
  lv_color_t corEsq_, corDir_;
};
