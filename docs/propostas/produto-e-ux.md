# Visão de produto — do protótipo à plataforma

**Ponto de partida:** o app atual é tratado como protótipo. A experiência pode ser redesenhada do
zero. A única exigência é **não ficar pior**: tudo o que funciona hoje continua funcionando (lista
de paridade no fim).

**Como foi feita a análise:**

- o backend rodou localmente com os usuários de demonstração e uma semana de chamados simulados
  (26 chamados, 8 salas, uma botoeira offline e uma emergência);
- as telas foram usadas no navegador como agente (celular) e como gestor (computador);
- os perfis e as permissões foram conferidos no código.

**O que não muda:** as regras do [CLAUDE.md](../../CLAUDE.md).

- O isolamento por área é feito no servidor.
- O app não fala MQTT.
- O contrato com a botoeira só muda com o autor do firmware.
- O sistema nunca encerra um chamado sozinho.

Toda tela nova que mostra dados usa uma rota que filtra no servidor.

---

## 1. Diagnóstico: o que falta para virar produto

### Os perfis quase não se diferenciam

| Perfil            | O que tem hoje                                                                                              | O que falta                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Agente**        | Fila da área, alerta de emergência, "A caminho", "Concluir", transferir, histórico                          | Saber o que ele mesmo assumiu, dizer se está em serviço, registrar o que fez                  |
| **Gestor**        | Tudo o que o agente tem, em todas as áreas; a situação das botoeiras; uma tabela de médias por área com CSV | Ver **onde** está o problema e **por quê**: tendência, pico, sala recorrente, carga da equipe |
| **Administrador** | Tudo o que o gestor tem, mais a aba **Cadastros**: quatro listas simples (usuários, áreas, salas, rotas)    | Controle de verdade sobre as pessoas, os acessos, os dispositivos e o próprio sistema         |

**Hoje o administrador é um gestor com um formulário a mais**
(`frontend/src/app/(app)/(abas)/_layout.tsx:16-17`, `exigirPerfil('administrador')` nas rotas de
cadastro).

### Lacunas de controle encontradas no código

1. **Quem faz o autocadastro escolhe a própria área sem aprovação.** Desde o primeiro acesso, a
   pessoa recebe os chamados daquela área. A Gestão só recebe um aviso, que some em segundos
   (`autenticacao/rotas.ts:93-111`).
2. **As mudanças administrativas não deixam rastro.** Quem criou um usuário, mudou uma área ou
   apagou uma rota fica sem registro. A `auditoria_acessos` registra só os acessos negados, e
   nenhuma tela a mostra.
3. **Não há gestão de sessões.** As sessões existem na tabela `sessoes`, mas não há como ver onde
   alguém está logado nem como encerrar a sessão de um aparelho perdido. Desativar o usuário é a
   única saída.
4. **Não há último acesso, convite nem troca de senha pela própria pessoa.** O administrador
   digita a senha dos outros no formulário.
5. **Os bloqueios de login não aparecem.** Uma conta bloqueada por senha errada só destrava
   sozinha, depois do tempo.
6. **Não há visão da saúde do sistema:** o broker, os pushes que falham, as botoeiras que
   reiniciam muito e o banco.
7. **As configurações de operação não têm tela:** metas de tempo, expediente, o que é emergência
   e o destino dos avisos. Hoje vivem no `.env` ou não existem.

### Problemas de uso vistos nas telas

- **Login:** em tela larga, o cartão fica colado à esquerda.
- **Salas:** aparecem pelo código ("sala-02 / sala-02"), porque a botoeira cria a sala antes de
  alguém dar nome a ela.
- **Fila no computador:** os números do topo também são as abas, e quem não clica nunca vê os
  chamados "Em atendimento".
- **Avisos:** os avisos operacionais (botoeira offline, chamado sem rota, sala sem chamado) só
  aparecem por alguns segundos (`useTempoReal.ts:77-97`).
- **Relatório:** só médias. A média esconde o chamado que ficou duas horas esperando.
- **Relógio do cartão:** o encerrado mostra a idade na mesma cor do alerta de atraso.

