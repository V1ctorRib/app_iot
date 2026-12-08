// Gera as fontes da tela (formato lv_font_fmt_txt da LVGL 8.3) a partir dos arquivos de fonte,
// usando o CoreText do macOS. Nao precisa instalar nada: so o Swift que vem com o Xcode.
//
//   cd firmware && swift tools/gerar_fontes.swift
//
// Saida: src/adaptadores/saida/fontes/*.c (versionados; o build nao roda este script).
// Texto: Figtree do Base Nuvem (design-system/fonts), com os acentos do portugues.
// Icones: Font Awesome 5 Free (Solid), o mesmo arquivo que a LVGL usa nos LV_SYMBOL_*.
import CoreGraphics
import CoreText
import Foundation

let raiz = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let figtree = raiz.appendingPathComponent("../design-system/fonts/figtree-latin-wght-normal.woff2")
let awesome = raiz.appendingPathComponent(
  ".pio/libdeps/wokwi/lvgl/scripts/built_in_font/FontAwesome5-Solid+Brands+Regular.woff")
let destino = raiz.appendingPathComponent("src/adaptadores/saida/fontes")

// ASCII imprimivel e os acentos do portugues (mais alguns sinais de pontuacao)
let textoPt: [UInt32] = Array(0x20...0x7E)
  + "áàâãçéêíóôõúüÁÀÂÃÇÉÊÍÓÔÕÚ·–—…•°ºª".unicodeScalars.map { $0.value }

// Icones (codigos do Font Awesome 5). O nome aqui vira o #define em fontes/Icones.h.
let icones: [(String, UInt32)] = [
  ("AR", 0xF2DC), ("ESCUDO", 0xF505), ("FERRAMENTA", 0xF0AD), ("VASSOURA", 0xF51A),
  ("WIFI", 0xF1EB), ("ALERTA", 0xF071), ("LIGAR", 0xF011), ("DESLIGAR", 0xF204),
  ("FRIO", 0xF76B), ("QUENTE", 0xF769), ("LAMPADA", 0xF0EB), ("TV", 0xF26C),
  ("TOMADA", 0xF1E6), ("PORTA", 0xF52A), ("OUTRO", 0xF141), ("VOLTAR", 0xF060),
  ("SETA_DIR", 0xF054), ("SINO", 0xF0F3), ("OK", 0xF00C), ("FECHAR", 0xF00D),
  ("RELOGIO", 0xF017), ("CAMINHANDO", 0xF554), ("ENVIADO", 0xF1D8), ("TROCAR", 0xF362),
  ("AMPULHETA", 0xF252), ("INFO", 0xF129), ("SETAS_V", 0xF338), ("CLIQUE", 0xF192),
  ("SERVIDOR", 0xF233), ("NUVEM", 0xF0C2), ("PREDIO", 0xF1AD), ("SETA_BAIXO", 0xF063),
  ("SETA_ESQ", 0xF053),
]

struct Fonte {
  let nome: String
  let arquivo: URL
  let tamanho: CGFloat
  let peso: CGFloat?        // eixo wght da fonte variavel
  let codigos: [UInt32]
  let reserva: String?      // fonte usada quando falta um caractere (os icones no meio do texto)
  let kerning: Bool
}

let codigosIcones = icones.map { $0.1 }
let fontes = [
  Fonte(nome: "figtree_12", arquivo: figtree, tamanho: 12, peso: 500, codigos: textoPt, reserva: "icones_16", kerning: true),
  Fonte(nome: "figtree_14", arquivo: figtree, tamanho: 14, peso: 450, codigos: textoPt, reserva: "icones_16", kerning: true),
  Fonte(nome: "figtree_16", arquivo: figtree, tamanho: 16, peso: 500, codigos: textoPt, reserva: "icones_16", kerning: true),
  Fonte(nome: "figtree_16_forte", arquivo: figtree, tamanho: 16, peso: 650, codigos: textoPt, reserva: "icones_16", kerning: true),
  Fonte(nome: "figtree_20", arquivo: figtree, tamanho: 20, peso: 650, codigos: textoPt, reserva: "icones_16", kerning: true),
  Fonte(nome: "figtree_28", arquivo: figtree, tamanho: 28, peso: 700, codigos: textoPt, reserva: "icones_16", kerning: true),
  Fonte(nome: "icones_16", arquivo: awesome, tamanho: 16, peso: nil, codigos: codigosIcones, reserva: nil, kerning: false),
  Fonte(nome: "icones_32", arquivo: awesome, tamanho: 32, peso: nil, codigos: codigosIcones, reserva: nil, kerning: false),
]

