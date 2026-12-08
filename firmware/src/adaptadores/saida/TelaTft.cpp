#include "adaptadores/saida/TelaTft.h"
#include <Fonts/FreeSans9pt7b.h>
#include <Fonts/FreeSansBold9pt7b.h>
#include <Fonts/FreeSansBold12pt7b.h>
#include "config/Config.h"

// ---- paleta (RGB565) ----
#define RGB(r, g, b) ((((r) & 0xF8) << 8) | (((g) & 0xFC) << 3) | ((b) >> 3))
static const uint16_t C_FUNDO    = RGB(14, 18, 24);
static const uint16_t C_CARTAO   = RGB(34, 44, 56);
static const uint16_t C_TOPO     = RGB(16, 92, 110);
static const uint16_t C_TEXTO    = RGB(235, 240, 244);
static const uint16_t C_SUAVE    = RGB(130, 142, 154);
static const uint16_t C_VERMELHO = RGB(214, 48, 40);
static const uint16_t C_VERDE    = RGB(46, 190, 100);
static const uint16_t C_AMARELO  = RGB(245, 190, 40);
static const uint16_t C_AZUL     = RGB(70, 150, 245);
static const uint16_t C_CIANO    = RGB(40, 200, 220);
static const uint16_t C_LARANJA  = RGB(245, 130, 40);
static const uint16_t C_ROXO     = RGB(160, 100, 230);

// ---- layout (tela em pe 240x320) ----
static const int16_t Y_MENU     = 32;    // inicio da lista (abaixo do cabecalho)
static const int16_t ALT_LINHA  = 38;    // altura de cada opcao
static const int16_t LARG_TELA  = 240;
static const int16_t ALT_TELA   = 320;

// cor de cada tipo de ajuda (usada nos icones e destaques)
static uint16_t corDoItem(const Item& it) {
  if (it.tipo == VOLTAR)      return C_SUAVE;
  if (it.tipo == VER_CHAMADO) return C_AMARELO;
  if (it.tipo == SUBMENU) {
    if (it.destino == MENU_AR)    return C_CIANO;
    if (it.destino == MENU_MANUT) return C_LARANJA;
    return C_VERMELHO;
  }
  String c = it.codigo;
  if (c.startsWith("ar_"))    return C_CIANO;
  if (c.startsWith("manut"))  return C_LARANJA;
  if (c == "apoio")           return C_AZUL;
  if (c == "limpeza")         return C_VERDE;
  if (c == "ti")              return C_ROXO;
  return C_VERMELHO;           // emergencia
}

TelaTft::TelaTft(IConectividade& rede) : tft_(PIN_TFT_CS, PIN_TFT_DC, PIN_TFT_RST), rede_(rede) {}

// ======================= PRIMITIVAS ======================================
void TelaTft::texto(int16_t x, int16_t y, const String& t, const GFXfont* f, uint16_t cor) {
  tft_.setFont(f);
  tft_.setTextSize(1);
  tft_.setTextColor(cor);
  tft_.setCursor(x, y);            // com fonte GFX, y e a linha de base
  tft_.print(t);
}

int16_t TelaTft::larguraTexto(const String& t, const GFXfont* f) {
  int16_t x1, y1; uint16_t w, h;
  tft_.setFont(f);
  tft_.setTextSize(1);
  tft_.getTextBounds(t, 0, 0, &x1, &y1, &w, &h);
  return w;
}

void TelaTft::textoCentro(int16_t y, const String& t, const GFXfont* f, uint16_t cor) {
  if (larguraTexto(t, f) > LARG_TELA - 40) f = (f == &FreeSansBold12pt7b) ? &FreeSansBold9pt7b : &FreeSans9pt7b;
  if (larguraTexto(t, f) > LARG_TELA - 40) f = &FreeSans9pt7b;
  texto((LARG_TELA - larguraTexto(t, f)) / 2, y, t, f, cor);
}

void TelaTft::textoPequeno(int16_t x, int16_t y, const String& t, uint16_t cor) {
  tft_.setFont(NULL);
  tft_.setTextSize(1);
  tft_.setTextColor(cor);
  tft_.setCursor(x, y);
  tft_.print(t);
}