---

## 2. Perfis redesenhados

Cada perfil tem um trabalho diferente e ganha um lugar diferente no produto.

| Perfil                                 | Trabalho                                               | Onde trabalha                                               | Vê                                                                  |
| -------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------- |
| **Agente**                             | Atender rápido                                         | Celular (app Android; web como plano B)                     | A fila das suas áreas e os chamados dele                            |
| **Líder de área** _(novo, decisão P1)_ | Garantir que a sua equipe dê conta                     | Celular e computador                                        | A fila, a equipe e os indicadores **só das áreas dele**             |
| **Gestor**                             | Achar e resolver gargalos da operação                  | Computador (console web); celular para emergências e avisos | Tudo, em leitura e operação, e as análises                          |
| **Administrador**                      | Manter pessoas, acessos, salas e o sistema funcionando | Computador (console)                                        | O console de administração e a auditoria. Não precisa ser operador. |
| **Painel** _(novo)_                    | Mostrar a fila numa TV                                 | TV da guarita ou central                                    | Só leitura, das áreas configuradas                                  |

**Permissões por capacidade, e não por nome de perfil.** No backend, os perfis viram conjuntos de
permissões (`chamados.atender`, `analise.ver`, `usuarios.gerir`, `auditoria.ver`, `sistema.ver` e
outras). O `exigirPerfil` vira `exigirPermissao`. Isso:

- permite o líder de área sem duplicar código;
- permite um administrador que não recebe chamados;
- deixa os testes de isolamento valendo para todos.

---

## 3. Mapa de telas

### App do agente (celular)

1. **Fila:** chamados das áreas dele, por espera, com a emergência sempre no topo. Ação de um
   toque: "A caminho".
2. **Meus chamados:** o que ele assumiu e ainda não concluiu, e o que concluiu hoje.
3. **Detalhe do chamado:**
   - ações;
   - **observação ao concluir** ("cabo solto, reconectado");
   - **motivo ao transferir**;
   - os últimos pedidos da mesma sala ("3º pedido de limpeza hoje").
4. **Em serviço / fora de serviço:** um interruptor no topo. Fora de serviço, a pessoa não recebe
   push comum. A emergência continua chegando se ninguém da área estiver em serviço. É também o
   que alimenta a análise de capacidade.
5. **Ajustes:** som, notificações, modo escuro, sessões ativas e "sair de todos os aparelhos".

### Console da operação (computador: gestor e líder de área)

1. **Agora:** um quadro em três colunas (Aguardando · A caminho · Concluídos hoje), com:
   - os contadores no topo;
   - quem está em serviço em cada área;
   - as emergências em faixa vermelha fixa.
2. **Salas:** a grade das salas por andar e bloco, com a cor da situação (livre, aguardando, a
   caminho, emergência, offline). O **detalhe da sala** mostra o chamado aberto, o histórico, os
   pedidos recorrentes e a linha do tempo da botoeira.
3. **Avisos:** a central com tudo o que exige uma pessoa, com o botão "Resolvido", quem resolveu e
   quando.
4. **Análise:** os painéis da seção 5.
5. **Histórico:** a busca de chamados com filtros salvos e exportação.

### Console de administração (computador: administrador)

Os detalhes estão na seção 4: Pessoas · Acessos · Salas e dispositivos · Rotas · Configurações ·
Auditoria · Saúde do sistema.

### Painel de parede (TV)

- Tela cheia em tema escuro, com letras grandes.
- A fila aberta e a emergência ocupando o topo, com som.
- Sem botões de ação.

---

## 4. Console do administrador

### 4.1 Pessoas

- **Lista com busca e filtros** por perfil, área, situação (ativo, pendente, bloqueado,
  desativado) e último acesso.
- **Convite por e-mail ou link,** no lugar da senha digitada pelo administrador. A pessoa define a
  própria senha. "Esqueci a senha" na tela de login.
- **Fila de aprovação do autocadastro:** a pessoa escolhe a área, mas só recebe chamados depois de
  aprovada. Com isso, o autocadastro pode ficar ligado no piloto com segurança.
