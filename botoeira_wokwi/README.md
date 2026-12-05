# Botoeira Inteligente - Hub Goiás (Wokwi)

Protótipo de botoeira de acionamento de segurança: **ESP32 + TFT ILI9341 + Wi-Fi + MQTT**, simulado no **Wokwi** dentro do VS Code.

Arquitetura: **monólito modular** com portas e adaptadores — veja [docs/adr/0001-arquitetura-modular.md](docs/adr/0001-arquitetura-modular.md).

## Estrutura

```
src/
  main.cpp          raiz de composição (liga os módulos)
  config/           Config.h (sala, rede, pinos, tempos), Log.h
  dominio/          regras puras: Estado, Menu/Catalogo, Navegacao
  aplicacao/        casos de uso: ChamadoService, MenuController
    portas/         interfaces (IMensageria, ITela, ISom, IRelogio, ...)
  adaptadores/      hardware e rede (implementam as portas)
    entrada/        Botao
    saida/          TelaTft, Leds, Buzzer
    rede/           Rede (Wi-Fi + MQTT), RelogioNtp
test/               testes no PC (Unity): test_navegacao, test_chamado
tools/              verificar_arquitetura.py
docs/               adr/ (decisões), legado/ (versão monolítica original)
platformio.ini  diagram.json  wokwi.toml  libraries.txt
```

Regra de dependência: `adaptadores → aplicacao → dominio` (nunca o contrário). Conferir com:

```
python tools/verificar_arquitetura.py
```

## Ligações (pinos) — definidos em `src/config/Config.h`

| Peça | GPIO |
|---|---|
| Botão CIMA / BAIXO / OK (`INPUT_PULLUP`, outro lado no GND) | 13 / 12 / 14 |
| LED azul (rede) / vermelho (aguardando) / verde (atendido) | 33 / 25 / 32 |
| Buzzer | 26 |
| TFT: CS / DC / RST | 15 / 2 / 4 |
| TFT: MOSI / SCK / MISO | 23 / 18 / 19 |

Se mudar um pino em `Config.h`, atualize também o `diagram.json`.

## Como rodar no VS Code

1. Instale as extensões **PlatformIO IDE** e **Wokwi Simulator** (a Wokwi pede uma licença gratuita: `F1` → *Wokwi: Request a Free License*).
2. Abra esta pasta (`botoeira_wokwi`) como projeto no PlatformIO.
3. Compile: `PlatformIO: Build` (gera `.pio/build/esp32/firmware.bin`).
4. `F1` → **Wokwi: Start Simulator**.

> Wi-Fi no simulador: a rede `Wokwi-GUEST` dá acesso à internet, então o ESP32 conecta no `broker.hivemq.com` de verdade.

## Testes (sem placa)

```
pio test -e native
```

Compila só `dominio/` + `aplicacao/` no PC, com portas falsas (sem rede, sem tela).

## Testar a resposta da segurança

Publique no tópico `hubgoias7f3a/botoeira/sala-03/resposta` (ex.: MQTT Explorer / HiveMQ web client):

- `a_caminho` → LED verde pisca, tela mostra "Segurança a caminho!"
- `concluido` → LED verde fixo, tela mostra "Atendido"

Os chamados saem em `hubgoias7f3a/botoeira/chamados` (JSON) e `.../alertas` (texto).

## Observações

- O broker `broker.hivemq.com` é **público**: qualquer pessoa pode ler/publicar nos tópicos. Serve só para o protótipo; em produção use broker próprio com TLS e autenticação por dispositivo.
- Para outra sala, altere `SALA_ID` e `SALA_NOME` em `src/config/Config.h`.
- `docs/legado/main_monolitico.cpp.txt` guarda a versão de arquivo único (referência; pode apagar quando validar a nova estrutura).
- Wokwi online (wokwi.com) não suporta essa estrutura em pastas de forma prática; use o VS Code + PlatformIO.
