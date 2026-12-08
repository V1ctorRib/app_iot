#include "adaptadores/saida/TelaLvgl.h"
#include <string.h>
#include "adaptadores/saida/fontes/Fontes.h"

// ======================= BASE NUVEM (tema escuro) ========================
// Cores de design-system/tokens.json. O painel da sala usa o tema escuro.
#define COR(hex) lv_color_hex(hex)
static const uint32_t CANVAS = 0x0e0d11, SUPERFICIE = 0x1a191f, SUPERFICIE_INTERNA = 0x211f26,
                      PAINEL_FORTE = 0x28272e, LINHA = 0x2c2b32, LINHA_FORTE = 0x403f47,
                      TINTA = 0xf5f4f7, TINTA_SUAVE = 0xa3a9b0, TINTA_FRACA = 0x6f737a,
                      SOBRE_COR = 0x0f0816;

// Um tom: a cor cheia, a cor de texto e icone, e o fundo suave.
struct Tom {
  uint32_t forte, tinta, suave;
};
static const Tom AZUL     = {0x5aa2ee, 0x8cc0f5, 0x1b2840};
static const Tom VERDE    = {0x34b97c, 0x6fd4a3, 0x14291f};
static const Tom LARANJA  = {0xf5a23d, 0xf5b465, 0x2e2216};
static const Tom VERMELHO = {0xf2604d, 0xf58a7c, 0x321a17};
static const Tom ROXO     = {0xa585e6, 0xc2aaf0, 0x2a2338};
static const Tom ROSA     = {0xf06aa6, 0xf597c0, 0x34202c};
static const Tom NEUTRO   = {LINHA_FORTE, TINTA_SUAVE, SUPERFICIE_INTERNA};

// ======================= LAYOUT (em pe, 240x320) =========================
static const int16_t LARGURA = 240, ALTURA = 320;
static const int16_t MARGEM = 12;
static const int16_t ALT_TOPO = 30;                 // barra com a sala e a rede
static const int16_t Y_TITULO = 38;
static const int16_t Y_LISTA = 70, ALT_LINHA = 37, ALT_FUNDO_LINHA = 33;
static const int16_t LARG_LINHA = 218;
static const int16_t Y_BOTOES = 270, ALT_BOTAO = 40;
static const uint16_t LINHAS_BUFFER = 40;           // a LVGL desenha 40 linhas por vez

static lv_color_t bufferDesenho[LARGURA * LINHAS_BUFFER];

// ======================= CADA ITEM: ICONE E COR ==========================
struct Visual {
  const char* icone;
  Tom tom;
};

static bool comeca(const char* s, const char* prefixo) { return strncmp(s, prefixo, strlen(prefixo)) == 0; }

static Visual visualDe(const Item& it) {
  switch (it.tipo) {
    case VOLTAR:      return {ICONE_VOLTAR, NEUTRO};
    case VER_CHAMADO: return {ICONE_SINO, AZUL};
    case SUBMENU:
      if (it.destino == MENU_AR)    return {ICONE_AR, AZUL};
      if (it.destino == MENU_MANUT) return {ICONE_FERRAMENTA, LARANJA};
      return {ICONE_ALERTA, VERMELHO};
    case PEDIDO: break;
  }
  const char* c = it.codigo;
  if (!strcmp(c, "ar_ligar"))        return {ICONE_LIGAR, AZUL};
  if (!strcmp(c, "ar_desligar"))     return {ICONE_DESLIGAR, AZUL};
  if (!strcmp(c, "ar_mais_frio"))    return {ICONE_FRIO, AZUL};
  if (!strcmp(c, "ar_menos_frio"))   return {ICONE_QUENTE, AZUL};
  if (comeca(c, "ar_"))              return {ICONE_AR, AZUL};
  if (!strcmp(c, "manut_luz"))       return {ICONE_LAMPADA, LARANJA};
  if (!strcmp(c, "manut_projetor"))  return {ICONE_TV, LARANJA};
  if (!strcmp(c, "manut_energia"))   return {ICONE_TOMADA, LARANJA};
  if (!strcmp(c, "manut_porta"))     return {ICONE_PORTA, LARANJA};
  if (comeca(c, "manut"))            return {ICONE_OUTRO, LARANJA};
  if (!strcmp(c, "apoio"))           return {ICONE_ESCUDO, ROXO};
  if (!strcmp(c, "limpeza"))         return {ICONE_VASSOURA, VERDE};
  if (!strcmp(c, "ti"))              return {ICONE_WIFI, ROSA};
  return {ICONE_ALERTA, VERMELHO};   // emergencia
}

