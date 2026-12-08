# Botoeira Inteligente - Hub Goiás (Wokwi)

Protótipo de botoeira de acionamento de segurança: **ESP32 + TFT ILI9341 + Wi-Fi + MQTT**, simulado no **Wokwi** dentro do VS Code.

Arquitetura: **monólito modular** com portas e adaptadores — veja [docs/adr/0001-arquitetura-modular.md](docs/adr/0001-arquitetura-modular.md).

## Estrutura

```
src/
  main.cpp          raiz de composição (liga os módulos)
  config/           Config.h (sala, rede, pinos, tempos), Log.h
  dominio/          regras puras: Estado, Menu/Catalogo, Navegacao
  aplicacao/        casos de uso: ChamadoService, MenuController, InterpretadorJoystick
    portas/         interfaces (IMensageria, ITela, ISom, IRelogio, ...)
  adaptadores/      hardware e rede (implementam as portas)
    entrada/        Joystick (lê os pinos; a interpretação fica em aplicacao/InterpretadorJoystick)
    saida/          TelaTft, Leds, Buzzer
    rede/           Rede (Wi-Fi + MQTT), RelogioNtp
    armazenamento/  PersistenciaNvs (chamado e contador na flash)
test/               testes no PC (Unity): test_navegacao, test_chamado, test_menu, test_joystick
  fakes/            portas falsas compartilhadas (mensageria, relogio, flash...)
tools/              verificar_arquitetura.py
docs/               adr/ (decisões), legado/ (versão monolítica original e a versão com botões)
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
| Joystick SW (SEL), `INPUT_PULLUP`, fecha no GND | 27 |
| Joystick VCC / GND | 3V3 / GND |
| LED azul (rede) / vermelho (aguardando) / verde (atendido) | 33 / 25 / 32 |
| Buzzer | 26 |
| TFT: CS / DC / RST | 15 / 2 / 4 |
| TFT: MOSI / SCK / MISO | 23 / 18 / 19 |

Se mudar um pino em `Config.h`, atualize também o `diagram.json`.

## Como rodar no VS Code

1. Instale as extensões **PlatformIO IDE** e **Wokwi Simulator** (a Wokwi pede uma licença gratuita: `F1` → *Wokwi: Request a Free License*).
2. Abra esta pasta (`firmware`) como projeto no PlatformIO.
3. Compile: `PlatformIO: Build` (gera `.pio/build/esp32/firmware.bin`).
4. `F1` → **Wokwi: Start Simulator**.

> Wi-Fi no simulador: a rede `Wokwi-GUEST` dá acesso à internet, então o ESP32 conecta no `broker.hivemq.com` de verdade.

## Navegação com o joystick

Veja o [ADR-0002](docs/adr/0002-entrada-por-joystick.md).

| Joystick                | O que faz                                                                  |
| ----------------------- | -------------------------------------------------------------------------- |
| cima / baixo            | move a seleção (segure para rolar a lista)                                 |
| esquerda / direita      | escolhe entre os dois botões da tela (Cancelar \| Menu, Não \| Sim); no menu, a esquerda volta do submenu e a direita entra nele |
| clique                  | seleciona (vale ao soltar)                                                 |

Se o joystick navegar ao contrário, inverta `JOY_CIMA_E_ALTO` ou `JOY_DIREITA_E_ALTO` no
`Config.h`. A versão antiga, com os botões CIMA, BAIXO e OK, está em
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

Com `REINICIO_DEPURACAO 1` em `Config.h`, segurar **o clique do joystick por 5 s** reinicia a
placa (`ESP.restart()`), já que o simulador não tem botão de reset. O clique longo não seleciona
nada, e enquanto o clique está apertado a alavanca não navega. Roteiro:

1. Peça "Limpeza" e não responda.
2. Segure o clique do joystick por 5 s (no Wokwi, segure o centro do joystick).
3. A tela deve voltar em "Aguardando", e o Serial mostra `[FLASH] Chamado retomado`.
4. No backend, o chamado continua um só, com o reenvio registrado.

Se a tela voltar no menu, a NVS do simulador não sobreviveu ao reinício. Nesse caso, a
persistência fica coberta só pelos testes nativos até a botoeira física.

> **Piloto:** grave a botoeira com `REINICIO_DEPURACAO 0`. O padrão fica em 1 só para o teste no
> Wokwi, que não tem outro jeito de reiniciar a placa.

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
