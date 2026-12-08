# Roteiro de teste da botoeira no Wokwi (joystick)

Faça os passos na ordem. Em cada um, confira o que deve aparecer e marque `[x]` se deu certo. Se
algo não bater, anote o número do passo, tire uma captura da tela e copie o que apareceu no
terminal do Wokwi.

## Antes de começar

1. Na pasta `firmware`, pegue a branch e compile:
   ```bash
   git fetch origin && git checkout feat/firmware-tela-lvgl
   pio run -e wokwi
   ```
2. `F1` → **Wokwi: Start Simulator**. Se o simulador já estava aberto, pare e abra de novo.
3. **Clique uma vez em cima do joystick** do desenho para ele receber o teclado:
   - **setas** = mover a alavanca (segurar a seta = segurar a alavanca);
   - **espaço** = apertar o joystick (o clique).
4. Para fazer o papel da equipe, abra um cliente MQTT (por exemplo o
   [HiveMQ Web Client](https://www.hivemq.com/demos/websocket-client/), broker `broker.hivemq.com`)
   e assine `hubgoias7f3a/botoeira/#` para ver o que a botoeira envia.

> Se a tela não tiver acentos nem ícones coloridos, o simulador está com o firmware antigo:
> compile de novo (passo 1) e reabra.

## 1. Ligar

- [ ] **1.1** A tela de abertura mostra um sino azul, "Hub Goiás", "Botoeira inteligente", "Sala 03"
      e "Conectando…". Em seguida vem o menu "Como podemos ajudar?".
- [ ] **1.2** O terminal mostra `[JOYSTICK] Centro x=... y=...` e, depois de alguns segundos,
      `[MQTT] Conectado!`.
- [ ] **1.3** O rodapé mostra "Mover" e "Selecionar", cada um com o seu ícone.
- [ ] **1.4** No canto de cima, à esquerda, aparece "Sala 03"; à direita, um ponto verde e "Conectada".
- [ ] **1.5** O menu tem, nesta ordem, cada item com um ícone colorido: Ar-condicionado ›, Apoio da
      segurança, Manutenção ›, Limpeza, Internet / TI e Emergência › (em vermelho). Os acentos
      aparecem. O cursor está em "Ar-condicionado": a linha fica mais clara, com borda azul.

## 2. Mover para cima e para baixo

- [ ] **2.1** Aperte **seta para baixo** 1 vez (aperta e solta). O cursor desce **uma** linha, para
      "Apoio da segurança".
- [ ] **2.2** Aperte **seta para baixo** mais 3 vezes. O cursor para em "Internet / TI".
- [ ] **2.3** Aperte **seta para baixo** mais 2 vezes. Passa por "Emergência" e **volta ao topo**,
      "Ar-condicionado" (a lista é circular).
- [ ] **2.4** Aperte **seta para cima** 1 vez. O cursor vai para o último item, "Emergência".
- [ ] **2.5** **Segure** a seta para baixo por uns 2 segundos e solte. Depois de meio segundo o cursor
      começa a descer sozinho, uma linha a cada fração de segundo, dando a volta na lista. Ao soltar,
      ele para.
- [ ] **2.6** Leve o cursor de volta a "Ar-condicionado".

## 3. Lados: entrar e sair dos submenus

- [ ] **3.1** Com o cursor em "Ar-condicionado", aperte **seta para a direita**. Abre o submenu
      "Ar-condicionado": Ligar, Desligar, Mais frio, Menos frio, Voltar. O rodapé passa a mostrar
      também "Voltar". **Nada é enviado.**
- [ ] **3.2** Aperte **seta para a esquerda**. Volta ao menu principal, com o cursor de novo em
      "Ar-condicionado".
- [ ] **3.3** Desça até "Manutenção" e aperte **seta para a direita**. Abre o submenu "Manutenção".
- [ ] **3.4** Aperte **seta para a esquerda**. Volta ao menu principal com o cursor em "Manutenção"
      (e não no topo).
- [ ] **3.5** Desça até "Limpeza" e aperte **seta para a direita**. **Nada acontece**: o lado só abre
      submenus e nunca envia um pedido.
- [ ] **3.6** No menu principal, aperte **seta para a esquerda**. Nada acontece.
- [ ] **3.7** Entre em "Ar-condicionado" com a **seta para a direita**, desça até "Voltar" e aperte
      **espaço**. Volta ao menu principal.

## 4. Enviar um pedido

- [ ] **4.1** Leve o cursor até "Limpeza" e aperte **espaço** 1 vez. Aparece o aviso
      "Pedido enviado" / "Aguarde a equipe", com um selo verde, e logo depois a tela do andamento:
      relógio azul, "Aguardando a equipe", o cartão "Seu pedido: Limpeza da sala" e a linha do
      tempo com "Enviado" marcado.
- [ ] **4.2** No cliente MQTT chegou **um** JSON em `hubgoias7f3a/botoeira/chamados` com
      `"pedido":"limpeza"` e `"tentativa":1`.
- [ ] **4.3** Embaixo há dois botões, **Cancelar** e **Menu**, com o **Menu** selecionado (azul).
- [ ] **4.4** Aperte **seta para a esquerda**: **Cancelar** fica selecionado (vermelho). Aperte **seta para a
      direita**: volta para **Menu**. Aperte **seta para a direita** de novo: continua em **Menu**
      (não alterna).
- [ ] **4.5** Com **Menu** selecionado, aperte **espaço**. Volta ao menu principal, e agora o
      primeiro item é "Ver meu chamado", com um sino (e aparece a barra de rolagem à direita).
- [ ] **4.6** Com o cursor em "Ver meu chamado", aperte **espaço**. Abre de novo a tela do
      andamento.
- [ ] **4.7** Volte ao menu (**espaço** em **Menu**).

## 5. Segurar o clique

- [ ] **5.1** Leve o cursor até "Apoio da segurança" e **segure o espaço por uns 6 segundos**. A ação
      acontece **na hora em que aperta** (não precisa soltar) e só **uma** vez, mesmo segurando:
      como já existe a "Limpeza" em andamento, abre a pergunta "Trocar o pedido?" (passo 6).
- [ ] **5.2** Segurar só o espaço por mais de 5 segundos **não** reinicia a placa.
- [ ] **5.3** Ao soltar o espaço, nada mais acontece: continua na pergunta, com o **Não** selecionado.

## 6. Trocar o pedido

- [ ] **6.1** A tela "Trocar o pedido?" mostra os cartões "Pedido atual: Limpeza da sala" e
      "Trocar por: Apoio da segurança", com uma seta entre eles, e "O pedido atual será cancelado.".
      Os botões **Não** e **Sim** começam com o **Não** selecionado (azul).
- [ ] **6.2** **Segure a seta para baixo** por 2 segundos. O cursor muda **uma** vez (para **Sim**) e
      **não fica alternando** entre Não e Sim. O **Sim** selecionado fica laranja.
- [ ] **6.3** Aperte **seta para a esquerda**: **Não**. Aperte **espaço**. Volta ao menu, e a
      "Limpeza" continua em andamento (nada foi cancelado no cliente MQTT).
- [ ] **6.4** Escolha "Apoio da segurança" de novo, aperte **seta para a direita** (**Sim**) e
      **espaço**. No cliente MQTT sai um **cancelamento** da limpeza e depois um **chamado** de apoio,
      nessa ordem. A tela mostra o andamento do "Apoio da segurança".

## 7. Clique e alavanca juntos

- [ ] **7.1** Na tela do andamento, com **Menu** selecionado, faça rápido (em menos de 5 segundos):
      **aperte e segure o espaço**, **segure também a seta para baixo**, **solte o espaço** e só
      então solte a seta. O clique leva ao menu, e o cursor **fica** em "Ver meu chamado": a seta
      **não** move nada (com o clique apertado a alavanca não navega, e depois do clique ela precisa
      passar pelo centro antes de navegar de novo).
- [ ] **7.2** Agora, só com a seta para baixo (sem espaço), o cursor volta a descer normalmente.

## 8. Resposta da equipe

Use o cliente MQTT para publicar no tópico `hubgoias7f3a/botoeira/sala-03/resposta`.

- [ ] **8.1** Abra "Ver meu chamado". Publique `a_caminho`. A tela mostra uma pessoa andando em laranja e
      "Equipe a caminho", e a linha do tempo marca "Enviado" (verde) e "A caminho" (laranja).
- [ ] **8.2** Publique `concluido`. A tela mostra o selo verde e "Atendido", as três etapas da linha
      do tempo ficam verdes, e embaixo só há o botão
      **Voltar ao menu**. As setas para os lados não mudam nada.
- [ ] **8.3** Espere uns 8 segundos sem mexer. A botoeira volta sozinha ao menu principal, sem o
      "Ver meu chamado".

## 9. Avisos e proteções

- [ ] **9.1** Peça "Limpeza", volte ao menu, espere uns 3 segundos e peça "Limpeza" de novo. Aparece
      "Pedido já enviado" / "Aguarde a equipe", e **não** sai um segundo chamado no cliente MQTT.
- [ ] **9.2** Cancele: abra "Ver meu chamado" e, na tela do andamento, **seta para a esquerda** (**Cancelar**) e **espaço**.
      Aparece "Chamado cancelado", e no cliente MQTT sai o cancelamento.
- [ ] **9.3** Com uma mensagem temporária na tela (ex.: "Chamado cancelado"), aperte qualquer seta. A
      mensagem fecha e **nada mais** acontece com esse toque.
- [ ] **9.4** Entre em "Manutenção" e deixe o joystick parado por 30 segundos. A tela volta ao menu
      principal, com o cursor no topo.

## 10. Emergência

- [ ] **10.1** Vá até "Emergência" e aperte **seta para a direita**. Abre "Enviar emergência?", em
      vermelho, com "Sim, enviar agora", "Não, voltar" e um quadro que explica o aviso. Nada foi
      enviado.
- [ ] **10.2** Aperte **espaço** em "Sim, enviar agora". Aparece o aviso vermelho "Emergência enviada", e
      no cliente MQTT sai um chamado com `"prioridade":"alta"`. Se havia outro pedido em andamento,
      a emergência **não** pergunta se quer trocar.
- [ ] **10.3** Cancele a emergência para seguir: abra "Ver meu chamado", **seta para a esquerda**
      (**Cancelar**) e **espaço**.

## 11. Reinício (o chamado não se perde)

- [ ] **11.1** Peça "Limpeza" e **não** responda pelo MQTT.
- [ ] **11.2** Na tela do andamento (com **Menu** selecionado), **segure o espaço** e, sem soltar,
      **segure a seta para baixo** por 5 segundos (o espaço leva ao menu; continue segurando os dois). O terminal mostra `[DEPURACAO] Reiniciando a
      placa...` e a placa reinicia.
- [ ] **11.3** Depois de ligar, a tela volta no andamento da "Limpeza" ("Aguardando"), e o terminal
      mostra `[FLASH] Chamado retomado`.
- [ ] **11.4** No cliente MQTT, o chamado reenviado tem o **mesmo id** e `"tentativa"` maior que 1.
- [ ] **11.5** Publique `concluido` para encerrar esse chamado antes do próximo passo.

## 12. Sem servidor (opcional; precisa mudar uma linha e compilar)

- [ ] **12.1** Em `src/config/Config.h`, troque `MQTT_BROKER` por `"10.255.255.1"` e compile de
      novo (`pio run -e wokwi`). Reabra o simulador.
- [ ] **12.2** O terminal mostra `[MQTT] Falhou (rc=-2). Nova tentativa em 5s.` repetidamente, e o
      canto de cima mostra um ponto laranja e "Sem servidor".
- [ ] **12.3** Enquanto isso, mova o cursor com as setas. O menu responde **na hora**, sem travar.
- [ ] **12.4** Peça "Limpeza". A tela mostra uma nuvem laranja, "Sem conexão" e, na linha do tempo,
      "Na fila" no lugar de "Enviado".
- [ ] **12.5** A placa **não** reinicia sozinha durante uns 2 minutos nessa situação.
- [ ] **12.6** Volte `MQTT_BROKER` para `"broker.hivemq.com"` e **não** faça commit dessa troca.

## O que mandar de volta

- Os números dos passos que falharam.
- Para cada um: uma captura da tela e o trecho do terminal do Wokwi daquele momento.