// ======================= PRIMITIVAS ======================================
static lv_obj_t* caixa(lv_obj_t* pai, int16_t x, int16_t y, int16_t w, int16_t h, uint32_t cor,
                       int16_t raio) {
  lv_obj_t* o = lv_obj_create(pai);
  lv_obj_remove_style_all(o);
  lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_pos(o, x, y);
  lv_obj_set_size(o, w, h);
  lv_obj_set_style_bg_color(o, COR(cor), 0);
  lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(o, raio, 0);
  return o;
}

static void borda(lv_obj_t* o, uint32_t cor, uint8_t largura) {
  lv_obj_set_style_border_color(o, COR(cor), 0);
  lv_obj_set_style_border_width(o, largura, 0);
  lv_obj_set_style_border_opa(o, LV_OPA_COVER, 0);
}

static lv_obj_t* texto(lv_obj_t* pai, const char* t, const lv_font_t* fonte, uint32_t cor) {
  lv_obj_t* l = lv_label_create(pai);
  lv_label_set_text(l, t);
  lv_obj_set_style_text_font(l, fonte, 0);
  lv_obj_set_style_text_color(l, COR(cor), 0);
  return l;
}

// Texto centralizado numa faixa da largura da tela (quebra em ate duas linhas).
static lv_obj_t* textoCentro(lv_obj_t* pai, const char* t, const lv_font_t* fonte, uint32_t cor,
                             int16_t y, int16_t largura = LARGURA - 2 * MARGEM) {
  lv_obj_t* l = texto(pai, t, fonte, cor);
  lv_obj_set_width(l, largura);
  lv_label_set_long_mode(l, LV_LABEL_LONG_WRAP);
  lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(l, LV_ALIGN_TOP_MID, 0, y);
  return l;
}

// Circulo com um icone no meio (o "selo" de cada tela).
static lv_obj_t* selo(lv_obj_t* pai, const char* icone, const Tom& tom, int16_t diametro,
                      const lv_font_t* fonte, int16_t y) {
  lv_obj_t* c = caixa(pai, 0, y, diametro, diametro, tom.suave, LV_RADIUS_CIRCLE);
  lv_obj_align(c, LV_ALIGN_TOP_MID, 0, y);
  lv_obj_t* i = texto(c, icone, fonte, tom.tinta);
  lv_obj_center(i);
  return c;
}

// Quadrado arredondado com o icone de um item.
static lv_obj_t* bloco(lv_obj_t* pai, const Visual& v, int16_t x, int16_t y, int16_t lado) {
  lv_obj_t* b = caixa(pai, x, y, lado, lado, v.tom.suave, 8);
  lv_obj_t* i = texto(b, v.icone, &icones_16, v.tom.tinta);
  lv_obj_center(i);
  return b;
}

// Cartao com o pedido: icone, legenda pequena e o nome do pedido.
static void cartaoPedido(lv_obj_t* pai, const Item* it, const char* legenda, int16_t y) {
  lv_obj_t* c = caixa(pai, MARGEM, y, LARGURA - 2 * MARGEM, 52, SUPERFICIE, 10);
  borda(c, LINHA, 1);
  Visual v = it ? visualDe(*it) : Visual{ICONE_SINO, NEUTRO};
  bloco(c, v, 9, 9, 32);
  lv_obj_t* l = texto(c, legenda, &figtree_12, TINTA_FRACA);
  lv_obj_set_pos(l, 52, 7);
  lv_obj_t* n = texto(c, it ? rotuloDe(*it) : "", &figtree_16_forte, TINTA);
  lv_obj_set_pos(n, 52, 23);
  lv_obj_set_size(n, LARGURA - 2 * MARGEM - 62, figtree_16_forte.line_height);
  lv_label_set_long_mode(n, LV_LABEL_LONG_DOT);
}

// ======================= DISPLAY =========================================
TelaLvgl::TelaLvgl(IConectividade& rede, Painel& painel) : rede_(rede), painel_(painel) {}