// barras de sinal: vermelho = sem Wi-Fi | amarelo = Wi-Fi sem servidor | branco = conectado
void TelaTft::iconeRede(int16_t x, int16_t y) {
  bool wifiOk = rede_.wifiConectado();
  bool mqttOk = rede_.brokerConectado();
  uint8_t nivel = mqttOk ? 4 : (wifiOk ? 2 : 0);
  uint16_t cor = mqttOk ? C_TEXTO : C_AMARELO;
  for (uint8_t k = 0; k < 4; k++) {
    int16_t h = 4 + k * 4;
    if (k < nivel) tft_.fillRect(x + k * 6, y + 16 - h, 4, h, cor);
    else           tft_.drawRect(x + k * 6, y + 16 - h, 4, h, RGB(90, 110, 120));
  }
  if (!wifiOk) {
    tft_.drawLine(x, y, x + 22, y + 16, C_VERMELHO);
    tft_.drawLine(x, y + 16, x + 22, y, C_VERMELHO);
  }
}

void TelaTft::cabecalho(const String& titulo, uint16_t cor) {
  corCabecalho_ = cor;
  tft_.fillRect(0, 0, LARG_TELA, Y_MENU, cor);
  texto(10, 22, titulo, &FreeSansBold9pt7b, C_TEXTO);
  iconeRede(LARG_TELA - 32, 7);
}

void TelaTft::botaoTela(int16_t x, int16_t y, int16_t w, int16_t h, const String& t, bool sel, uint16_t cor) {
  tft_.fillRoundRect(x, y, w, h, 8, sel ? cor : C_FUNDO);
  tft_.drawRoundRect(x, y, w, h, 8, sel ? cor : C_SUAVE);
  int16_t tw = larguraTexto(t, &FreeSansBold9pt7b);
  texto(x + (w - tw) / 2, y + h / 2 + 6, t, &FreeSansBold9pt7b, sel ? C_TEXTO : C_SUAVE);
}

// ======================= ITela ===========================================
void TelaTft::iniciar() {
  tft_.begin();
  tft_.setRotation(0);                 // retrato (em pe) 240x320
  tft_.fillScreen(C_FUNDO);
  tft_.fillRect(0, 0, LARG_TELA, 6, C_TOPO);
  textoCentro(110, "HUB GOIAS", &FreeSans9pt7b, C_SUAVE);
  textoCentro(150, "BOTOEIRA", &FreeSansBold12pt7b, C_TEXTO);
  textoCentro(180, "INTELIGENTE", &FreeSansBold12pt7b, C_TEXTO);
  textoCentro(222, SALA_NOME, &FreeSansBold9pt7b, C_CIANO);
  textoCentro(280, "Conectando...", &FreeSans9pt7b, C_SUAVE);
}

void TelaTft::desenharLinhaMenu(const ContextoTela& c, uint8_t r) {
  int16_t y = Y_MENU + r * ALT_LINHA;
  uint8_t i = c.nav.topo + r;
  tft_.fillRect(0, y, LARG_TELA - 10, ALT_LINHA, C_FUNDO);
  if (i >= c.nav.qtdItens(c.ativo)) return;

  const Item& it = c.nav.itemEm(i, c.ativo);
  bool sel = (i == c.nav.cursor);
  uint16_t cor = corDoItem(it);
  bool emerg = ehSubmenuEmergencia(it);

  if (sel) {
    tft_.fillRoundRect(6, y + 3, LARG_TELA - 20, ALT_LINHA - 6, 7, emerg ? RGB(110, 24, 22) : C_CARTAO);
    tft_.fillRoundRect(6, y + 3, 7, ALT_LINHA - 6, 3, cor);
  } else {
    tft_.fillRoundRect(17, y + 12, 14, 14, 4, cor);
  }
  String t = it.texto;
  t.replace(">", "");
  t.trim();
  texto(42, y + 25, t, sel ? &FreeSansBold9pt7b : &FreeSans9pt7b, sel ? C_TEXTO : RGB(190, 200, 208));
  if (it.tipo == SUBMENU) {
    tft_.fillTriangle(LARG_TELA - 36, y + 12, LARG_TELA - 36, y + 26, LARG_TELA - 28, y + 19, sel ? C_TEXTO : C_SUAVE);
  }
}

