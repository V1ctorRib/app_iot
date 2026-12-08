# Botoeira Inteligente - Hub Goiás (Wokwi)

Protótipo de botoeira de acionamento de segurança: **ESP32 + TFT ILI9341 (LVGL) + Wi-Fi + MQTT**, simulado no **Wokwi** dentro do VS Code.

Arquitetura: **monólito modular** com portas e adaptadores — veja [docs/adr/0001-arquitetura-modular.md](docs/adr/0001-arquitetura-modular.md).

## Estrutura

```
src/
  main.cpp          raiz de composição (liga os módulos)
  config/           Config.h (sala, rede, pinos, tempos), Log.h
  dominio/          regras puras: Estado, Menu/Catalogo, Navegacao
  aplicacao/        casos de uso: ChamadoService, MenuController, InterpretadorJoystick
    portas/         interfaces (IMensageria, ITela, IRelogio, ...)
  adaptadores/      hardware e rede (implementam as portas)
    entrada/        Joystick (lê os pinos; a interpretação fica em aplicacao/InterpretadorJoystick)
    saida/          TelaLvgl (telas no visual do Base Nuvem), PainelIli9341, fontes/
    rede/           Rede (Wi-Fi + MQTT, conexão numa tarefa à parte), RelogioNtp
    armazenamento/  PersistenciaNvs (chamado e contador na flash)
test/               testes no PC (Unity): test_navegacao, test_chamado, test_menu, test_joystick, test_fiacao
  fakes/            portas falsas compartilhadas (mensageria, relogio, flash...)
tools/              verificar_arquitetura.py, gerar_fontes.swift, previa_tela/ (telas no PC)
docs/               adr/ (decisões), plano-tela.md, telas/ (capturas), legado/ (versões antigas)
include/lv_conf.h   configuração da LVGL
platformio.ini  diagram.json  wokwi.toml  libraries.txt
```

Regra de dependência: `adaptadores → aplicacao → dominio` (nunca o contrário). Conferir com:

```
python tools/verificar_arquitetura.py
```

## Ligações (pinos) — definidos em `src/config/Config.h`

| Peça | GPIO |
|---|---|
| Joystick VRy (VERT) / VRx (HORZ), no ADC1 | 34 / 35 |
| Joystick SW (SEL), `INPUT_PULLUP`, fecha no GND | 32 |
| Joystick VCC / GND | 3V3 / GND |
| TFT: CS / DC / RST | 13 / 14 / 22 |
| Touch do módulo: T_CS (não usado, fica em nível alto) | 21 |
| TFT: MOSI / SCK / MISO | 23 / 18 / 19 |