void TelaLvgl::aoEnviar(lv_disp_drv_t* drv, const lv_area_t* a, lv_color_t* pixels) {
  TelaLvgl* t = (TelaLvgl*)drv->user_data;
  t->painel_.enviar(a->x1, a->y1, a->x2 - a->x1 + 1, a->y2 - a->y1 + 1, (const uint16_t*)pixels);
  lv_disp_flush_ready(drv);
}

void TelaLvgl::atualizar(uint32_t agoraMs) {
  if (!iniciada_) return;
  lv_tick_inc(agoraMs - ultimoTick_);
  ultimoTick_ = agoraMs;
  lv_timer_handler();
}

void TelaLvgl::desenharAgora() { lv_refr_now(nullptr); }

lv_obj_t* TelaLvgl::novaPagina(Pagina p) {
  lv_obj_clean(lv_layer_top());            // tira o aviso temporario, se havia um
  lv_obj_t* tela = lv_scr_act();
  lv_obj_clean(tela);
  lv_obj_set_style_bg_color(tela, COR(CANVAS), 0);
  lv_obj_set_style_bg_opa(tela, LV_OPA_COVER, 0);
  lv_obj_clear_flag(tela, LV_OBJ_FLAG_SCROLLABLE);
  pagina_ = p;
  redePonto_ = redeTexto_ = nullptr;
  trilho_ = cursorRolagem_ = nullptr;
  botaoEsq_ = botaoDir_ = textoEsq_ = textoDir_ = botaoUnico_ = nullptr;
  memset(linhas_, 0, sizeof(linhas_));
  return tela;
}

// Sala a esquerda; a direita, o estado da conexao (ponto colorido e texto curto).
void TelaLvgl::barraDoTopo(lv_obj_t* tela) {
  lv_obj_t* sala = texto(tela, ICONE_PREDIO "  " SALA_NOME, &figtree_14, TINTA_SUAVE);
  lv_obj_set_pos(sala, MARGEM, 7);
  redeTexto_ = texto(tela, "", &figtree_12, TINTA_SUAVE);
  redePonto_ = caixa(tela, 0, 0, 8, 8, TINTA_FRACA, LV_RADIUS_CIRCLE);
  caixa(tela, 0, ALT_TOPO - 1, LARGURA, 1, LINHA, 0);
  atualizarIconeRede();
}

void TelaLvgl::atualizarIconeRede() {
  if (!redeTexto_) return;
  bool wifi = rede_.wifiConectado(), broker = rede_.brokerConectado();
  const char* t = broker ? "Conectada" : (wifi ? "Sem servidor" : "Sem Wi-Fi");
  uint32_t cor = broker ? VERDE.forte : (wifi ? LARANJA.forte : VERMELHO.forte);
  lv_label_set_text(redeTexto_, t);
  lv_obj_set_style_text_color(redeTexto_, COR(broker ? TINTA_SUAVE : (wifi ? LARANJA.tinta : VERMELHO.tinta)), 0);
  lv_obj_align(redeTexto_, LV_ALIGN_TOP_RIGHT, -MARGEM, 8);
  lv_obj_update_layout(redeTexto_);
  lv_obj_set_style_bg_color(redePonto_, COR(cor), 0);
  lv_obj_align_to(redePonto_, redeTexto_, LV_ALIGN_OUT_LEFT_MID, -6, 0);
}

// ======================= ABERTURA ========================================
void TelaLvgl::iniciar() {
  lv_init();
  painel_.iniciar();
  lv_disp_draw_buf_init(&bufDesenho_, bufferDesenho, nullptr, LARGURA * LINHAS_BUFFER);
  lv_disp_drv_init(&drv_);
  drv_.hor_res = LARGURA;
  drv_.ver_res = ALTURA;
  drv_.flush_cb = aoEnviar;
  drv_.draw_buf = &bufDesenho_;
  drv_.user_data = this;
  lv_disp_drv_register(&drv_);
  iniciada_ = true;

  lv_obj_t* tela = novaPagina(ABERTURA);
  selo(tela, ICONE_SINO, AZUL, 88, &icones_32, 54);
  textoCentro(tela, "Hub Goiás", &figtree_14, TINTA_SUAVE, 160);
  textoCentro(tela, "Botoeira\ninteligente", &figtree_28, TINTA, 182);
  lv_obj_t* chip = caixa(tela, 0, 0, 96, 28, SUPERFICIE, LV_RADIUS_CIRCLE);
  borda(chip, LINHA, 1);
  lv_obj_align(chip, LV_ALIGN_TOP_MID, 0, 262);
  lv_obj_center(texto(chip, SALA_NOME, &figtree_14, TINTA));
  textoCentro(tela, "Conectando…", &figtree_12, TINTA_FRACA, 298);
  desenharAgora();
}

