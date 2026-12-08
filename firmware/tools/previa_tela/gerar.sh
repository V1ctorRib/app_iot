#!/bin/sh
# Compila a previa da tela no PC (clang) e grava um PNG de cada tela.
#   cd firmware && tools/previa_tela/gerar.sh [pasta de saida]
# Tambem junta as telas em tres folhas (menu, andamento, troca e avisos), as de docs/telas/:
#   tools/previa_tela/gerar.sh docs/telas   (e apague os PNGs soltos, se nao quiser versionar)
# Precisa da LVGL baixada pelo PlatformIO (rode "pio run -e wokwi" uma vez) e do sips (macOS).
set -e
cd "$(dirname "$0")/../.."
SAIDA="${1:-.pio/previa/telas}"
OBJ=.pio/previa/obj
LVGL=.pio/libdeps/wokwi/lvgl
[ -d "$LVGL" ] || { echo "LVGL nao encontrada em $LVGL: rode 'pio run -e wokwi' antes."; exit 1; }
mkdir -p "$OBJ" "$SAIDA"
FLAGS="-O1 -Iinclude -Isrc -I$LVGL -I$LVGL/src -DLV_CONF_INCLUDE_SIMPLE -w"

# A LVGL compila uma vez so (fica em .pio/previa/obj)
for c in $(find "$LVGL/src" -name '*.c'); do
  o="$OBJ/lvgl_$(echo "$c" | sed 's|/|_|g').o"
  [ -f "$o" ] || cc $FLAGS -c "$c" -o "$o" &
done
wait
for c in src/adaptadores/saida/fontes/*.c; do cc $FLAGS -c "$c" -o "$OBJ/$(basename "$c").o"; done

c++ -std=c++17 $FLAGS -o .pio/previa/previa tools/previa_tela/previa.cpp \
  src/adaptadores/saida/TelaLvgl.cpp src/dominio/Catalogo.cpp src/dominio/Navegacao.cpp "$OBJ"/*.o

rm -f "$SAIDA"/*.ppm
.pio/previa/previa "$SAIDA"
for p in "$SAIDA"/*.ppm; do sips -s format png "$p" --out "${p%.ppm}.png" >/dev/null && rm "$p"; done
cd "$SAIDA"
FOLHA="swift $OLDPWD/tools/previa_tela/folha.swift"
$FOLHA menu.png 3 1.5 01-*.png 02-*.png 03-*.png 04-*.png 05-*.png 06-*.png
$FOLHA andamento.png 3 1.5 07-*.png 08-*.png 09-*.png 10-*.png 11-*.png 12-*.png
$FOLHA troca-e-avisos.png 3 1.5 13-*.png 14-*.png 15-*.png 16-*.png 17-*.png 18-*.png
echo "Telas em $SAIDA"