A fiação é a mesma da montagem do Bruno
([brunomcalura/botoeira-iot-tft-28](https://github.com/brunomcalura/botoeira-iot-tft-28)): a placa
dele roda este firmware sem trocar fios. Os LEDs, o buzzer e o botão de cancelar (GPIO 27) dessa
montagem ficam sem uso. O SPI da tela vai a 16 MHz, como lá, por causa dos fios da protoboard
(`TFT_SPI_HZ` no `Config.h`). Se mudar um pino em `Config.h`, atualize também o `diagram.json`. A botoeira não tem mais LEDs nem
buzzer: o andamento do chamado aparece só na tela.

## Como rodar no VS Code

1. Instale as extensões **PlatformIO IDE** e **Wokwi Simulator** (a Wokwi pede uma licença gratuita: `F1` → *Wokwi: Request a Free License*).
2. Abra esta pasta (`firmware`) como projeto no PlatformIO.
3. Compile: `PlatformIO: Build` (ou `pio run`). O padrão é o build do Wokwi, que gera
   `.pio/build/wokwi/firmware.bin`, o arquivo que o `wokwi.toml` carrega.
4. `F1` → **Wokwi: Start Simulator**. Ao ligar, o Serial mostra `[JOYSTICK] Centro x=... y=...`.

> **Compile de novo sempre que trocar de branch.** A extensão do Wokwi não compila: ela carrega o
> último `firmware.bin`. Se a tela não tiver acentos nem ícones coloridos, é um build velho.

Há dois builds no `platformio.ini`:

| Build   | Para                 | Sentido dos eixos             | Reinício de depuração |
| ------- | -------------------- | ----------------------------- | --------------------- |
| `wokwi` | simulador (padrão)   | o do joystick do Wokwi        | ligado                |
| `esp32` | placa física, piloto | o do KY-023 (confira na placa) | desligado          |

Na placa, a imagem sai **girada 180°**: a caixa impressa em 3D só encaixa a tela de cabeça para
baixo (`TELA_INVERTIDA` no `Config.h`). No Wokwi a tela fica na posição normal.

Gravar na placa: `pio run -e esp32 -t upload`.

**Wi-Fi da placa.** O nome e a senha da rede ficam num arquivo local, fora do git:

```
cp include/rede_local.exemplo.h include/rede_local.h   # e preencha WIFI_SSID e WIFI_PASS
```

O ESP32 só conecta em rede de **2,4 GHz**. Sem esse arquivo, a placa tenta a rede do simulador
(`Wokwi-GUEST`) e avisa no Serial. Se não conectar, o Serial diz o motivo a cada 10 s
("rede não encontrada", "a rede recusou: confira a senha"…). O build do Wokwi ignora o arquivo.

> Wi-Fi no simulador: a rede `Wokwi-GUEST` dá acesso à internet, então o ESP32 conecta no `broker.hivemq.com` de verdade.

> **Roteiro de teste completo no simulador:** [docs/roteiro-teste-wokwi.md](docs/roteiro-teste-wokwi.md).

## Tela

A tela usa a LVGL no visual do Base Nuvem ([ADR-0004](docs/adr/0004-tela-lvgl-base-nuvem.md) e
[plano-tela.md](docs/plano-tela.md)). Para ver as telas sem placa e sem simulador (macOS, depois de
um `pio run -e wokwi`, que baixa a LVGL):

```
tools/previa_tela/gerar.sh            # PNGs em .pio/previa/telas
```

As fontes (Figtree e ícones) ficam versionadas em `src/adaptadores/saida/fontes/`. Para mudar
tamanhos, pesos, caracteres ou ícones, edite e rode `swift tools/gerar_fontes.swift`.

## Navegação com o joystick

Veja o [ADR-0002](docs/adr/0002-entrada-por-joystick.md).

| Joystick                | O que faz                                                                  |
| ----------------------- | -------------------------------------------------------------------------- |
| cima / baixo            | move a seleção (segure para rolar a lista)                                 |
| esquerda / direita      | escolhe entre os dois botões da tela (Cancelar \| Menu, Não \| Sim); no menu, a esquerda volta do submenu e a direita entra nele |
| clique                  | seleciona (vale ao apertar, como o OK dos botões)                          |

Depois de um clique, a alavanca só volta a navegar quando passa pelo centro. No Wokwi, clique no
joystick para focar: as setas movem a alavanca e o espaço aperta o botão.

Se na placa o joystick navegar ao contrário, troque `JOY_CIMA_E_ALTO` ou `JOY_DIREITA_E_ALTO` nos
padrões do `Config.h` (os do build `esp32`). A versão antiga, com os botões CIMA, BAIXO e OK, está em
[docs/legado/botoes/](docs/legado/botoes/README.md).

## Testes (sem placa)

```
pio test -e native
```

Compila só `dominio/` + `aplicacao/` no PC, com portas falsas (sem rede, sem tela, sem flash).

## O chamado não se perde

Regras da Fase 2 (decisões D2, D3 e D5 em `docs/propostas/decisoes-pendentes.md` na raiz do repositório, que chega com a branch `chore/robustez`):

- **Chamado na flash.** O chamado em andamento (pedido, id, tentativas e estado) fica gravado na
  NVS do ESP32 (`Preferences`, namespace `botoeira`) e é apagado quando é atendido ou cancelado.
  Ao religar:
  - em **Aguardando**, a tela volta no andamento e a botoeira reenvia o **mesmo id**, com o número
    da tentativa maior que 1, assim que o broker conectar. O servidor trata como reenvio e não
    abre outro chamado;
  - em **A caminho**, a tela volta no andamento e só espera o "concluído".

  O contador de chamados também fica na flash, então o id nunca repete o de um chamado antigo.
  A gravação tem um número de versão: a de outra versão do firmware é descartada ao ligar.
- **A contagem de tentativas nunca volta a 1** no meio de um chamado, nem depois de uma queda de
  rede ou de um reinício. Com tentativa maior que 1, o servidor reconhece o reenvio: se o chamado
  já foi concluído, ele não abre outro e responde "concluido" de novo, e a tela sai do
  "Aguardando". O mesmo vale para a botoeira que religa em "A caminho" com o chamado já concluído.
- **Reenvio sem limite.** Sem resposta, reenvia a cada 30 s nas 3 primeiras tentativas e depois a
  cada 2 min (`TEMPO_REENVIO_LONGO_MS`), até alguém responder ou a sala cancelar. O número da
  tentativa para de subir em 99. A tela mostra "Sem resposta... aguarde".
- **Pergunta antes de trocar.** Com um pedido em andamento, escolher outro pedido abre a tela
  "Trocar o pedido?", que começa no **Não**. No **Sim**, a botoeira cancela o pedido atual e envia
  o novo. A **emergência** nunca pergunta. Sem toque por 30 s, a pergunta fecha sem trocar nada.
- **Cancelamento sem rede não se perde.** Cancelar ou trocar de pedido sem rede guarda o
  cancelamento na flash, antes de qualquer outra coisa. Quando o broker conecta, ele sai primeiro,
  antes do estado e do chamado novo, para o servidor cancelar o chamado em vez de só marcá-lo.
  Um chamado que nunca chegou a sair da botoeira não precisa de cancelamento.

### Testar o reinício no Wokwi

No build do Wokwi, **apertar o clique e, sem soltar, segurar a alavanca para baixo por 5 s**
reinicia a placa (`ESP.restart()`), já que o simulador não tem botão de reset. Só o clique seguro
não reinicia, e enquanto o clique está apertado a alavanca não navega. Roteiro:

1. Peça "Limpeza" e não responda.
2. Na tela do andamento (cursor no "Menu"), clique no joystick para focar, segure **espaço** e, sem
   soltar, a **seta para baixo** por 5 s. O espaço leva ao menu, e em seguida a placa reinicia.
3. A tela deve voltar em "Aguardando", e o Serial mostra `[FLASH] Chamado retomado`.
4. No backend, o chamado continua um só, com o reenvio registrado.

Se a tela voltar no menu, a NVS do simulador não sobreviveu ao reinício. Nesse caso, a
persistência fica coberta só pelos testes nativos até a botoeira física.

> **Piloto:** grave a botoeira com o build `esp32`, que não tem o gesto de reinício.

## Testar sem broker

A conexão com o broker roda numa tarefa separada ([ADR-0003](docs/adr/0003-conexao-mqtt-fora-do-loop.md)):
com o broker fora, a tela e o joystick continuam respondendo. Para conferir no Wokwi:

1. Em `Config.h`, troque `MQTT_BROKER` por um endereço que não responde, por exemplo `"10.255.255.1"`.
2. Compile e rode. O Serial mostra `[MQTT] Falhou (rc=-2). Nova tentativa em 5s.` a cada 5 s.
3. Enquanto isso, navegue com o joystick: o menu responde na hora.
4. Peça "Limpeza": a tela mostra "Sem rede: chamado na fila".
5. Volte `MQTT_BROKER` para `"broker.hivemq.com"` antes de fazer commit.

## Testar a resposta da segurança

Publique no tópico `hubgoias7f3a/botoeira/sala-03/resposta` (ex.: MQTT Explorer / HiveMQ web client):

- `a_caminho` → a tela mostra "Segurança a caminho!"
- `concluido` → a tela mostra "Atendido"

Os chamados saem em `hubgoias7f3a/botoeira/chamados` (JSON) e `.../alertas` (texto).

## Observações

- O broker `broker.hivemq.com` é **público**: qualquer pessoa pode ler/publicar nos tópicos. Serve só para o protótipo; em produção use broker próprio com TLS e autenticação por dispositivo.
- Para outra sala, altere `SALA_ID` e `SALA_NOME` em `src/config/Config.h`.
- `docs/legado/main_monolitico.cpp.txt` guarda a versão de arquivo único (referência; pode apagar quando validar a nova estrutura).
- Wokwi online (wokwi.com) não suporta essa estrutura em pastas de forma prática; use o VS Code + PlatformIO.