- **Ficha da pessoa:**
  - perfil, áreas e situação;
  - último acesso e aparelhos com push;
  - sessões abertas, com o botão "encerrar";
  - os chamados atendidos nos últimos 30 dias;
  - o histórico das mudanças feitas na conta.
- **Desbloquear** a conta presa por senha errada, com registro de quem desbloqueou.
- **Ações em lote:** mudar a área ou desativar várias pessoas.
- **Desativar sem apagar.** O histórico de chamados mantém o nome de quem atendeu.

### 4.2 Acessos

- **Sessões ativas:** quem, de qual aparelho e desde quando, com "encerrar sessão".
- **Tentativas negadas:** a `auditoria_acessos`, que já existe, ganha tela. "Fulano tentou abrir 12
  chamados de outra área" é sinal de problema.
- **Bloqueios por senha errada,** por usuário e por IP.

### 4.3 Salas e dispositivos

- **Salas:** nome, andar, bloco e capacidade.
- **Salas novas que surgiram pela botoeira** ficam na lista "Sem nome" até alguém dar nome a elas.
- **Botoeiras:**
  - online desde quando e último sinal;
  - quantas vezes reiniciou na semana;
  - reenvios por falta de resposta, que indicam rede ruim;
  - versão do firmware.
- **Com o acordo do autor do firmware:** sinal do Wi-Fi e versão da botoeira na mensagem de status.
  Muda o contrato, por isso fica numa fase própria.
- Desativar a sala, que manda ignorar a botoeira.

### 4.4 Rotas

- **Matriz pedido × área** no lugar da lista: mostra de uma vez para onde cada pedido vai, o que
  está sem rota e o que depende de prioridade.
- **Simulador:** "se a Sala 03 pedir `manut_porta`, quem recebe?".

### 4.5 Configurações da operação

- **Meta de resposta por área** (por exemplo, 5 minutos para Segurança e 10 para as demais).
- **Escalonamento:**
  - chamado acima da meta sem ninguém a caminho avisa o líder da área;
  - acima de 2× a meta, avisa a Gestão;
  - só avisa: nunca move nem encerra o chamado.
- **Expediente por área:** fora do expediente, quem recebe o push.
- **O que conta como emergência,** e quem recebe sempre.
- **Destino de cada tipo de aviso.**
- **Retenção dos dados,** ligada à LGPD da Fase 3.

### 4.6 Auditoria

- **Todas as mudanças administrativas viram eventos:** quem mudou o quê, antes e depois, e quando.
  Isso inclui usuários, áreas, rotas, salas, configurações e desbloqueios.
- Tabela nova `auditoria_admin`, gravada **na mesma transação** da mudança.
- Tela com filtros e exportação.

### 4.7 Saúde do sistema

- **Conexões:** broker conectado, banco, WebSocket e aparelhos conectados.
- **Push:** os enviados e os que falharam nas últimas 24 horas, e os tokens inválidos.
- **Botoeiras:** offline agora, e quantas ficaram offline mais de uma hora na semana.
- **Atraso:** o tempo da chegada do MQTT até o push sair. A especificação pede até 3 segundos, e
  hoje isso não é medido (Fase 4).

---

## 5. Análise: encontrar o gargalo

A pergunta da gestão não é "qual a média?". É **"onde e por que está demorando, e o que eu
mudo?"**. O chamado passa por etapas, e cada gargalo aparece numa delas:

```
botoeira ──► recebido ──► alguém assume ("A caminho") ──► concluído
   │             │                │                          │
 rede/reenvio  roteamento     ESPERA (capacidade)     DESLOCAMENTO + SERVIÇO
               transferências
```

### 5.1 Painéis