void TelaTft::desenharListaMenu(const ContextoTela& c) {
  uint8_t n = c.nav.qtdItens(c.ativo);
  for (uint8_t r = 0; r < LINHAS_MENU; r++) desenharLinhaMenu(c, r);

  // barra de rolagem
  int16_t altTotal = LINHAS_MENU * ALT_LINHA;
  tft_.fillRect(LARG_TELA - 10, Y_MENU, 10, altTotal, C_FUNDO);
  if (n > LINHAS_MENU) {
    int16_t altBarra = altTotal * LINHAS_MENU / n;
    int16_t yBarra = Y_MENU + (altTotal - altBarra) * c.nav.topo / (n - LINHAS_MENU);
    tft_.fillRoundRect(LARG_TELA - 7, Y_MENU + 4, 4, altTotal - 8, 2, C_CARTAO);
    tft_.fillRoundRect(LARG_TELA - 7, yBarra + 4, 4, altBarra - 8, 2, C_SUAVE);
  }
}

void TelaTft::desenharMenu(const ContextoTela& c) {
  cabecalho(MENUS[c.nav.menuAtual].titulo, c.nav.menuAtual == MENU_EMERG ? C_VERMELHO : C_TOPO);
  desenharListaMenu(c);

  // rodape com a ajuda do joystick
  int16_t yRod = Y_MENU + LINHAS_MENU * ALT_LINHA;
  tft_.fillRect(0, yRod, LARG_TELA, ALT_TELA - yRod, C_FUNDO);
  tft_.drawFastHLine(0, yRod, LARG_TELA, C_CARTAO);
  textoPequeno(10, yRod + 12, "Joystick: navegar", C_SUAVE);
  textoPequeno(10, yRod + 28, "Aperte o joystick: selecionar", C_SUAVE);
}

void TelaTft::desenharBotoesStatus(const ContextoTela& c) {
  if (c.estado == ATENDIDO) {
    tft_.fillRect(0, ALT_TELA - 66, LARG_TELA, 44, C_FUNDO);
    botaoTela(20, ALT_TELA - 64, LARG_TELA - 40, 40, "Voltar ao menu", true, C_TOPO);
  } else {
    botaoTela(12, ALT_TELA - 64, 104, 40, "Cancelar", c.cursorStatus == 0, C_VERMELHO);
    botaoTela(124, ALT_TELA - 64, 104, 40, "Menu",     c.cursorStatus == 1, C_TOPO);
  }
}

void TelaTft::desenharStatus(const ContextoTela& c) {
  bool urgente = c.pedido && ehPrioridadeAlta(*c.pedido);
  cabecalho("Chamado - " SALA_NOME, urgente ? C_VERMELHO : C_TOPO);
  tft_.fillRect(0, Y_MENU, LARG_TELA, ALT_TELA - Y_MENU, C_FUNDO);

  // cartao com o pedido
  uint16_t cor = c.pedido ? corDoItem(*c.pedido) : C_SUAVE;
  tft_.fillRoundRect(12, 48, LARG_TELA - 24, 56, 8, C_CARTAO);
  tft_.fillRoundRect(12, 48, 8, 56, 4, cor);
  textoCentro(82, c.pedido ? c.pedido->descricao : "", &FreeSansBold12pt7b, C_TEXTO);

  // andamento
  String txt; uint16_t corTxt = C_AMARELO;
  switch (c.estado) {
    case AGUARDANDO:
      if (c.envioPendente)                    { txt = "Sem rede: chamado na fila"; corTxt = C_LARANJA; }
      else if (c.tentativas >= MAX_TENTATIVAS) { txt = "Sem resposta... aguarde";   corTxt = C_LARANJA; }
      else                                    { txt = "Enviado! Aguardando equipe"; }
      break;
    case A_CAMINHO: txt = "Seguranca a caminho!"; corTxt = C_AZUL;  break;
    case ATENDIDO:  txt = "Atendido. Obrigado!";  corTxt = C_VERDE; break;
    default:        txt = ""; break;
  }
  textoCentro(140, txt, &FreeSansBold9pt7b, corTxt);

  // linha do tempo: Enviado -> A caminho -> Atendido
  uint8_t passo = c.estado == AGUARDANDO ? 1 : c.estado == A_CAMINHO ? 2 : c.estado == ATENDIDO ? 3 : 0;
  const int16_t xs[3] = {40, 120, 200};
  const char* rotulos[3] = {"Enviado", "A caminho", "Atendido"};
  const int16_t yc = 184;
  for (uint8_t k = 0; k < 2; k++) {
    tft_.fillRect(xs[k] + 10, yc - 2, xs[k + 1] - xs[k] - 20, 4, (k + 1 < passo) ? C_VERDE : C_CARTAO);
  }
  for (uint8_t k = 0; k < 3; k++) {
    if (k + 1 < passo)       tft_.fillCircle(xs[k], yc, 10, C_VERDE);           // concluido
    else if (k + 1 == passo) tft_.fillCircle(xs[k], yc, 10, corTxt);            // etapa atual
    else { tft_.fillCircle(xs[k], yc, 10, C_FUNDO); tft_.drawCircle(xs[k], yc, 10, C_SUAVE); }
    int16_t w = strlen(rotulos[k]) * 6;
    textoPequeno(xs[k] - w / 2, yc + 16, rotulos[k], k < passo ? C_TEXTO : C_SUAVE);
  }

  desenharBotoesStatus(c);
}

