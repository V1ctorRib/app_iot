# DESIGN.md: Base Nuvem na Botoeira

Guia de uso dos tokens e dos padrões visuais. Os valores estão em `tokens.json`; aqui fica o porquê.

## Na Botoeira

- **Estados do chamado:** azul = aguardando, laranja = a caminho, verde = concluído, cinza = cancelado, vermelho = emergência. Sempre com o nome ao lado do quadrado.
- **Meta de resposta:** a barra de traços do chamado fica azul até a meta e laranja depois dela.
- **Tema escuro:** o painel de parede usa o escuro (`data-tema="escuro"`); o console e o app seguem o sistema.
- **Nunca nomes no painel de parede:** só sala, pedido, área e tempo.

Um sistema claro e preciso para produtos de dados com um agente de IA: muito branco, cinzas quase imperceptíveis, cor viva só no dado. A identidade não está na paleta, está no vocabulário que se repete: o **card aninhado** (o rótulo fora, a caixa um tom abaixo dentro), a **barra de traços**, as **marcas de canto em L**, o **ladrilho de ícone**, o **chip de número** e o **céu em degradê**. Esta é a base genérica, sem os componentes de futebol do sabor de origem.

## Conteúdo

- **Idioma:** português do Brasil. Frases curtas, voz ativa, sem ponto de exclamação e sem emoji.
- **Tratamento:** "você", nunca "o usuário". O agente fala em primeira pessoa só dentro da conversa.
- **Caixa:** caixa de frase em tudo: títulos, botões, abas, rótulos de seção ("Processo de design"). Não há caixa alta no sistema.
- **Manchete em dois tons:** em `statement` e `headline`, as palavras que importam vão em `ink` e o resto em `ink-muted` ("Não conseguíamos **acompanhar o status dos agentes**…"). No título de seção, a segunda linha inteira vai em `ink-muted` ("Etapas do trabalho / passo a passo").
- **Números:** vírgula decimal e ponto de milhar ("6,2 s", "1.829"); porcentagem sem espaço ("96%"); fração com espaços ("4 / 6"); moeda com espaço ("R$ 0,38"). Números em tabela e comparação usam `tabular-nums`.
- **Rótulos de botão:** verbo primeiro ("Novo agente", "Agendar demo", "Abrir"). Delta de métrica em palavras, nunca só seta ("-8% vs ontem", "1 precisa de atenção").
- **Avisos da IA:** abaixo do `ChatComposer`, em `caption`, uma linha diz que a IA pode errar.

## Cor

- **Superfícies, de fora para dentro:** `canvas` (página, branco) → `panel` (o tabuleiro que segura cards, a coluna do kanban, o painel de diagrama) → `surface` (o card sobre o painel) → `surface-inner` (a caixa interna do card aninhado e a pílula de linha). `panel-strong` é o cinza dos chips, das pílulas de rótulo e do botão suave.
- **Linhas:** `line` nas bordas de card e caixa; `line-strong` nas marcas de canto suaves, no tracejado, nas curvas de diagrama e no contorno de escudo; `tick-off` no traço apagado e na hachura.
- **Texto:** `ink` (o quase-preto `#0F0816` da prancha) e `ink-muted` (o cinza das manchetes, um passo mais escuro que o medido para passar de 4.5:1 sobre `panel-strong`). Sobre o céu em degradê, o texto secundário é `ink-muted-sky`. `ink-subtle` é só placeholder, desabilitado e itens apagados do `NavArc`.
- **O primário é quase-preto:** botão principal, envio do chat, chip ativo e item ativo usam `ink` com `on-ink`. O azul não é cor de botão.
- **Cor de dado:** `blue`, `pink` e `purple` nas séries (as linhas de taxa de sucesso alternam os três); `green`, `orange`, `red` nos estados. Todas são só preenchimento (3:1 sobre o fundo). Para texto, use o par `*-ink` (`green-ink`, `red-ink`, `orange-ink`…); para fundo de etiqueta, o `*-soft`.
- **Estados:** o quadrado de status diz azul = na fila, laranja = em execução, verde = sucesso, vermelho = falhou, sempre com o nome ao lado.
- **Céu em degradê:** `sky` (`#A9D4FF`) em cima, `blush` (`#F1E6EC`) no meio e o fundo embaixo. Só em hero, faixa de CTA, plano em destaque e a borda do card do dia. Nunca atrás de tabela ou de texto longo.
- **Acento coral:** `rose` (`#FB5668`, o código escrito na prancha de cores) é ponto de destaque (a faísca da ilustração), não texto.
- **Tema escuro:** derivado (a referência só mostra o claro). As superfícies descem em quatro passos de `#0E0D11` a `#28272E`, o céu vira azul-noite e ameixa, e o primário inverte (claro sobre escuro). Todo par de texto passa de 4.5:1 nos dois temas.

## Tipografia