// ======================= MENU ============================================
void TelaLvgl::desenharMenu(const ContextoTela& c) {
  lv_obj_t* tela = novaPagina(MENU);
  barraDoTopo(tela);

  bool emergencia = c.nav.menuAtual == MENU_EMERG;
  lv_obj_t* titulo = texto(tela, MENUS[c.nav.menuAtual].titulo, &figtree_20,
                           emergencia ? VERMELHO.tinta : TINTA);
  lv_obj_set_pos(titulo, MARGEM, Y_TITULO);

  for (uint8_t r = 0; r < LINHAS_MENU; r++) {
    Linha& l = linhas_[r];
    l.fundo = caixa(tela, MARGEM - 4, Y_LISTA + r * ALT_LINHA, LARG_LINHA, ALT_FUNDO_LINHA, CANVAS, 10);
    l.bloco = caixa(l.fundo, 5, 4, 25, 25, SUPERFICIE_INTERNA, 7);
    l.icone = texto(l.bloco, "", &icones_16, TINTA);
    l.texto = texto(l.fundo, "", &figtree_16, TINTA);
    lv_obj_set_size(l.texto, LARG_LINHA - 70, figtree_16_forte.line_height);
    lv_label_set_long_mode(l.texto, LV_LABEL_LONG_DOT);
    lv_obj_align(l.texto, LV_ALIGN_LEFT_MID, 40, 0);
    l.seta = texto(l.fundo, ICONE_SETA_DIR, &icones_16, TINTA_FRACA);
    lv_obj_align(l.seta, LV_ALIGN_RIGHT_MID, -10, 0);
  }
  trilho_ = caixa(tela, LARGURA - 9, Y_LISTA + 4, 3, LINHAS_MENU * ALT_LINHA - 12, SUPERFICIE_INTERNA, 2);
  cursorRolagem_ = caixa(trilho_, 0, 0, 3, 20, LINHA_FORTE, 2);

  // Rodape: o que o joystick faz nesta tela
  const char* dica = c.nav.menuAtual == MENU_PRINCIPAL
                         ? ICONE_SETAS_V "  Mover      " ICONE_CLIQUE "  Selecionar"
                         : ICONE_SETA_ESQ "  Voltar     " ICONE_SETAS_V "  Mover     " ICONE_CLIQUE "  Selecionar";
  textoCentro(tela, dica, &figtree_12, TINTA_FRACA, ALTURA - 21);

  // Confirmacao da emergencia: explica o que acontece ao enviar
  if (emergencia) {
    lv_obj_t* nota = caixa(tela, MARGEM, Y_LISTA + 2 * ALT_LINHA + 10, LARGURA - 2 * MARGEM, 76, SUPERFICIE, 10);
    borda(nota, LINHA, 1);
    lv_obj_t* i = texto(nota, ICONE_INFO, &icones_16, TINTA_FRACA);
    lv_obj_set_pos(i, 14, 10);
    lv_obj_t* t = texto(nota, "A segurança recebe o aviso na hora, com prioridade alta.",
                        &figtree_14, TINTA_SUAVE);
    lv_obj_set_width(t, LARGURA - 2 * MARGEM - 48);
    lv_label_set_long_mode(t, LV_LABEL_LONG_WRAP);
    lv_obj_set_pos(t, 36, 9);
  }

  desenharListaMenu(c);
}

