# ADR-0004: Tela com LVGL no visual do Base Nuvem

- **Status:** aceito
- **Data:** 2026-12-07

## Contexto

A tela era desenhada à mão com a Adafruit GFX: retângulos, triângulos e as fontes FreeSans. As
fontes só têm ASCII, então a tela não mostrava acentos ("Manutencao", "Apoio seguranca"). Cada tela
apagava e redesenhava áreas na unha, os ícones eram quadrados de cor e o visual não seguia o design
system do projeto (o Base Nuvem, [ADR-0006 do repositório](../../../docs/adr/0006-design-system-base-nuvem.md)),
que o app e o console já usam. O plano completo está em [plano-tela.md](../plano-tela.md).

## Decisão

- A tela passa a usar a **LVGL 8.3** (`lvgl/lvgl@~8.3.11`). A configuração fica em
  `include/lv_conf.h`, só com o que muda do padrão: 16 bits, 40 KB de memória, sem tema, poucos
  componentes e nenhuma fonte Montserrat.
- O adaptador **`TelaLvgl`** implementa a porta `ITela`. Ele não usa nada do Arduino: recebe um
  **`Painel`** (o display visto como "mande estes pixels para este retângulo"). Na placa é o
  `PainelIli9341`, que usa a `Adafruit_ILI9341` só para enviar os pixels pelo SPI a 40 MHz.
- **Fontes:** Figtree, a fonte do Base Nuvem, em 12, 14, 16 e 20 px e no título de 28 px, com os
  acentos do português e kerning. Os ícones vêm do Font Awesome 5 Free (o mesmo arquivo que a LVGL
  usa nos `LV_SYMBOL_*`) em 16 e 32 px, e entram no meio do texto como reserva (`fallback`) das
  fontes Figtree. As fontes são geradas por `tools/gerar_fontes.swift` com o CoreText do macOS e
  ficam versionadas em `src/adaptadores/saida/fontes/`, porque o build não roda o script.
- **Cores e forma** do tema escuro do Base Nuvem (`design-system/tokens.json`): fundo `canvas`,
  cartões `surface`, raios de 8 a 14 px, e as cores dos estados do chamado como no app (azul
  aguardando, laranja a caminho, verde atendido, vermelho emergência). Texto em sentença, sem
  exclamação.
- **Textos com acento** ficam só no que é da tela: o `texto` dos itens do menu, os títulos e o novo
  campo `rotulo` do `Item` (o nome do pedido no cartão do andamento). O `codigo`, a `descricao` e a
  `prioridade` vão no JSON do chamado e **não mudaram**; o teste
  `test_catalogo_mantem_o_contrato_mqtt` trava isso.
- Os avisos temporários ganharam um **`TipoAviso`** (informação, sucesso, atenção, urgente), que
  decide o ícone e a cor. Antes a tela adivinhava a urgência procurando "EMERG" no texto.
- A **prévia no PC** (`tools/previa_tela/`) compila a mesma `TelaLvgl` com o clang, grava as 18
  telas em PNG e confere a memória da LVGL (a maior tela usa 17,6 KB de 40 KB no PC, onde os
  ponteiros têm o dobro do tamanho, e trocar de tela 200 vezes não vaza memória). As imagens de
  `docs/telas/` saem dela.

## Consequências

- A flash usada foi de 63% (829 KB) para 74,5% (976 KB de 1,25 MB), sem trocar a tabela de
  partições. A maior parte é a LVGL; as fontes somam uns 70 KB.
- A RAM fixa foi de 47 KB para 109 KB (de 320 KB): 40 KB da memória da LVGL e 19 KB do buffer de
  desenho (240 x 40 pixels).
- O `loop()` chama `tela.atualizar(millis())`, que passa o tempo da LVGL e desenha o que mudou. A
  LVGL só é usada pelo loop principal: a tarefa de conexão (ADR-0003) não toca na tela.
- Mover o cursor só altera duas linhas, e a LVGL só reenvia a área que mudou. Trocar de tela
  redesenha tudo (cerca de 40 ms de SPI na placa).
- Para mudar o visual, mexa em `adaptadores/saida/TelaLvgl.cpp` e confira com
  `tools/previa_tela/gerar.sh` antes de gravar na placa. Um texto ou ícone novo pode pedir
  caracteres que as fontes não têm: acrescente no `gerar_fontes.swift` e gere de novo.
- A `TelaTft` (Adafruit GFX) saiu; ela continua no histórico do git.
