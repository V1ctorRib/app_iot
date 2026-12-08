// Junta varias capturas da tela numa folha (usada por gerar.sh para docs/telas/).
//   swift folha.swift <saida.png> <colunas> <escala> <imagens...>
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers
let a = CommandLine.arguments
let saida = a[1], cols = Int(a[2])!, esc = Double(a[3])!
let imgs = a[4...].map { p -> CGImage in
  let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: p) as CFURL, nil)!
  return CGImageSourceCreateImageAtIndex(s, 0, nil)! }
let w = Int(240 * esc), h = Int(320 * esc), gap = 12
let rows = (imgs.count + cols - 1) / cols
let W = cols * w + (cols + 1) * gap, H = rows * h + (rows + 1) * gap
let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.setFillColor(red: 0.5, green: 0.5, blue: 0.5, alpha: 1); ctx.fill(CGRect(x: 0, y: 0, width: W, height: H))
ctx.interpolationQuality = .none
for (i, im) in imgs.enumerated() {
  let c = i % cols, r = i / cols
  ctx.draw(im, in: CGRect(x: gap + c * (w + gap), y: H - (gap + r * (h + gap)) - h, width: w, height: h))
}
let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: saida) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(d, ctx.makeImage()!, nil); CGImageDestinationFinalize(d)