void TelaLvgl::atualizarLinha(const ContextoTela& c, uint8_t r) {
  Linha& l = linhas_[r];
  uint8_t i = c.nav.topo + r;
  if (i >= c.nav.qtdItens(c.ativo)) {
    lv_obj_add_flag(l.fundo, LV_OBJ_FLAG_HIDDEN);
    return;
  }
  lv_obj_clear_flag(l.fundo, LV_OBJ_FLAG_HIDDEN);
  const Item& it = c.nav.itemEm(i, c.ativo);
  Visual v = visualDe(it);
  bool sel = i == c.nav.cursor;
  bool alerta = v.tom.forte == VERMELHO.forte;

  // Linha escolhida: fundo claro, borda na cor do item e texto mais forte
  lv_obj_set_style_bg_color(l.fundo, COR(sel ? (alerta ? VERMELHO.suave : PAINEL_FORTE) : CANVAS), 0);
  lv_obj_set_style_border_color(l.fundo, COR(sel ? v.tom.forte : CANVAS), 0);
  lv_obj_set_style_border_width(l.fundo, sel ? 1 : 0, 0);
  lv_obj_set_style_border_opa(l.fundo, LV_OPA_COVER, 0);

  lv_obj_set_style_bg_color(l.bloco, COR(sel ? v.tom.forte : v.tom.suave), 0);
  lv_label_set_text(l.icone, v.icone);
  lv_obj_set_style_text_color(l.icone, COR(sel ? SOBRE_COR : v.tom.tinta), 0);
  lv_obj_center(l.icone);

  lv_label_set_text(l.texto, it.texto);
  lv_obj_set_style_text_font(l.texto, sel ? &figtree_16_forte : &figtree_16, 0);
  uint32_t corTexto = alerta && it.tipo != VOLTAR ? VERMELHO.tinta : (sel ? TINTA : 0xd9d8de);
  lv_obj_set_style_text_color(l.texto, COR(corTexto), 0);

  if (it.tipo == SUBMENU) {
    lv_obj_clear_flag(l.seta, LV_OBJ_FLAG_HIDDEN);
    lv_obj_set_style_text_color(l.seta, COR(sel ? v.tom.tinta : TINTA_FRACA), 0);
  } else {
    lv_obj_add_flag(l.seta, LV_OBJ_FLAG_HIDDEN);
  }
}

void TelaLvgl::atualizarRolagem(const ContextoTela& c) {
  uint8_t n = c.nav.qtdItens(c.ativo);
  if (n <= LINHAS_MENU) {
    lv_obj_add_flag(trilho_, LV_OBJ_FLAG_HIDDEN);
    return;
  }
  lv_obj_clear_flag(trilho_, LV_OBJ_FLAG_HIDDEN);
  int16_t alt = LINHAS_MENU * ALT_LINHA - 12;
  int16_t altCursor = alt * LINHAS_MENU / n;
  int16_t y = (alt - altCursor) * c.nav.topo / (n - LINHAS_MENU);
  lv_obj_set_size(cursorRolagem_, 3, altCursor);
  lv_obj_set_pos(cursorRolagem_, 0, y);
}

void TelaLvgl::desenharListaMenu(const ContextoTela& c) {
  if (pagina_ != MENU) {
    desenharMenu(c);
    return;
  }
  for (uint8_t r = 0; r < LINHAS_MENU; r++) atualizarLinha(c, r);
  atualizarRolagem(c);
}

void TelaLvgl::desenharLinhaMenu(const ContextoTela& c, uint8_t linha) {
  if (pagina_ != MENU) {
    desenharMenu(c);
    return;
  }
  if (linha < LINHAS_MENU) atualizarLinha(c, linha);
}

// ======================= BOTOES (Cancelar | Menu, Nao | Sim) =============
void TelaLvgl::botoes(const char* esquerda, const char* direita, lv_color_t corEsquerda,
                      lv_color_t corDireita, uint8_t selecionado) {
  if (!botaoEsq_) {
    lv_obj_t* tela = lv_scr_act();
    int16_t larg = (LARGURA - 2 * MARGEM - 8) / 2;
    botaoEsq_ = caixa(tela, MARGEM, Y_BOTOES, larg, ALT_BOTAO, SUPERFICIE, 10);
    botaoDir_ = caixa(tela, MARGEM + larg + 8, Y_BOTOES, larg, ALT_BOTAO, SUPERFICIE, 10);
    textoEsq_ = texto(botaoEsq_, esquerda, &figtree_16_forte, TINTA);
    textoDir_ = texto(botaoDir_, direita, &figtree_16_forte, TINTA);
    lv_obj_center(textoEsq_);
    lv_obj_center(textoDir_);
    corEsq_ = corEsquerda;
    corDir_ = corDireita;
  }
  lv_obj_t* bs[2] = {botaoEsq_, botaoDir_};
  lv_obj_t* ts[2] = {textoEsq_, textoDir_};
  lv_color_t cores[2] = {corEsq_, corDir_};
  for (uint8_t k = 0; k < 2; k++) {
    bool sel = k == selecionado;
    lv_obj_set_style_bg_color(bs[k], sel ? cores[k] : COR(SUPERFICIE), 0);
    lv_obj_set_style_border_color(bs[k], sel ? cores[k] : COR(LINHA_FORTE), 0);
    lv_obj_set_style_border_width(bs[k], 1, 0);
    lv_obj_set_style_border_opa(bs[k], LV_OPA_COVER, 0);
    lv_obj_set_style_text_color(ts[k], COR(sel ? SOBRE_COR : TINTA_SUAVE), 0);
  }
}

