# Telas: antes e depois

Comparação da tela da botoeira antes ([PR #7](https://github.com/V1ctorRib/app_iot/pull/7), `TelaTft` com a Adafruit GFX) e depois ([PR #8](https://github.com/V1ctorRib/app_iot/pull/8), `TelaLvgl` com a LVGL no visual do Base Nuvem). As duas colunas mostram as mesmas situações, com os mesmos dados.

- **Depois:** gerado por `tools/previa_tela/gerar.sh`, com a mesma `TelaLvgl` da placa (as imagens de `depois/` são as numeradas que ele grava).
- **Antes:** a `TelaTft` do #7 compilada no PC com a Adafruit GFX e um ILI9341 falso que desenha na memória. Essa prévia não ficou no repositório, porque a `TelaTft` saiu.

O que mudou no geral está no [plano da tela](../plano-tela.md) e no [ADR-0004](../adr/0004-tela-lvgl-base-nuvem.md).

## Abertura

Selo com sino, fonte Figtree e a sala num chip. Sem caixa alta.

| Antes | Depois |
| --- | --- |
| ![Antes: Abertura](antes/01-abertura.png) | ![Depois: Abertura](depois/01-abertura.png) |

## Menu principal

Título que convida ("Como podemos ajudar?"), ícone e cor por pedido, acentos, barra de conexão com texto. O rodapé usa ícones no lugar da fonte pixelada pequena.

| Antes | Depois |
| --- | --- |
| ![Antes: Menu principal](antes/02-menu.png) | ![Depois: Menu principal](depois/02-menu.png) |

## Emergência selecionada

Sai o "!! EMERGENCIA !!" em caixa alta; a urgência vem da cor e do ícone de alerta.

| Antes | Depois |
| --- | --- |
| ![Antes: Emergência selecionada](antes/03-menu-emergencia.png) | ![Depois: Emergência selecionada](depois/03-menu-emergencia.png) |

## Menu com chamado em andamento

"Ver meu chamado" ganha um sino, sem o asterisco.

| Antes | Depois |
| --- | --- |
| ![Antes: Menu com chamado em andamento](antes/04-menu-com-chamado.png) | ![Depois: Menu com chamado em andamento](depois/04-menu-com-chamado.png) |

## Submenu, sem servidor

A conexão diz "Sem servidor" com um ponto laranja, em vez de barras amarelas. O rodapé mostra também "Voltar".

| Antes | Depois |
| --- | --- |
| ![Antes: Submenu, sem servidor](antes/05-submenu-sem-servidor.png) | ![Depois: Submenu, sem servidor](depois/05-submenu-sem-servidor.png) |

## Confirmar emergência

"Enviar emergência?" no lugar de "Confirma EMERG.?", e um quadro explica o que acontece. A tela não fica vazia.

| Antes | Depois |
| --- | --- |
| ![Antes: Confirmar emergência](antes/06-confirma-emergencia.png) | ![Depois: Confirmar emergência](depois/06-confirma-emergencia.png) |

## Aguardando a equipe

O estado vem primeiro, num selo grande; o pedido vai para um cartão com ícone. A linha do tempo usa as cores do app.

| Antes | Depois |
| --- | --- |
| ![Antes: Aguardando a equipe](antes/07-aguardando.png) | ![Depois: Aguardando a equipe](depois/07-aguardando.png) |

## Cancelar selecionado

Botões com fundo cheio quando escolhidos e texto escuro, como no app.

| Antes | Depois |
| --- | --- |
| ![Antes: Cancelar selecionado](antes/08-aguardando-cancelar.png) | ![Depois: Cancelar selecionado](depois/08-aguardando-cancelar.png) |

## Equipe a caminho

Laranja, a cor de "a caminho" no app (antes era azul).

| Antes | Depois |
| --- | --- |
| ![Antes: Equipe a caminho](antes/09-a-caminho.png) | ![Depois: Equipe a caminho](depois/09-a-caminho.png) |

## Atendido

Selo verde e as três etapas feitas; diz que o menu volta sozinho.

| Antes | Depois |
| --- | --- |
| ![Antes: Atendido](antes/10-atendido.png) | ![Depois: Atendido](depois/10-atendido.png) |

## Sem rede, chamado na fila

"Sem conexão" com nuvem laranja e "Na fila" na linha do tempo, em vez de "Enviado". O nome do pedido não é mais o texto abreviado do MQTT ("Manut.: projetor/TV").

| Antes | Depois |
| --- | --- |
| ![Antes: Sem rede, chamado na fila](antes/11-sem-rede.png) | ![Depois: Sem rede, chamado na fila](depois/11-sem-rede.png) |

## Emergência aguardando

Selo vermelho de alerta, sem caixa alta.

| Antes | Depois |
| --- | --- |
| ![Antes: Emergência aguardando](antes/12-emergencia-aguardando.png) | ![Depois: Emergência aguardando](depois/12-emergencia-aguardando.png) |

## Trocar o pedido (Não)

Dois cartões com ícone e uma seta entre eles. O aviso cabe numa linha e tem acento (antes cortava "cancelad/o.").

| Antes | Depois |
| --- | --- |
| ![Antes: Trocar o pedido (Não)](antes/13-trocar-pedido.png) | ![Depois: Trocar o pedido (Não)](depois/13-trocar-pedido.png) |

## Trocar o pedido (Sim)

Sim laranja, Não azul, como no resto da tela.

| Antes | Depois |
| --- | --- |
| ![Antes: Trocar o pedido (Sim)](antes/14-trocar-pedido-sim.png) | ![Depois: Trocar o pedido (Sim)](depois/14-trocar-pedido-sim.png) |

## Aviso: pedido enviado

Cartão por cima de um véu escuro, com selo verde. Sem exclamação e sem reticências.

| Antes | Depois |
| --- | --- |
| ![Antes: Aviso: pedido enviado](antes/15-aviso-enviado.png) | ![Depois: Aviso: pedido enviado](depois/15-aviso-enviado.png) |

## Aviso: emergência enviada

Vermelho com selo de alerta; o texto sai da caixa alta.

| Antes | Depois |
| --- | --- |
| ![Antes: Aviso: emergência enviada](antes/16-aviso-emergencia.png) | ![Depois: Aviso: emergência enviada](depois/16-aviso-emergencia.png) |

## Aviso: chamado cancelado

Selo de informação; o texto não depende mais de espaços para centralizar.

| Antes | Depois |
| --- | --- |
| ![Antes: Aviso: chamado cancelado](antes/17-aviso-cancelado.png) | ![Depois: Aviso: chamado cancelado](depois/17-aviso-cancelado.png) |

## Aviso: aguarde um pouco

Ampulheta laranja (atenção).

| Antes | Depois |
| --- | --- |
| ![Antes: Aviso: aguarde um pouco](antes/18-aviso-aguarde.png) | ![Depois: Aviso: aguarde um pouco](depois/18-aviso-aguarde.png) |