| Painel             | Pergunta que responde                           | Como mostra                                                                                                                                   |
| ------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Visão geral**    | Estamos dentro da meta? Melhorando ou piorando? | Percentual dentro da meta, mediana e p90 de espera e de atendimento, volume; cada número comparado com o período anterior                     |
| **Quando**         | Em que horários a operação não dá conta?        | Mapa de calor dia da semana × hora, com o volume e a espera mediana; a linha de chamados abertos ao mesmo tempo                               |
| **Capacidade**     | Falta gente ou falta organização?               | Por área e hora: chamados recebidos × pessoas em serviço (do interruptor da seção 3), e espera por chamado/pessoa                             |
| **Onde**           | Que salas e pedidos geram trabalho repetido?    | Ranking de salas e pedidos; reincidência ("o projetor da Sala 03 pediu manutenção 5 vezes em 14 dias") vira candidato à manutenção preventiva |
| **Roteamento**     | O pedido chega na área certa?                   | Transferências por par de áreas, chamados na Triagem e o tempo perdido nelas                                                                  |
| **Desistência**    | Quanto a demora custa?                          | Chamados cancelados pela sala e o tempo que ela esperou antes de desistir, por área e horário; mostra a demora que nenhuma média mostra       |
| **Equipe**         | A carga está bem distribuída?                   | Chamados por pessoa e por turno; a concentração ("2 de 6 pessoas fazem 70%"). Serve para equilibrar, não para punir (decisão P3).             |
| **Confiabilidade** | A tecnologia atrapalha?                         | Botoeiras offline, reinícios, reenvios, chamados que a botoeira deixou de acompanhar, falhas de push                                          |
| **Emergências**    | Toda emergência foi bem atendida?               | A lista de cada uma, com a linha do tempo completa e o tempo de cada etapa                                                                    |

### 5.2 Achados automáticos

No topo da Análise, frases calculadas por regras no SQL, com o número que as sustenta e o link
para o detalhe. Não é IA:

- "Manutenção, terças das 14h às 16h: espera mediana de 18 min, 3× a meta, com 1 pessoa em
  serviço."
- "Sala 03: 11 pedidos de limpeza em 7 dias, o dobro da segunda colocada."
- "4 de cada 10 transferências saem da Triagem para a Manutenção: falta a rota de `manut_outro`."
- "A botoeira da Sala 05 reiniciou 9 vezes na semana."

Cada regra tem um limite e só aparece quando o dado é suficiente. Com poucos chamados, a frase não
aparece.

**Como uma frase é gerada.** Cada regra tem duas partes:

1. **Uma consulta SQL** que encontra o caso e devolve os números. Por exemplo,
   `{ area: 'Manutenção', dias: ['ter','qui'], de: 14, ate: 16, espera: 18, meta: 10, pessoas: 1 }`.
2. **Uma frase-modelo** com lacunas, preenchida com esses números. Funções pequenas cuidam do
   português ("terças e quintas", "quase 2×", "1 pessoa" e "2 pessoas"). Cada regra tem duas ou três
   versões da frase, escolhidas pelos números.

A sugestão ("uma segunda pessoa traria a espera para perto da meta") também é uma conta. Ela compara
o mesmo horário nos dias em que havia mais gente em serviço. Sem dado para comparar, a sugestão não
aparece.

**Ciclo de vida.**

- Uma tarefa roda de hora em hora, com uma rodada completa à noite.
- Ela grava cada caso na tabela `achados`, com:
  - o tipo;
  - uma chave que evita repetição (`capacidade:manutencao:ter-qui:14-16`);
  - os números (jsonb);
  - o texto pronto;
  - os ids dos chamados que o geraram.
- Se o caso continua, o achado é atualizado em vez de duplicado.
- Se ele some, o achado é fechado.
- A tela só lê essa tabela, e o "Ver os chamados" abre exatamente aqueles ids.
- Quem não é da área não vê o achado: a regra de isolamento vale aqui também.

**Regras da primeira versão:**

