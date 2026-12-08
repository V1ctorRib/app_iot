#!/usr/bin/env python3
"""Fitness function da arquitetura modular (ver docs/adr/0001-arquitetura-modular.md).

Falha (exit 1) se algum #include violar a regra de dependencia:

    adaptadores  ->  aplicacao  ->  dominio        (config/ e transversal)

Uso:  python tools/verificar_arquitetura.py
"""
import re
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
INCLUDE = re.compile(r'^\s*#\s*include\s*([<"])([^>"]+)[>"]')

# Includes de plataforma/biblioteca proibidos dentro do nucleo (dominio/aplicacao).
PLATAFORMA = ("Arduino.h", "WiFi", "PubSubClient", "Adafruit", "Wire.h", "SPI.h", "Fonts/", "Preferences", "nvs")

# modulo -> modulos de src/ que ele PODE incluir (alem dele mesmo)
PERMITIDO = {
    "dominio":     {"config"},
    "aplicacao":   {"config", "dominio"},
    "adaptadores": {"config", "dominio", "aplicacao"},
    "config":      set(),
}
# Excecao documentada: unico ponto do nucleo que toca em Arduino.h
EXCECOES_ARDUINO = {"config/Log.h"}
# Arquivos locais fora do git (rede da placa): podem faltar, o Config.h tem o valor padrao.
OPCIONAIS = {"config/Segredos.h"}


def modulo(caminho: Path) -> str | None:
    rel = caminho.relative_to(SRC)
    return rel.parts[0] if len(rel.parts) > 1 else None   # main.cpp -> None (sem restricao)


def main() -> int:
    erros = []
    for arq in sorted(SRC.rglob("*")):
        if arq.suffix not in (".h", ".cpp") or not arq.is_file():
            continue
        mod = modulo(arq)
        if mod is None:
            continue
        rel = arq.relative_to(SRC).as_posix()
        for n, linha in enumerate(arq.read_text(encoding="utf-8").splitlines(), 1):
            m = INCLUDE.match(linha)
            if not m:
                continue
            tipo, inc = m.groups()
            alvo = inc.split("/")[0]
            if (SRC / inc).is_file():                       # include interno (raiz = src/)
                if alvo != mod and alvo not in PERMITIDO.get(mod, set()):
                    erros.append(f"{rel}:{n}: '{mod}' nao pode depender de '{alvo}' ({inc})")
                if mod == "adaptadores" and alvo == "adaptadores":
                    if Path(inc).parts[1] != Path(rel).parts[1]:
                        erros.append(f"{rel}:{n}: adaptador nao pode incluir outro adaptador ({inc})")
            elif mod in ("dominio", "aplicacao") and rel not in EXCECOES_ARDUINO:
                if any(inc.startswith(p) for p in PLATAFORMA):
                    erros.append(f"{rel}:{n}: nucleo ({mod}) nao pode incluir biblioteca de plataforma ({inc})")
            elif tipo == '"' and not (SRC / inc).is_file() and "/" in inc and inc not in OPCIONAIS:
                erros.append(f"{rel}:{n}: include nao encontrado em src/: {inc}")

    if erros:
        print("VIOLACOES DA ARQUITETURA:")
        print("\n".join("  " + e for e in erros))
        return 1
    print("Arquitetura OK: nenhuma violacao da regra de dependencia.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