// Pergunta antes de trocar o pedido em andamento (D5). Comeca no "Nao", para um toque por engano
// nao cancelar o pedido que ja esta com a equipe.
void TelaTft::desenharConfirmacao(const ContextoTela& c, const Item& novo, uint8_t cursor, bool soBotoes) {
  if (!soBotoes) {
    cabecalho("Trocar o pedido?", C_LARANJA);
    tft_.fillRect(0, Y_MENU, LARG_TELA, ALT_TELA - Y_MENU, C_FUNDO);

    textoPequeno(16, 50, "Pedido em andamento:", C_SUAVE);
    tft_.fillRoundRect(12, 62, LARG_TELA - 24, 46, 8, C_CARTAO);
    tft_.fillRoundRect(12, 62, 8, 46, 4, c.pedido ? corDoItem(*c.pedido) : C_SUAVE);
    textoCentro(91, c.pedido ? c.pedido->descricao : "", &FreeSansBold9pt7b, C_TEXTO);

    textoPequeno(16, 124, "Trocar por:", C_SUAVE);
    tft_.fillRoundRect(12, 136, LARG_TELA - 24, 46, 8, C_CARTAO);
    tft_.fillRoundRect(12, 136, 8, 46, 4, corDoItem(novo));
    textoCentro(165, novo.descricao, &FreeSansBold9pt7b, C_TEXTO);

    textoCentro(212, "O pedido atual sera cancelado.", &FreeSans9pt7b, C_AMARELO);
  }
  botaoTela(12, ALT_TELA - 64, 104, 40, "Nao", cursor == 0, C_TOPO);
  botaoTela(124, ALT_TELA - 64, 104, 40, "Sim", cursor == 1, C_LARANJA);
}

void TelaTft::mensagem(const char* linha1, const char* linha2) {
  String l1 = linha1, l2 = linha2;
  l1.trim(); l2.trim();
  bool urgente = l1.indexOf("EMERG") >= 0;
  tft_.fillRoundRect(12, 104, LARG_TELA - 24, 112, 12, urgente ? C_VERMELHO : C_CARTAO);
  tft_.drawRoundRect(12, 104, LARG_TELA - 24, 112, 12, urgente ? C_TEXTO : C_TOPO);
  const GFXfont* f1 = larguraTexto(l1, &FreeSansBold12pt7b) > LARG_TELA - 40 ? &FreeSansBold9pt7b : &FreeSansBold12pt7b;
  if (l2.length()) {
    textoCentro(152, l1, f1, C_TEXTO);
    textoCentro(186, l2, &FreeSans9pt7b, urgente ? C_TEXTO : C_SUAVE);
  } else {
    textoCentro(168, l1, f1, C_TEXTO);
  }
}

void TelaTft::atualizarIconeRede() {
  tft_.fillRect(LARG_TELA - 36, 2, 34, 28, corCabecalho_);
  iconeRede(LARG_TELA - 32, 7);
}
