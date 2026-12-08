# ADR-0002: Entrada por joystick no lugar dos três botões

- **Status:** aceito
- **Data:** 2026-12-07

## Contexto

A sala navegava com três botões físicos (CIMA, BAIXO e OK). No teste com a tela TFT de 2,8" que o
Bruno montou ([brunomcalura/botoeira-iot-tft-28](https://github.com/brunomcalura/botoeira-iot-tft-28)),
a navegação passou a ser feita com um joystick analógico (KY-023): o eixo Y move a seleção e o
clique do joystick envia. Decidimos levar o joystick para este firmware e tirar os botões.

O que aproveitamos do teste do Bruno:

- os eixos no **ADC1** (VRy no GPIO 34 e VRx no GPIO 35), porque o ADC2 não lê com o Wi-Fi ligado;
- a leitura de 12 bits com atenuação de 11 dB e o clique em `INPUT_PULLUP`;
- os limiares: ele considerava 950 e 3150 (cerca de 1100 do centro) como direção;
- a chave para inverter o eixo, já que cada módulo pode subir num sentido.

O que fazemos diferente:

- o clique vai para o **GPIO 27**, porque o 32 já é o LED verde aqui;
- a zona morta tem **histerese** (ativa a 1100 do centro e só solta abaixo de 700), e o centro é
  medido ao ligar;
- os **dois eixos** funcionam, e segurar para cima ou para baixo **repete**, como os botões faziam.

## Decisão

- **`aplicacao/InterpretadorJoystick`** (C++ puro, testado no PC) recebe as leituras cruas e devolve
  um `ComandoJoystick`: direção (cima, baixo, esquerda, direita), clique e clique longo. Fica em
  `aplicacao/` e não no adaptador para ter teste nativo (o `env:native` só compila `dominio/` e
  `aplicacao/`).
- **`adaptadores/entrada/Joystick`** só lê os pinos (`analogRead` e `digitalRead`) e mede o centro
  ao ligar.
- O **`main.cpp`** liga os comandos ao `MenuController`:

| Joystick                   | Ação                                                                     |
| -------------------------- | ------------------------------------------------------------------------ |
| cima / baixo               | `aoMover(-1/+1)`, como CIMA e BAIXO. Segurar rola a lista.               |
| esquerda / direita         | `aoLado(-1/+1)`: nas telas com dois botões (Cancelar \| Menu, Não \| Sim) escolhe o do lado; no menu, a esquerda volta do submenu e a direita entra no submenu do cursor |
| clique (ao soltar)         | `aoSelecionar()`, como o OK                                              |
| clique seguro por 5 s      | reinício de depuração (`REINICIO_DEPURACAO`), no lugar de CIMA + BAIXO   |

- **Só o clique envia um pedido.** Os lados nunca selecionam um pedido.
- O clique vale **ao soltar**. Assim, segurar o botão para o reinício de depuração não seleciona
  nada antes. Enquanto o clique está apertado, a alavanca não navega (apertar costuma mexer a
  alavanca sem querer).
- A versão com botões fica em [`docs/legado/botoes/`](../legado/botoes/README.md).
- O **contrato MQTT não muda**: só a entrada local e a navegação mudaram.

## Consequências

- O `MenuController` ganhou `aoLado`. O resto da navegação continua igual, então os testes do menu
  e do chamado não mudaram.
- O sentido dos eixos depende do módulo. No Wokwi, VERT vai a 4095 em cima e HORZ vai a 0 na
  direita (`JOY_CIMA_E_ALTO = true`, `JOY_DIREITA_E_ALTO = false`). No módulo do Bruno, cima era o
  valor baixo. Na botoeira física, confira e ajuste no `Config.h`.
- O clique ao soltar deixa a seleção um instante mais tarde que o OK, que valia ao apertar.