// ======================= ANDAMENTO DO CHAMADO ============================
struct Andamento {
  const char* icone;
  Tom tom;
  const char* titulo;
  const char* detalhe;
};

static Andamento andamentoDe(const ContextoTela& c) {
  bool urgente = c.pedido && ehPrioridadeAlta(*c.pedido);
  switch (c.estado) {
    case A_CAMINHO: return {ICONE_CAMINHANDO, LARANJA, "Equipe a caminho", "Alguém já está indo até a sala"};
    case ATENDIDO:  return {ICONE_OK, VERDE, "Atendido", "Obrigado. O menu volta sozinho."};
    default: break;
  }
  if (c.envioPendente) return {ICONE_NUVEM, LARANJA, "Sem conexão", "O pedido sai quando a rede voltar"};
  if (c.tentativas >= MAX_TENTATIVAS)
    return {ICONE_AMPULHETA, LARANJA, "Ainda sem resposta", "Continuamos avisando a equipe"};
  if (urgente) return {ICONE_ALERTA, VERMELHO, "Emergência enviada", "Aguardando a equipe"};
  return {ICONE_RELOGIO, AZUL, "Aguardando a equipe", "Seu pedido foi enviado"};
}

// Linha do tempo: Enviado -> A caminho -> Atendido
static void linhaDoTempo(lv_obj_t* tela, const ContextoTela& c, const Tom& tomAtual, int16_t y) {
  // passo = etapa atual (1 a 3); atendido = 4: as tres etapas feitas
  uint8_t passo = c.estado == AGUARDANDO ? 1 : c.estado == A_CAMINHO ? 2 : c.estado == ATENDIDO ? 4 : 0;
  const int16_t xs[3] = {44, 120, 196};
  const char* rotulos[3] = {c.envioPendente ? "Na fila" : "Enviado", "A caminho", "Atendido"};
  for (uint8_t k = 0; k < 2; k++) {
    bool feito = k + 2 <= passo;
    caixa(tela, xs[k] + 12, y + 6, xs[k + 1] - xs[k] - 24, 2, feito ? VERDE.forte : LINHA_FORTE, 1);
  }
  for (uint8_t k = 0; k < 3; k++) {
    bool feito = k + 1 < passo, atual = k + 1 == passo;
    lv_obj_t* p;
    if (feito) {
      p = caixa(tela, xs[k] - 7, y, 14, 14, VERDE.forte, LV_RADIUS_CIRCLE);
    } else if (atual) {
      p = caixa(tela, xs[k] - 7, y, 14, 14, tomAtual.suave, LV_RADIUS_CIRCLE);
      borda(p, tomAtual.forte, 3);
    } else {
      p = caixa(tela, xs[k] - 7, y, 14, 14, CANVAS, LV_RADIUS_CIRCLE);
      borda(p, LINHA_FORTE, 2);
    }
    (void)p;
    lv_obj_t* l = texto(tela, rotulos[k], &figtree_12, atual ? tomAtual.tinta : (feito ? TINTA_SUAVE : TINTA_FRACA));
    lv_obj_set_width(l, 76);
    lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_set_pos(l, xs[k] - 38, y + 20);
  }
}

void TelaLvgl::desenharStatus(const ContextoTela& c) {
  lv_obj_t* tela = novaPagina(STATUS);
  barraDoTopo(tela);
  Andamento a = andamentoDe(c);
  selo(tela, a.icone, a.tom, 60, &icones_32, 40);
  textoCentro(tela, a.titulo, &figtree_20, TINTA, 108);
  textoCentro(tela, a.detalhe, &figtree_14, TINTA_SUAVE, 134);
  cartaoPedido(tela, c.pedido, "Seu pedido", 162);
  linhaDoTempo(tela, c, a.tom, 228);
  desenharBotoesStatus(c);
}