func abrir(_ f: Fonte) -> CTFont {
  guard let dados = try? Data(contentsOf: f.arquivo),
        let descs = CTFontManagerCreateFontDescriptorsFromData(dados as CFData) as? [CTFontDescriptor],
        var desc = descs.first
  else { fatalError("Nao abriu \(f.arquivo.path)") }
  if let peso = f.peso {
    let wght = 0x7767_6874   // 'wght'
    desc = CTFontDescriptorCreateCopyWithAttributes(
      desc, [kCTFontVariationAttribute: [wght: peso]] as CFDictionary)
  }
  return CTFontCreateWithFontDescriptor(desc, f.tamanho, nil)
}

struct Glifo {
  var codigo: UInt32
  var avanco: CGFloat
  var w = 0, h = 0, ofsX = 0, ofsY = 0
  var pixels: [UInt8] = []   // 0..15, linha a linha de cima para baixo
}

func glifoDe(_ fonte: CTFont, _ codigo: UInt32) -> (CGGlyph, Glifo)? {
  var unidades = Array(String(UnicodeScalar(codigo)!).utf16)
  var glifos = [CGGlyph](repeating: 0, count: unidades.count)
  guard CTFontGetGlyphsForCharacters(fonte, &unidades, &glifos, unidades.count), glifos[0] != 0 else { return nil }
  var g = glifos[0]
  var avanco = CGSize.zero
  CTFontGetAdvancesForGlyphs(fonte, .horizontal, &g, &avanco, 1)
  var r = Glifo(codigo: codigo, avanco: avanco.width)
  let caixa = CTFontGetBoundingRectsForGlyphs(fonte, .horizontal, &g, nil, 1)
  if caixa.isEmpty || caixa.width < 0.01 { return (g, r) }

  // Rasteriza com 1 px de folga e depois corta o que ficou vazio
  let x0 = Int(floor(caixa.minX)) - 1, y0 = Int(floor(caixa.minY)) - 1
  let w = Int(ceil(caixa.maxX)) + 1 - x0, h = Int(ceil(caixa.maxY)) + 1 - y0
  var buf = [UInt8](repeating: 0, count: w * h)
  let ctx = CGContext(data: &buf, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w,
                      space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
  ctx.setAllowsFontSmoothing(false)
  ctx.setShouldSmoothFonts(false)
  ctx.setAllowsAntialiasing(true)
  ctx.setShouldAntialias(true)
  ctx.setAllowsFontSubpixelPositioning(false)
  ctx.setFillColor(gray: 1, alpha: 1)
  var pos = CGPoint(x: CGFloat(-x0), y: CGFloat(-y0))
  CTFontDrawGlyphs(fonte, &g, &pos, 1, ctx)

  // buf: linha 0 = topo da imagem. Acha o retangulo com tinta.
  var minX = w, maxX = -1, minY = h, maxY = -1
  for y in 0..<h { for x in 0..<w where buf[y * w + x] >= 8 {
    minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
  } }
  if maxX < 0 { return (g, r) }
  r.w = maxX - minX + 1
  r.h = maxY - minY + 1
  r.ofsX = x0 + minX
  r.ofsY = y0 + (h - 1 - maxY)          // base do retangulo em relacao a linha de base, para cima
  for y in minY...maxY { for x in minX...maxX {
    r.pixels.append(UInt8((Int(buf[y * w + x]) + 8) / 17))   // 0..255 -> 0..15
  } }
  return (g, r)
}

func kerningEntre(_ fonte: CTFont, _ a: UInt32, _ b: UInt32, _ avA: CGFloat, _ avB: CGFloat) -> CGFloat {
  let s = String(UnicodeScalar(a)!) + String(UnicodeScalar(b)!)
  let attr = NSAttributedString(string: s, attributes: [
    NSAttributedString.Key(kCTFontAttributeName as String): fonte,
    NSAttributedString.Key(kCTLigatureAttributeName as String): 0,
  ])
  let linha = CTLineCreateWithAttributedString(attr)
  return CGFloat(CTLineGetTypographicBounds(linha, nil, nil, nil)) - avA - avB
}

func gerar(_ f: Fonte) {
  let fonte = abrir(f)
  var glifos: [Glifo] = []
  var faltando: [String] = []
  for c in f.codigos.sorted() {
    if let (_, gl) = glifoDe(fonte, c) { glifos.append(gl) } else { faltando.append(String(format: "U+%04X", c)) }
  }
  if !faltando.isEmpty { print("  \(f.nome): sem glifo para \(faltando.joined(separator: " "))") }

  // Bitmaps de 4 bpp, cada glifo comecando num byte novo, linhas emendadas
  var bitmap: [UInt8] = []
  var indices: [Int] = []
  for g in glifos {
    indices.append(bitmap.count)
    var i = 0
    while i < g.pixels.count {
      let alto = g.pixels[i], baixo: UInt8 = i + 1 < g.pixels.count ? g.pixels[i + 1] : 0
      bitmap.append(alto << 4 | baixo)
      i += 2
    }
  }

  let subida = CTFontGetAscent(fonte), descida = CTFontGetDescent(fonte)
  var topo = Int(ceil(subida)), base = Int(ceil(descida))
  for g in glifos where g.h > 0 {              // acentos de maiusculas podem passar da subida
    topo = max(topo, g.ofsY + g.h)
    base = max(base, -g.ofsY)
  }

  // Tabela de caracteres: faixas continuas viram FORMAT0_TINY; o resto (icones) vira uma SPARSE_TINY
  var cmaps: [String] = []
  var listas: [String] = []
  if f.kerning {
    var i = 0
    while i < glifos.count {
      var j = i
      while j + 1 < glifos.count && glifos[j + 1].codigo == glifos[j].codigo + 1 { j += 1 }
      cmaps.append("    {.range_start = \(glifos[i].codigo), .range_length = \(j - i + 1), .glyph_id_start = \(i + 1), .unicode_list = NULL, .glyph_id_ofs_list = NULL, .list_length = 0, .type = LV_FONT_FMT_TXT_CMAP_FORMAT0_TINY}")
      i = j + 1
    }
  } else {
    let inicio = glifos.first!.codigo
    listas.append("static const uint16_t unicode_list_0[] = {\n    " +
      glifos.map { String(format: "0x%x", $0.codigo - inicio) }.joined(separator: ", ") + "\n};\n")
    cmaps.append("    {.range_start = \(inicio), .range_length = \(glifos.last!.codigo - inicio + 1), .glyph_id_start = 1, .unicode_list = unicode_list_0, .glyph_id_ofs_list = NULL, .list_length = \(glifos.count), .type = LV_FONT_FMT_TXT_CMAP_SPARSE_TINY}")
  }

  // Kerning em pares, so entre letras e pontuacao ASCII (id do glifo < 256)
  var pares: [(UInt8, UInt8, Int8)] = []
  if f.kerning {
    for (ia, a) in glifos.enumerated() where a.codigo < 0x7F && ia + 1 < 256 {
      for (ib, b) in glifos.enumerated() where b.codigo < 0x7F && b.codigo > 0x20 && ib + 1 < 256 {
        let k = kerningEntre(fonte, a.codigo, b.codigo, a.avanco, b.avanco)
        let v = Int((k * 16).rounded())
        if abs(v) >= 4 { pares.append((UInt8(ia + 1), UInt8(ib + 1), Int8(max(-128, min(127, v))))) }
      }
    }
  }

  var c = """
  /*
   * \(f.nome): gerada por tools/gerar_fontes.swift. Nao edite a mao: rode o script de novo.
   * Fonte: \(f.arquivo.lastPathComponent), \(Int(f.tamanho)) px\(f.peso.map { ", peso \(Int($0))" } ?? ""), 4 bpp.
   */
  #include "lvgl.h"

  \(f.reserva.map { "extern const lv_font_t \($0);\n" } ?? "")
  static LV_ATTRIBUTE_LARGE_CONST const uint8_t glyph_bitmap[] = {

  """
  for i in stride(from: 0, to: bitmap.count, by: 16) {
    c += "    " + bitmap[i..<min(i + 16, bitmap.count)].map { String(format: "0x%02x", $0) }.joined(separator: ", ") + ",\n"
  }
  c += "};\n\nstatic const lv_font_fmt_txt_glyph_dsc_t glyph_dsc[] = {\n"
  c += "    {.bitmap_index = 0, .adv_w = 0, .box_w = 0, .box_h = 0, .ofs_x = 0, .ofs_y = 0} /* id 0 reservado */,\n"
  for (i, g) in glifos.enumerated() {
    let adv = Int((g.avanco * 16).rounded())
    c += "    {.bitmap_index = \(indices[i]), .adv_w = \(adv), .box_w = \(g.w), .box_h = \(g.h), .ofs_x = \(g.ofsX), .ofs_y = \(g.ofsY)} /* U+\(String(format: "%04X", g.codigo)) */,\n"
  }
  c += "};\n\n" + listas.joined() + "\nstatic const lv_font_fmt_txt_cmap_t cmaps[] = {\n" + cmaps.joined(separator: ",\n") + "\n};\n\n"
  if !pares.isEmpty {
    c += "static const uint8_t kern_pair_glyph_ids[] = {\n"
    for i in stride(from: 0, to: pares.count, by: 8) {
      c += "    " + pares[i..<min(i + 8, pares.count)].map { "\($0.0), \($0.1)" }.joined(separator: ", ") + ",\n"
    }
    c += "};\n\nstatic const int8_t kern_pair_values[] = {\n"
    for i in stride(from: 0, to: pares.count, by: 16) {
      c += "    " + pares[i..<min(i + 16, pares.count)].map { "\($0.2)" }.joined(separator: ", ") + ",\n"
    }
    c += "};\n\nstatic const lv_font_fmt_txt_kern_pair_t kern_pairs = {\n"
    c += "    .glyph_ids = kern_pair_glyph_ids, .values = kern_pair_values, .pair_cnt = \(pares.count), .glyph_ids_size = 0\n};\n\n"
  }
  c += """
  static lv_font_fmt_txt_glyph_cache_t cache;
  static const lv_font_fmt_txt_dsc_t font_dsc = {
      .glyph_bitmap = glyph_bitmap,
      .glyph_dsc = glyph_dsc,
      .cmaps = cmaps,
      .kern_dsc = \(pares.isEmpty ? "NULL" : "&kern_pairs"),
      .kern_scale = 16,
      .cmap_num = \(cmaps.count),
      .bpp = 4,
      .kern_classes = 0,
      .bitmap_format = 0,
      .cache = &cache
  };

  const lv_font_t \(f.nome) = {
      .get_glyph_dsc = lv_font_get_glyph_dsc_fmt_txt,
      .get_glyph_bitmap = lv_font_get_bitmap_fmt_txt,
      .line_height = \(topo + base),
      .base_line = \(base),
      .subpx = LV_FONT_SUBPX_NONE,
      .underline_position = -1,
      .underline_thickness = 1,
      .dsc = &font_dsc,
      .fallback = \(f.reserva.map { "&\($0)" } ?? "NULL"),
      .user_data = NULL
  };

  """
  try! c.write(to: destino.appendingPathComponent("\(f.nome).c"), atomically: true, encoding: .utf8)
  print("  \(f.nome).c: \(glifos.count) glifos, \(bitmap.count) bytes de bitmap, \(pares.count) pares de kerning, altura \(topo + base)")
}

try! FileManager.default.createDirectory(at: destino, withIntermediateDirectories: true)
print("Gerando fontes em \(destino.path)")
for f in fontes { gerar(f) }

// Cabecalho com as fontes e os icones (UTF-8 de cada codigo)
func utf8(_ c: UInt32) -> String {
  String(UnicodeScalar(c)!).utf8.map { String(format: "\\x%02X", $0) }.joined()
}
var h = """
#pragma once
// Fontes e icones da tela. Gerado por tools/gerar_fontes.swift: nao edite a mao.
#include "lvgl.h"

#ifdef __cplusplus
extern "C" {
#endif

"""
for f in fontes { h += "extern const lv_font_t \(f.nome);\n" }
h += "\n#ifdef __cplusplus\n}\n#endif\n\n// Icones (Font Awesome 5 Free, Solid). Use no texto de um rotulo, como os LV_SYMBOL_*.\n"
for (nome, c) in icones { h += "#define ICONE_\(nome) \"\(utf8(c))\"\n" }
try! h.write(to: destino.appendingPathComponent("Fontes.h"), atomically: true, encoding: .utf8)
print("  Fontes.h")