| Tipo               | Condição                                                                                                               | Dado mínimo                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Capacidade         | Espera mediana de uma área numa faixa de dia e hora acima de 1,5× a meta, com mais de 2 chamados por pessoa em serviço | 10 chamados na faixa em 4 semanas    |
| Reincidência       | Uma sala com o dobro de pedidos da segunda colocada, ou o mesmo pedido repetido em menos de 24 h                       | 5 pedidos da sala em 7 dias          |
| Rota faltando      | Um pedido chegou sem rota e foi transferido sempre para a mesma área                                                   | 3 ocorrências                        |
| Transferência      | Um par de áreas concentra 40% ou mais das transferências                                                               | 5 transferências no período          |
| Desistência        | Mais de 20% de cancelamentos pela sala numa faixa de espera                                                            | 10 chamados na faixa                 |
| Ninguém em serviço | Chamados recebidos numa área sem nenhuma pessoa em serviço                                                             | 3 ocorrências na semana              |
| Botoeira instável  | Reinícios ou tempo offline acima do normal das outras                                                                  | 3 reinícios ou 1 h offline na semana |

Os limites são pontos de partida e passam a ser ajustáveis em Configurações depois do piloto.

**Sem IA na primeira versão, de propósito.**

- O gestor muda a escala e a rota com base nesses números, então eles não podem ser inventados.
- Cada frase pode ser explicada e reproduzida, e os testes de aceite cobrem as regras.
- Nada sai do servidor.

**Onde a IA entra depois,** sempre recebendo números já calculados e sem nomes:

- agrupar as observações livres dos agentes em causas ("30% dos chamados de ar-condicionado são
  pilha do controle"), o que regra fixa não consegue fazer;
- escrever o resumo da semana;
- responder perguntas livres sobre os dados agregados.

Isso entra quando houver alguns meses de observações acumuladas.

### 5.3 Dados novos que a análise precisa

| Dado                                          | Por quê                                 | Como                                                                  |
| --------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------- |
| Em serviço / fora de serviço                  | Capacidade                              | Tabela `turnos` (início e fim por pessoa)                             |
| Observação ao concluir e motivo ao transferir | Entender a recorrência e o roteamento   | No `detalhe` (jsonb) do evento, que já existe                         |
| Quem cancelou e depois de quanto tempo        | Desistência                             | Já existe (`cancelado_em`, evento)                                    |
| Histórico online/offline das botoeiras        | Confiabilidade                          | Tabela `botoeira_eventos`                                             |
| Andar e bloco da sala                         | Agrupar e calcular deslocamento         | Colunas em `salas`                                                    |
| Achados automáticos                           | Guardar, atualizar e fechar cada achado | Tabela `achados` (seção 5.2)                                          |
| _(opcional, decisão P2)_ "Cheguei na sala"    | Separar o deslocamento do serviço       | Um toque a mais para o agente; só se a gestão precisar dessa resposta |

**Todas as consultas agregam no servidor.** O líder de área recebe os mesmos painéis já filtrados
pelas áreas dele. Cada rota tem o teste "fora da área → 404".

---

## 6. Decisão de plataforma

**Recomendação: redesenhar a experiência inteira e manter o núcleo do backend.**

### Manter

O backend é justamente o que garante o "não ficar pior". Ele tem:

- 102 testes;
- a fila por sala e as travas;
- o isolamento por área;
- as regras do ciclo de vida da Fase 2;
- o contrato MQTT testado com o firmware.

Reescrever isso não traz nada para o usuário e reabre defeitos já resolvidos. Ele ganha módulos
novos, sem trocar o que funciona:

- permissões;
- auditoria;
- avisos;
- análise;
- turnos;
- configurações.

### Refazer

- **App do agente:** Expo, porque ele precisa ser Android nativo, por causa do push e da
  emergência.
- **Consoles da operação e da administração:** web primeiro, com componentes e gráficos próprios
  para tela grande. Opções na decisão P4.
- **Design system único:**
  - cores por área com ícone;
  - estados do chamado;
  - modo escuro;
  - tamanhos legíveis sob luz forte;
  - acessibilidade (contraste AA e alvos de toque de 44 px).

### Onde cada perfil trabalha

**Hoje.** Existe um app só, em Expo, e o mesmo código gera duas saídas: o APK do Android e a versão
web servida pelo backend em `/app`. As telas são as mesmas para todos os perfis. A única diferença é
que o APK recebe push e toca o alarme com o app fechado, e a web só recebe com a aba aberta. Por isso
o gestor e o administrador usam no computador uma tela pensada para o celular.

**Daqui em diante, dois produtos, cada um para um lugar:**

|                | App do agente                                    | Console                                                                    |
| -------------- | ------------------------------------------------ | -------------------------------------------------------------------------- |
| **Para quem**  | Agente e líder de área, em campo                 | Gestor, líder de área, administrador e a TV                                |
| **Onde**       | Celular. O APK é o principal.                    | Computador, no navegador                                                   |
| **Para quê**   | Receber o chamado, ir até a sala, concluir       | Acompanhar a operação, achar gargalos, administrar                         |
| **Telas**      | Fila, Meus chamados, Detalhe, Emergência, Perfil | Agora, Salas, Avisos, Histórico, Análise, Administração e Painel de parede |
| **Tecnologia** | Expo, como hoje                                  | App web próprio, em React com Vite                                         |
| **Endereço**   | APK; web em `/app`                               | `/console`                                                                 |

**O agente acessa pela web?** Sim, mas como plano B, não como o caminho normal:

- **iPhone.** APK não instala no iPhone. Para quem usa iPhone, a versão web do app do agente é o
  caminho até existir uma versão para a App Store.
- **Computador.** O agente que trabalha numa mesa, como a recepção, pode deixar a web aberta.

Na web não há alarme com o app fechado. A tela deixa isso claro ("Para receber emergências com o
celular bloqueado, instale o app").

**O agente não entra no console.** Quem entra no console com perfil de agente vê "Use o app do
celular" e o link do APK. A barreira de verdade continua no servidor: as rotas do console exigem
permissão (`analise.ver`, `usuarios.gerir` e outras), e o agente recebe 403.

**Gestor e líder no celular.** Eles também instalam o APK, para receber o push das emergências e dos
avisos fora do computador. No app, veem a fila de todas as suas áreas. O trabalho de análise e
administração fica no console.

### Organização do repositório

Hoje o `frontend/` mistura as duas coisas, e os tipos da API são copiados à mão do backend
(`frontend/src/api/tipos.ts`). A organização segue a do Smart Soccer Hub: um monorepo com pnpm e
Turborepo ([ADR-0003](../adr/0003-monorepo-pnpm-turborepo.md)).

```
apps/
  api/            o backend/ atual (Fastify)
  agente/         o frontend/ atual (Expo: APK e web do agente em /app)
  console/        novo (Vite + React): gestor, líder, administrador e painel de parede, em /console
packages/
  config/         tsconfig e ESLint compartilhados
  contrato/       schemas Zod, tipos, permissões e endpoints, usados pela API e pelos dois apps
  cliente-api/    cliente HTTP e de tempo real, usado pelos dois apps
design-system/    Base Nuvem: DESIGN.md, tokens gerados, fontes e componentes do console
firmware/         o botoeira_wokwi/ atual, só renomeado
e2e/, env/, infra/, docs/
```

- **Um `pnpm install` na raiz** instala tudo. Se a API muda um tipo, o typecheck dos dois apps quebra
  no mesmo PR.
- **A API serve os dois:** o app do agente em `/app` (como hoje) e o console em `/console`.
- **Uma branch e um PR para a `dev`** com a estrutura, o backend novo e os dois fronts. A `main` só
  recebe quando a `dev` estiver validada.

### Fluxo de branches

- `main`: o que está em uso. Só recebe da `dev`, por PR, com o CI verde.
- `dev`: onde a plataforma nova é montada. Toda branch nova sai dela, e todo PR aponta para ela.
- `backup/main-antes-robustez`: a `main` antes dos PRs #2 e #3, guardada como referência.

---

## 7. Lista de paridade: o que existe hoje e não pode se perder

- [ ] Login por e-mail e senha, renovação de sessão, logout que apaga o push do aparelho
- [ ] Autocadastro restrito por domínio, com o primeiro acesso definindo nome e área
- [ ] Configurar o endereço do servidor no app
- [ ] Fila em tempo real (WebSocket), por ordem de espera, filtrada por área no servidor
- [ ] Alerta de emergência com som e vibração, que só para quando alguém assume
- [ ] Push de chamado novo, e para a Gestão nas emergências
- [ ] "A caminho" e "Concluir" respondendo à botoeira; transferência mantendo a Gestão
- [ ] Linha do tempo do chamado, com tentativas, botoeira desvinculada e revinculada
- [ ] Selo e explicação de "Botoeira não acompanha mais"
- [ ] Histórico com filtros de período, status, área e sala
- [ ] Relatório por área com exportação CSV
- [ ] Situação das botoeiras (online, offline, último sinal, estado)
- [ ] Cadastros de usuários, áreas, salas e rotas
- [ ] Avisos: sem rota, botoeira offline, usuário novo, botoeira desvinculada, sala sem chamado,
      broker
- [ ] Som do aviso ligável nos Ajustes
- [ ] Web servida pelo próprio backend em `/app`

Cada item vira um teste de ponta a ponta (a 3.5 da Fase 3) **antes** da troca de telas.

---

## 8. Decisões

| #   | Pergunta                                                                  | Recomendação                                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Existe a figura do líder de área no Hub?                                  | **Decidido:** Criar o perfil. Se não existir, a permissão fica pronta e o perfil é ativado depois.                                                                                                                                                             |
| P2  | Vale pedir "Cheguei na sala" ao agente?                                   | **Decidido:** Não no início. Medir só espera e atendimento, e acrescentar se a gestão precisar separar o deslocamento.                                                                                                                                         |
| P3  | Os painéis mostram pessoas por nome?                                      | **Decidido:** Para a Gestão, sim, com o aviso de uso para equilíbrio da carga. Para o líder de área, só a equipe dele. Registrar na política de privacidade (Fase 3, 3.9).                                                                                     |
| P4  | Os consoles web ficam no Expo web ou num app web separado (Vite + React)? | **Decidido:** app web separado (`apps/console`). O Expo fica só com o app do agente. A API, os tipos (`packages/contrato`) e o design system (`design-system/`) são compartilhados. Ver "Onde cada perfil trabalha" e "Organização do repositório" na seção 6. |
| P5  | Vai ter TV na guarita ou central no piloto?                               | **Decidido:** Se tiver, o painel de parede entra na primeira entrega.                                                                                                                                                                                          |
| P6  | Metas por área                                                            | **Decidido:** 5 min para Segurança e 10 min para as demais, ajustadas com os dados do piloto.                                                                                                                                                                  |

---

## 9. Roteiro

| Etapa | Entrega                                                                                                                                                       | Estimativa    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| 0     | Reorganização do repositório (só estrutura, PR para a `dev`); lista de paridade virando testes E2E; protótipos das telas principais para validar com quem usa | 1 a 2 semanas |
| 1     | Backend: permissões por capacidade, auditoria administrativa, avisos persistidos, turnos                                                                      | 1 a 2 semanas |
| 2     | Console de administração: Pessoas (convite, aprovação, sessões, desbloqueio), Acessos, Auditoria                                                              | 2 semanas     |
| 3     | Novo app do agente e console da operação (Agora, Salas, Avisos)                                                                                               | 3 semanas     |
| 4     | Análise: visão geral, quando, onde, desistência, roteamento, confiabilidade; depois capacidade e equipe, quando houver turnos registrados                     | 2 a 3 semanas |
| 5     | Configurações (metas, escalonamento, expediente), saúde do sistema, painel de parede                                                                          | 1 a 2 semanas |

A troca do app antigo pelo novo só acontece com a lista de paridade toda verde.

**Se o piloto começar antes da etapa 3,** vale uma rodada de acabamento no app atual (2 a 3 dias):

- centralizar o login;
- quadro em três colunas na fila do computador;
- aviso que fica na tela até ser fechado;
- tempos dentro do cartão;
- relógio do encerrado em cinza;
- textos por perfil.