void TelaLvgl::desenharBotoesStatus(const ContextoTela& c) {
  if (pagina_ != STATUS) {
    desenharStatus(c);
    return;
  }
  if (c.estado == ATENDIDO) {
    if (botaoEsq_) {                  // atendido: sai Cancelar | Menu, entra um botao so
      lv_obj_del(botaoEsq_);
      lv_obj_del(botaoDir_);
      botaoEsq_ = botaoDir_ = textoEsq_ = textoDir_ = nullptr;
    }
    if (!botaoUnico_) {
      botaoUnico_ = caixa(lv_scr_act(), MARGEM, Y_BOTOES, LARGURA - 2 * MARGEM, ALT_BOTAO, AZUL.forte, 10);
      lv_obj_center(texto(botaoUnico_, "Voltar ao menu", &figtree_16_forte, SOBRE_COR));
    }
    return;
  }
  botoes("Cancelar", "Menu", COR(VERMELHO.forte), COR(AZUL.forte), c.cursorStatus);
}

// ======================= TROCAR O PEDIDO? ================================
// Comeca no "Nao", para um toque por engano nao cancelar o pedido que ja esta com a equipe (D5).
void TelaLvgl::desenharConfirmacao(const ContextoTela& c, const Item& novo, uint8_t cursor, bool soBotoes) {
  if (!soBotoes || pagina_ != CONFIRMA) {
    lv_obj_t* tela = novaPagina(CONFIRMA);
    barraDoTopo(tela);
    lv_obj_t* titulo = texto(tela, "Trocar o pedido?", &figtree_20, TINTA);
    lv_obj_set_pos(titulo, MARGEM, Y_TITULO);
    cartaoPedido(tela, c.pedido, "Pedido atual", 72);
    lv_obj_t* seta = texto(tela, ICONE_SETA_BAIXO, &icones_16, TINTA_FRACA);
    lv_obj_align(seta, LV_ALIGN_TOP_MID, 0, 130);
    cartaoPedido(tela, &novo, "Trocar por", 152);
    textoCentro(tela, "O pedido atual será cancelado.", &figtree_14, LARANJA.tinta, 220);
  }
  botoes("Não", "Sim", COR(AZUL.forte), COR(LARANJA.forte), cursor);
}

// ======================= AVISO TEMPORARIO ================================
void TelaLvgl::mensagem(TipoAviso tipo, const char* linha1, const char* linha2) {
  Visual v = tipo == TipoAviso::SUCESSO   ? Visual{ICONE_OK, VERDE}
             : tipo == TipoAviso::ATENCAO ? Visual{ICONE_AMPULHETA, LARANJA}
             : tipo == TipoAviso::URGENTE ? Visual{ICONE_ALERTA, VERMELHO}
                                          : Visual{ICONE_INFO, AZUL};
  bool urgente = tipo == TipoAviso::URGENTE;
  bool duasLinhas = linha2 && linha2[0];

  lv_obj_t* camada = lv_layer_top();
  lv_obj_clean(camada);
  lv_obj_t* veu = caixa(camada, 0, 0, LARGURA, ALTURA, CANVAS, 0);
  lv_obj_set_style_bg_opa(veu, LV_OPA_70, 0);

  int16_t alt = duasLinhas ? 156 : 132;
  lv_obj_t* cartao = caixa(veu, 0, 0, LARGURA - 2 * MARGEM - 8, alt, urgente ? VERMELHO.suave : PAINEL_FORTE, 14);
  borda(cartao, urgente ? VERMELHO.forte : LINHA_FORTE, 1);
  lv_obj_center(cartao);
  int16_t larg = LARGURA - 2 * MARGEM - 24;
  // Na emergencia o selo fica cheio de vermelho, com o icone branco
  Tom tomSelo = urgente ? Tom{VERMELHO.forte, TINTA, VERMELHO.forte} : v.tom;
  selo(cartao, v.icone, tomSelo, 56, &icones_32, 18);
  textoCentro(cartao, linha1, &figtree_20, urgente ? VERMELHO.tinta : TINTA, 84, larg);
  if (duasLinhas) textoCentro(cartao, linha2, &figtree_14, urgente ? TINTA : TINTA_SUAVE, 112, larg);
}