- **Figtree** (sans geométrica, variável) é a voz do sistema, no lugar da Gellix da referência (paga). As duas têm "a" de dois andares, "G" sem esporão, terminais retos e proporção larga; a Figtree é livre (OFL) e cobre o português.
- **JetBrains Mono** só no conteúdo de arquivo gerado (`FileCard`) e em ids (`tsk_9c206`), como o mono da referência.
- **Escala:** `display` (hero e CTA), `headline` (título de seção), `statement` (manchete em dois tons e citação), `title-lg`, `title`, `title-sm` (página, painel, card), `body`, `body-sm`, `caption`, `label` (o chip de contagem) e `button`; `number-xl`, `number-lg`, `number`; `code`.
- **Pesos:** 400 no corpo e nas manchetes cinza; 500 em títulos e no trecho forte; 600 nos números de métrica; 700 só no monograma e no escudo.

## Espaço, forma e profundidade

- **Espaçamento** em passos de `space-1` (4px) a `space-16` (64px). Caixa interna com `space-3`/`space-4`; painel com `space-3`; entre seções de apresentação, `space-12`.
- **Raios:** `radius-xs` no quadrado de status, `radius-sm` em etiquetas, `radius-md` em botões, ladrilhos, chips e pílulas de linha, `radius-lg` em cards e caixas internas, `radius-xl` em painéis e na moldura do campo de pergunta, `radius-2xl` no hero.
- **Profundidade:** borda `line` de 1px mais `shadow-card` no card; `shadow-float` no que flutua (campo de pergunta, card de economia, o aviso que sai da pilha); `shadow-pop` em menus. Sombras sempre neutras.
- **Card aninhado:** o rótulo fica **fora** da caixa do valor, no card externo; a caixa interna é `surface-inner` com borda `line`. É o molde de `MetricCard`, `ActivityCard`, `MatchCard`, `ExpectedGoals` e das caixas do `HeadToHead`.
- **Barra de traços** (`TickBar`): toda barra é feita de traços verticais finos com 3px de folga; nunca barra lisa. Traços curtos marcam um segmento diferente (o empate no futebol).
- **Hachura** (`Hatch`): diagonal fina no "sem valor" dos minigráficos e em área vazia; vertical como textura de amostra.
- **Marcas de canto** (`CornerFrame`): em `ink` (rótulo de seção, usuário no topo) ou em `line-strong` (grade de logos, painel de recurso, placar mais provável). Nunca feche a moldura com borda.
- **Linhas de diagrama:** tracejado 4/4 em `line-strong` para hastes e cotovelos; curva contínua de raio grande para convergência.

## Layout

- **App:** `Sidebar` de 248px à esquerda (branca, borda à direita), busca no topo, saudação em `title-lg` e grade de painéis em `panel`. A coluna direita de uma página de agente empilha `ListPanel` e o `TodayCard`.
- **Kanban:** filtro de status no topo (`StatusBadge` com contagem), colunas de 290px em `panel-strong`, "+ Adicionar tarefa" fora da coluna.
- **Landing:** hero com céu e a tela do produto entrando por baixo; seções com `SectionHeading` à esquerda e ações à direita; grade de logos 4 × 2; painéis de recurso em três colunas; faixa de CTA no fim.
- **Apresentação:** diagramas (`ArcDiagram`, `ConvergeDiagram`, `ProcessTimeline`, `StepCards`) ocupam a largura e respiram; nada de texto corrido em volta deles.

## Imagem e ilustração

- A ilustração do sistema é o **nó do agente** (grupo Illustrations): o céu em degradê num ladrilho grande, o arco com cinco nós, o nó central e a faísca coral, com a barra de traços embaixo. Versões `no-agente.svg` (claro) e `no-agente-escuro.svg` (escuro); escolha pelo tema.
- O mascote da referência é arte do autor e **não** entra no sistema. Não desenhe outro robô no mesmo molde.
- Fotos de pessoa só em avatar. Sem foto, o `Avatar` mostra as iniciais sobre o céu.
- Logos de clientes e integrações são do cliente; o sistema só dá a moldura (`LogoCloud`, `FeatureTile`).

## Iconografia

- Ícones de traço de 1.5px numa grade de 24px, pontas e cantos arredondados (`Icon`). Herdam a cor do texto.
- Ícone sozinho mora num `IconTile`; se for botão, leva `label`. O `Toolbar` agrupa ladrilhos numa moldura tracejada.
- O `Monogram` (ladrilho quase-preto com uma letra) fecha os diagramas. É um marcador genérico: a letra é a do produto que usa o sistema, não um logo.

## Movimento e estados

- Transições curtas (120–180 ms), só de cor, borda e sombra. Nada pula nem quica.
- **Hover:** card e linha ganham `line-strong` na borda; botão primário clareia um passo; ladrilho escurece o ícone.
- **Foco:** `focus-ring`, contorno de 2px com 2px de folga, em todo elemento interativo.
- **Ativo:** o item de navegação ganha `panel-strong`; o chip de passo e a posição em destaque viram `ink`.
- **Ao vivo:** quadrado laranja mais a etiqueta "Ao vivo"/minuto; nunca piscar.
