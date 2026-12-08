# ADR-0002: Entrada por joystick no lugar dos três botões, sem LEDs e sem buzzer

- **Status:** aceito
- **Data:** 2026-12-07

## Contexto

A sala navegava com três botões físicos (CIMA, BAIXO e OK), e a botoeira tinha três LEDs de status e
um buzzer. No teste com a tela TFT de 2,8" que o Bruno montou
([brunomcalura/botoeira-iot-tft-28](https://github.com/brunomcalura/botoeira-iot-tft-28)), a
navegação passou a ser feita com um joystick analógico (KY-023): o eixo Y move a seleção e o clique
envia. Decidimos levar o joystick para este firmware e tirar os botões. Os LEDs e o buzzer não são
mais usados no projeto e também saíram: o andamento do chamado aparece só na tela.

O que aproveitamos do teste do Bruno:

- os eixos no **ADC1** (VRy no GPIO 34 e VRx no GPIO 35), porque o ADC2 não lê com o Wi-Fi ligado;
- a leitura de 12 bits com atenuação de 11 dB e o clique em `INPUT_PULLUP`;
- os limiares: ele considerava 950 e 3150 (cerca de 1100 do centro) como direção;
- o clique valendo ao apertar, com uma trava até soltar;
- a chave para inverter o eixo, já que cada módulo pode subir num sentido.

O que fazemos diferente:

- o clique foi para o **GPIO 27** (o 32 era o LED verde quando a decisão foi tomada). Sem os LEDs,
  ele voltou para o **GPIO 32**, o mesmo da montagem do Bruno, junto com os pinos da tela (CS 13,
  DC 14, RESET 22): a mesma placa serve aos dois firmwares;
- a zona morta tem **histerese** (ativa a 1100 do centro e só solta abaixo de 700), e o centro é
  medido ao ligar;
- os **dois eixos** funcionam, e segurar para cima ou para baixo **repete**, como os botões faziam;
- o clique também é visto por **interrupção**, para não se perder com o loop travado.

## Decisão

- **`aplicacao/InterpretadorJoystick`** (C++ puro, testado no PC) recebe as leituras cruas e devolve
  um `ComandoJoystick`: direção (cima, baixo, esquerda, direita), se ela é repetição, clique e o
  gesto de reinício. Fica em `aplicacao/` e não no adaptador para ter teste nativo (o `env:native`
  só compila `dominio/` e `aplicacao/`).
- **`adaptadores/entrada/Joystick`** só lê os pinos (`analogRead` e `digitalRead`), mede o centro ao
  ligar e anota, por interrupção, o aperto que acontecer entre duas leituras.
- O **`main.cpp`** liga os comandos ao `MenuController`:

| Joystick                              | Ação                                                                |
| ------------------------------------- | ------------------------------------------------------------------- |
| cima / baixo                          | `aoMover(-1/+1)`, como CIMA e BAIXO. Segurar rola a lista do menu.  |
| esquerda / direita                    | `aoLado(-1/+1)`: nas telas com dois botões (Cancelar \| Menu, Não \| Sim) escolhe o do lado; no menu, a esquerda volta do submenu e a direita entra no submenu do cursor |
| clique (ao apertar)                   | `aoSelecionar()`, como o OK                                         |
| clique + alavanca para baixo por 5 s  | reinício de depuração, só no build do Wokwi                         |

Regras do clique, todas com teste nativo:

- **Vale ao apertar**, uma vez, e só vale de novo depois de `DEBOUNCE_MS` solto. Segurar o botão
  (a pessoa nervosa na emergência) não perde o clique.
- **Não se perde com o loop travado.** A reconexão do MQTT pode travar o loop por segundos; a
  interrupção anota o aperto e ele vale na próxima leitura.
- **Botão preso ao ligar não clica** até ser solto.
- **Nunca vem junto com uma direção.** Com o botão apertado a alavanca não navega, e depois do
  clique ela só navega ao passar pelo centro: soltar com o polegar escorregando para o lado não
  troca "Não" por "Sim".
- **Só o clique envia um pedido.** Os lados nunca selecionam um pedido.

Nas telas de duas opções, a **repetição** de quem segura cima ou baixo é ignorada: alternaria Não e
Sim sem parar. No menu ela continua rolando a lista.

O **reinício de depuração** pede duas entradas ao mesmo tempo (clique e alavanca toda para baixo
por 5 s), que ninguém faz sem querer, e só existe no build do Wokwi.

Há **dois builds** no `platformio.ini`:

- `wokwi` (padrão): sentido dos eixos do simulador e reinício de depuração ligado;
- `esp32`: placa física do piloto, com o sentido do KY-023 e sem o reinício.

A versão com botões fica em [`docs/legado/botoes/`](../legado/botoes/README.md). O **contrato MQTT
não muda**: só a entrada local, a navegação e os avisos locais (LEDs e som) mudaram.

## Consequências

- O `MenuController` ganhou `aoLado` e o parâmetro `repeticao` em `aoMover`. A porta `ISom` e os
  adaptadores `Buzzer` e `Leds` saíram; `ChamadoService` e `MenuController` não recebem mais o som.
- O sentido dos eixos depende do módulo. No Wokwi, VERT vai a 4095 em cima e HORZ vai a 0 na
  direita. No módulo do Bruno, cima era o valor baixo; o eixo X ainda precisa ser conferido na placa
  (`JOY_DIREITA_E_ALTO` no `Config.h`).
- O gesto de reinício no Wokwi seleciona o item do cursor no clique que o começa. Na tela do
  andamento o cursor fica no "Menu", então o efeito é só voltar ao menu antes de reiniciar.
- A reconexão do MQTT travava o loop (o `connect` do PubSubClient bloqueia). O clique já não se
  perdia, mas a tela ficava parada nesse tempo. A conexão saiu do loop principal no
  [ADR-0003](0003-conexao-mqtt-fora-do-loop.md).
