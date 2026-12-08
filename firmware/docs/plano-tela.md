# Plano da tela da botoeira

A tela é o único retorno que a sala tem depois de pedir ajuda: os LEDs e o buzzer saíram
([ADR-0002](adr/0002-entrada-por-joystick.md)). Este plano diz como a tela deve ficar e o que já foi
feito. A decisão técnica está no [ADR-0004](adr/0004-tela-lvgl-base-nuvem.md).
A comparação tela a tela está em [telas/antes-e-depois.md](telas/antes-e-depois.md).

![Menu](telas/menu.png)

## O que estava ruim

- **Sem acentos.** As fontes da Adafruit GFX só têm ASCII: "Manutencao", "Apoio seguranca".
- **Texto que grita.** "!! EMERGENCIA !!", "Pedido enviado!", "Seguranca a caminho!".
- **Sem ícones.** Cada item tinha um quadrado de cor; não dava para achar o pedido de relance.
- **Fora do design system.** O app e o console usam o Base Nuvem; a botoeira tinha outras cores,
  outra fonte e outros raios.
- **Hierarquia fraca.** Na tela do andamento, o estado do chamado (o que a sala quer saber) tinha o
  mesmo peso que o resto.

## Princípios

1. **Lido de longe, num relance.** A botoeira fica na parede. O estado do chamado aparece num selo
   grande, com ícone e cor, antes de qualquer texto.
2. **Uma cor para cada estado, a mesma do app.** Azul aguardando, laranja a caminho, verde atendido,
   vermelho emergência. A sala e a equipe veem a mesma cor para a mesma situação.
3. **Cada pedido tem um ícone e uma cor.** Ar-condicionado azul, segurança roxo, manutenção laranja,
   limpeza verde, TI rosa, emergência vermelho.
4. **O joystick sempre explicado.** O rodapé do menu mostra o que cada movimento faz naquela tela.
5. **Calma, mesmo na emergência.** Texto em sentença, sem exclamação e sem caixa alta. A urgência
   vem da cor e do ícone.
6. **Base Nuvem, tema escuro.** Fonte Figtree, fundo `canvas`, cartões `surface`, raios de 8 a 14 px,
   cores de `design-system/tokens.json`.

## Composição (240 x 320, em pé)

| Faixa (y)   | Menu                                   | Andamento do chamado                      |
| ----------- | -------------------------------------- | ----------------------------------------- |
| 0 a 30      | Sala à esquerda; conexão à direita (ponto verde, laranja ou vermelho e "Conectada", "Sem servidor" ou "Sem Wi-Fi") | igual |
| 38 a 62     | Título em 20 px ("Como podemos ajudar?") | selo de 60 px com o ícone do estado      |
| 70 a 292    | 6 linhas de 37 px: ícone colorido, texto em 16 px, `›` nos submenus; a linha escolhida ganha fundo e borda na cor do item | título e detalhe do estado, cartão "Seu pedido", linha do tempo Enviado → A caminho → Atendido |
| 270 a 310   | —                                      | botões Cancelar e Menu (ou "Voltar ao menu" quando atendido) |
| 296 a 320   | rodapé com os movimentos do joystick   | —                                         |

Os avisos temporários ("Pedido enviado", "Emergência enviada", "Chamado cancelado", "Aguarde um
pouco") aparecem num cartão por cima da tela, com um véu escuro atrás, e o ícone e a cor vêm do
tipo do aviso.

![Andamento](telas/andamento.png)

![Troca e avisos](telas/troca-e-avisos.png)

## Etapas

- [x] **LVGL 8.3** com `include/lv_conf.h` enxuto e um `Painel` para o display, para a tela não
      depender do Arduino.
- [x] **Fontes:** Figtree com acentos e kerning, e ícones do Font Awesome, geradas por
      `tools/gerar_fontes.swift` (CoreText do macOS, sem instalar nada).
- [x] **`TelaLvgl`** com as telas: abertura, menu e submenus, confirmação da emergência, andamento
      (aguardando, sem conexão, sem resposta, a caminho, atendido, emergência), troca de pedido e
      os quatro tipos de aviso.
- [x] **Textos:** acentos no menu e nos avisos, sem exclamação; `rotulo` de tela para cada pedido.
      O contrato MQTT (`codigo`, `descricao`, `prioridade`) não mudou e tem teste.
- [x] **`TipoAviso`** na porta da tela, no lugar de procurar "EMERG" no texto.
- [x] **Prévia no PC** (`tools/previa_tela/gerar.sh`) com as 18 telas e a checagem de memória.
- [ ] **Conferir no Wokwi** com o [roteiro](roteiro-teste-wokwi.md), que já está com os textos novos.
- [ ] **Conferir na placa:** cores do ILI9341 real, legibilidade a 2 m e tempo de troca de tela.

## Depois deste PR (ideias, sem compromisso)

- **Animações curtas** (120 a 180 ms, como no Base Nuvem) ao trocar a linha escolhida e ao abrir
  um aviso. Precisa medir o custo no SPI antes.
- **Tela de descanso:** depois de um tempo parada, só o nome da sala e "Aperte para pedir ajuda",
  com menos brilho.
- **Tempo do chamado** na tela do andamento ("há 3 min"), com o relógio do NTP.
- **Nome de quem atende**, se o servidor passar a mandar. Isso muda o contrato MQTT: precisa do
  acordo do autor do firmware e do painel da segurança.
