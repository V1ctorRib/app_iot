# Plataforma nova: desenho do backend

Referência de implementação da Fase 3 do plano da plataforma nova (branch `feat/plataforma-nova`).
As decisões estão nas ADRs [0005](../adr/0005-permissoes-por-capacidade.md),
[0007](../adr/0007-avisos-escalonamento-e-agendador.md) e [0008](../adr/0008-achados-por-regras.md).
Os caminhos são de `apps/api/`.

## 1. Migrations 005 a 017

Uma por assunto, em ordem de implementação. Nenhuma toca as migrations 001 a 004.

### 005_perfis_e_aprovacao

- O `CHECK` do perfil é trocado: `usuarios_perfil_check` passa a aceitar
  `agente | lider | gestor | administrador | painel`.
- Colunas novas em `usuarios`:

  | Coluna                   | Tipo                                                  |
  | ------------------------ | ----------------------------------------------------- |
  | `aprovacao`              | `pendente \| aprovado \| recusado`, padrão `aprovado` |
  | `area_solicitada_id`     | → areas                                               |
  | `aprovacao_decidida_por` | → usuarios                                            |
  | `aprovacao_decidida_em`  | —                                                     |
  | `desativado_em`          | —                                                     |

- Índice parcial dos pendentes por `area_solicitada_id`.
- Quem é agente e não tem área vira `pendente`.

### 006_auditoria_admin

- **Tabela `auditoria_admin`:**

  | Coluna                     | Observação                                                    |
  | -------------------------- | ------------------------------------------------------------- |
  | `id`                       | bigserial                                                     |
  | `criado_em`                | —                                                             |
  | `ator_id`                  | —                                                             |
  | `ator_nome`, `ator_perfil` | retrato do ator no momento                                    |
  | `acao`                     | por exemplo `usuario.criar`, `rota.excluir`, `config.alterar` |
  | `recurso`, `recurso_id`    | —                                                             |
  | `antes`, `depois`          | jsonb                                                         |
  | `motivo`                   | —                                                             |
  | `ip`                       | inet                                                          |
  | `agente_usuario`           | —                                                             |
  | `lote_id`                  | —                                                             |
  | `desfaz_id`                | → auditoria_admin                                             |
  | `CHECK`                    | `antes` ou `depois` não nulo                                  |

- **Índices:**
  - `criado_em DESC`;
  - `(recurso, recurso_id, criado_em)`;
  - `(ator_id, criado_em)`;
  - único parcial em `desfaz_id`, para uma entrada só poder ser desfeita uma vez.
- **Gatilho `auditoria_admin_imutavel`:** recusa UPDATE e DELETE. O DELETE só passa com
  `SET LOCAL botoeira.retencao='on'`. O `TRUNCATE` dos testes não dispara o gatilho.

### 007_sessoes_e_acessos

- **`sessoes`** ganha:
  - `familia_id`, que é a identidade estável através das rotações (preenchida com o `id`);
  - `iniciada_em`;
  - `plataforma` (`android | ios | web | painel`), `rotulo`, `versao_app`, `ip`, `agente_usuario`;
  - `motivo_revogacao`, com os valores `rotacao`, `logout`, `encerrada_pelo_usuario`,
    `encerrada_pelo_admin`, `desativacao` e `senha_alterada`;
  - `revogada_por`.
  - Índices parciais das sessões abertas por família e por usuário.
- **`usuarios`** ganha `ultimo_acesso_em`, e `senha_hash` passa a aceitar nulo para o convidado que
  ainda não aceitou o convite.
- **`tentativas_login`:** `email`, `usuario_id`, `ip`, `resultado`
  (`senha_errada | email_desconhecido | bloqueado | inativo | limite_ip`).
- **`auditoria_acessos`** ganha a coluna `ip` e índices.
- **`tokens_uso_unico`:** `usuario_id`, `tipo` (`convite | redefinicao | painel`), `token_hash`
  único, `expira_em`, `usado_em`, `criado_por`. Só pode haver um token válido por usuário e tipo.

### 008_configuracoes

- **Tabela `configuracoes`:** `chave`, `area_id` (nulo quer dizer global), `valor` jsonb,
  `atualizado_em`, `atualizado_por`, com `UNIQUE NULLS NOT DISTINCT (chave, area_id)`.
- **Função `semear_configuracoes()`:**
  - meta global: `{"respostaMin":10,"atendimentoMin":null}`;
  - meta da Segurança: `{"respostaMin":5,"atendimentoMin":null}`.
- Os outros padrões ficam em `PADROES_DE_CONFIGURACAO`, no contrato, e só viram linha na primeira
  alteração.

| Chave           | Por área | Valor padrão                                                                                                                 |
| --------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `metas`         | sim      | `{respostaMin, atendimentoMin\|null}`                                                                                        |
| `escalonamento` | sim      | `{etapas:[{multiploMeta:1,avisar:'lideres'},{multiploMeta:2,avisar:'gestao'}]}` (cada etapa usa `multiploMeta` ou `aposMin`) |
| `expediente`    | sim      | `{dias:null, foraDoExpediente:'normal'}` (`dias:null` quer dizer 24 h, como hoje)                                            |
| `notificacao`   | sim      | `{respeitarTurnos:true, semNinguemEmServico:'todos'}`                                                                        |
| `emergencia`    | não      | `{metaRespostaMin:null, todosDaAreaSempre:false}`                                                                            |
| `avisos`        | não      | `{botoeiraOfflineMin:5, salaSemChamadoMin:2, destinos:{<tipo>:{push, para:('gestao'\|'lideres')[]}}}`                        |
| `achados`       | não      | os limites da tabela da seção 5.2 de `produto-e-ux.md`                                                                       |
| `cadastro`      | não      | `{politica:'aprovacao'\|'automatica'}`                                                                                       |
| `retencao`      | não      | dias ou meses por tabela; `chamadosMeses:null`; `botoeiraEventosDias` de pelo menos 35                                       |
| `turnos`        | não      | `{duracaoMaximaHoras:14}`                                                                                                    |

### 009_agendador_e_sistema

- `agendador_execucoes`: `tarefa` (chave primária), `iniciada_em`, `terminada_em`, `ok`, `erro`,
  `duracao_ms`, `resultado`.
- `eventos_sistema`: `tipo`, que pode ser `backend_iniciado`, `broker_conectado`,
  `broker_desconectado` ou `tarefa_falhou`, mais `dados`.

### 010_avisos

- **Tabela `avisos`:**

  | Coluna                                | Observação                                                                                                                                     |
  | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
  | `id`                                  | —                                                                                                                                              |
  | `tipo`                                | `sem_rota`, `botoeira_offline`, `sala_sem_chamado`, `botoeira_desvinculada`, `broker`, `cadastro_pendente`, `escalonamento` ou `botoeira_nova` |
  | `chave`                               | —                                                                                                                                              |
  | `severidade`                          | `info`, `atencao` ou `critico`                                                                                                                 |
  | `area_ids`                            | uuid[]; vazio quer dizer só quem vê todas as áreas                                                                                             |
  | `sala_id`, `chamado_id`, `usuario_id` | —                                                                                                                                              |
  | `titulo`, `texto`, `dados`            | —                                                                                                                                              |
  | `ocorrencias`                         | —                                                                                                                                              |
  | `criado_em`, `atualizado_em`          | —                                                                                                                                              |
  | `resolvido_em`, `resolvido_por`       | —                                                                                                                                              |
  | `resolucao`                           | `pessoa` ou `condicao_normalizada`                                                                                                             |
  | `nota`                                | até 500 caracteres                                                                                                                             |

- **Índices:** único parcial na `chave` enquanto o aviso está aberto, abertos, resolvidos, e GIN em
  `area_ids`.

### 011_salas_e_botoeira_eventos

- **`salas`** ganha `andar`, `bloco` e `capacidade`, mais `cadastrada_em` (nulo quer dizer que a sala
  surgiu pela botoeira e ainda não tem nome).
- **`botoeiras`** ganha `online_desde`.
- **Tabela `botoeira_eventos`:** `sala_id`, `tipo` (`online | offline | estado`), `estado`,
  `anterior`, `retido`, `criado_em`.

### 012_turnos

- **Tabela `turnos`:**
  - `usuario_id`, `inicio`, `fim`;
  - `encerrado_por`: `proprio`, `logout`, `sessoes_encerradas`, `desativacao`, `areas_alteradas` ou
    `expirado`;
  - `periodo`, uma coluna tstzrange gerada;
  - índice único com um turno aberto por usuário, e índice GIST em `periodo`.
- **Tabela `turno_areas(turno_id, area_id)`:** o retrato das áreas no início do turno.

### 013_metas_e_escalonamento

- `chamados.meta_resposta_seg` e `chamados.meta_atendimento_seg`: o retrato da meta no recebimento,
  com backfill pela meta vigente.
- Índices:
  - `chamados_recebido`;
  - `chamados_assumido_por`;
  - `chamado_eventos_tipo`;
  - único em `chamado_eventos(chamado_id, detalhe->>'etapa') WHERE tipo='escalonado'`.
- **Função `situacao_meta(recebido, assumido, cancelado, meta_seg, agora)`** devolve `dentro`, `fora`
  ou NULL. É a única definição de "dentro da meta".

### 014_filtros_salvos

- `filtros_salvos`: `usuario_id`, `tela` (`historico | analise | auditoria`), `nome`, `filtros`.
  O trio `usuario_id`, `tela`, `nome` é único.

### 015_rotas_por_sala

- `rotas_sala`: `sala_id`, `padrao`, `area_id`, `prioridade_minima`. O trio `sala_id`, `padrao`,
  `area_id` é único.

### 016_push_envios

- `push_envios`:
  - `motivo`: `chamado`, `emergencia`, `transferencia`, `aviso`, `escalonamento` ou `aprovacao`;
  - `chamado_id`, `aviso_id`, `tokens`, `falhas`, `invalidos`;
  - `latencia_ms`, medida do `recebido_em` até o Expo aceitar o envio;
  - `erro`.

### 017_achados

- **Tabela `achados`:**

  | Coluna          | Observação |
  | --------------- | ---------- |
  | `tipo`          | —          |
  | `chave`         | —          |
  | `area_ids`      | —          |
  | `sala_id`       | —          |
  | `dados`         | —          |
  | `texto`         | —          |
  | `sugestao`      | —          |
  | `chamado_ids`   | —          |
  | `relevancia`    | —          |
  | `criado_em`     | —          |
  | `atualizado_em` | —          |
  | `confirmado_em` | —          |
  | `fechado_em`    | —          |

- Índice único parcial na `chave` enquanto o achado está aberto.

## 2. Permissões e escopo

O catálogo (`Permissao`) fica em `packages/contrato`. O mapa perfil → permissões fica só no
servidor, em `src/modulos/permissoes/catalogo.ts`.

| Permissão                                   | agente | líder | gestor | admin | painel |
| ------------------------------------------- | ------ | ----- | ------ | ----- | ------ |
| `chamados.ver`                              | ✓      | ✓     | ✓      | ✓     |        |
| `chamados.atender`                          | ✓      | ✓     | ✓      | ✓     |        |
| `chamados.concluir_de_outros`               |        | ✓     | ✓      | ✓     |        |
| `chamados.ver_todas_areas`                  |        |       | ✓      | ✓     |        |
| `chamados.exportar`                         |        | ✓     | ✓      | ✓     |        |
| `turnos.registrar`                          | ✓      | ✓     | ✓      |       |        |
| `operacao.ver`                              |        | ✓     | ✓      | ✓     |        |
| `avisos.receber`, `avisos.resolver`         |        | ✓     | ✓      | ✓     |        |
| `analise.ver`, `analise.ver_pessoas`        |        | ✓     | ✓      | ✓     |        |
| `usuarios.aprovar`                          |        | ✓     |        | ✓     |        |
| `usuarios.gerir`                            |        |       |        | ✓     |        |
| `areas.gerir`, `salas.gerir`, `rotas.gerir` |        |       |        | ✓     |        |
| `config.ver`                                |        | ✓     | ✓      | ✓     |        |
| `config.gerir`, `auditoria.ver`             |        |       |        | ✓     |        |
| `sistema.ver`                               |        |       | ✓      | ✓     |        |
| `painel.ver`                                |        |       | ✓      | ✓     | ✓      |

- **Usuário não aprovado:** o conjunto de permissões fica vazio. Ainda funcionam `/auth/eu`, o
  primeiro acesso, as próprias sessões e o logout.
- **`perfisCom(p)`** é a única forma de o SQL citar perfis.
- **`UsuarioAtual`:**

  | Campo                 | Observação                                 |
  | --------------------- | ------------------------------------------ |
  | `id`, `nome`, `email` | —                                          |
  | `perfil`              | —                                          |
  | `areaIds`             | —                                          |
  | `permissoes`          | um Set                                     |
  | `escopo`              | `{todas:true}` ou `{todas:false, areaIds}` |
  | `aprovacao`           | —                                          |
  | `sessaoId`            | —                                          |
  | `origem`              | `{ip, agenteUsuario}`                      |

- **`exigirPermissao(...ps)`** responde 403. `exigirPerfil` e `veTodasAsAreas` deixam de existir.
- **O JWT leva `sid`,** que é o `familia_id` da sessão. O `carregarUsuarioAtual` confere se a sessão
  ainda está aberta, então encerrar uma sessão derruba o acesso na hora.
- **`permissoes/escopo.ts`:**

  | Função                                                 | O que faz                                                                                 |
  | ------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
  | `areasDoEscopo(u)`                                     | devolve as áreas do escopo; nulo quer dizer todas                                         |
  | `resolverFiltroDeAreas(db, u, pedidas, acao, recurso)` | se alguma área pedida está fora do escopo, registra em `auditoria_acessos` e responde 404 |
  | `negarAcesso(...)`                                     | grava fora da transação                                                                   |

- **Como cada caminho respeita o escopo:**

  | Caminho        | Regra                                                                                                                                                                                                                                                                                    |
  | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | REST           | o que pertence a uma área (chamado, aviso, achado, aprovação, configuração da área, filtro `areaIds`) responde 404 com auditoria; as listas filtram em silêncio                                                                                                                          |
  | WebSocket      | a conexão guarda as permissões e o escopo. `enviarParaAreas` alcança quem tem `chamados.ver` e área em comum. O painel recebe `painel.chamado`, sem nomes. `enviarAviso` segue as áreas do aviso, e um aviso sem área vai só para o escopo global. `desconectarSessao` derruba a conexão |
  | Push           | escolhido por permissão e áreas. `'gestao'` são os perfis com `avisos.receber` e escopo global. `'lideres'` são os líderes das áreas do aviso; sem líder, vai para a gestão                                                                                                              |
  | SQL da análise | tudo recebe `$areas::uuid[]`, e nulo quer dizer todas. A confiabilidade é global                                                                                                                                                                                                         |

## 3. Módulos e endpoints

### Infraestrutura compartilhada (`src/compartilhado/`)

| Arquivo         | O que faz                                                           |
| --------------- | ------------------------------------------------------------------- |
| `relogio.ts`    | relógio injetável                                                   |
| `tempo.ts`      | `FUSO_HORARIO`                                                      |
| `zodFastify.ts` | validador e serializador por Zod; o serializador é uma lista branca |
| `endpoint.ts`   | `registrarEndpoint`, que lê do registro do contrato                 |
| `contexto.ts`   | ip e user agent                                                     |
| `csv.ts`        | geração de CSV                                                      |

O agendador fica em `src/agendador/`.

### Comportamentos principais

- **`auditoria.mudar(db, ctx, fn)`**
  - Abre a transação, e `fn(c, auditar)` grava em `auditoria_admin` no mesmo cliente.
  - Falha se `fn` não gerou nenhum registro.
  - O retrato vem dos DTOs, sem `senha_hash` e sem tokens.
  - Os efeitos colaterais (hub, push) rodam depois da transação.
  - **Desfazer** consulta `desfazedores[acao]` e responde 409 nestes casos:
    - `mudou_depois`: o estado atual já não é o `depois` do registro;
    - `nao_reversivel`;
    - `ja_desfeita`.
- **Sessões**
  - A rotação continua como hoje: a sessão nova herda `familia_id` e o rótulo.
  - Encerrar uma sessão revoga a família inteira e chama `hub.desconectarSessao`.
  - O painel tem sessão de `PAINEL_RENOVACAO_DIAS` (180).
- **Login**
  - Cada falha vira uma linha em `tentativas_login`.
  - Um convidado sem senha gasta o mesmo tempo do argon e recebe 401.
- **Cadastro**
  - Quem se cadastra fica pendente.
  - O primeiro acesso grava a `area_solicitada_id` e abre o aviso `cadastro_pendente`.
  - Com a política `automatica`, funciona como hoje.
  - `CADASTRO_ABERTO` e `CADASTRO_DOMINIOS` continuam só no ambiente. A tela só pode restringir.
- **Turnos**
  - `POST /eu/turno {emServico}` é idempotente e guarda o retrato das áreas.
  - O turno fecha no logout da última sessão, em "sair de todos", na desativação, na troca de área
    (e reabre com as áreas novas) e por expiração.
- **`notificacoes/destinatarios.ts`** é puro:
  - Chamado normal dentro do expediente: vai para quem está em serviço. Se ninguém estiver, vale
    `semNinguemEmServico`, que por padrão é `todos`, como hoje.
  - Fora do expediente: vale `foraDoExpediente` (`normal`, `lideres`, `gestao` ou `ninguem`).
  - Emergência: vai para quem está em serviço, ou para todos da área se ninguém estiver (ou se
    `todosDaAreaSempre` estiver ligado). Ignora o expediente.
- **Escalonamento**
  - Olha os chamados aguardando há menos de 24 h e lê as etapas da área principal.
  - Para cada etapa vencida, grava o evento `escalonado` uma vez só, com `ON CONFLICT DO NOTHING`.
  - A etapa gravada gera o aviso `escalonamento:<id>:<etapa>`, o push e `chamado.atualizado`.
  - Nunca muda o status nem as áreas.
  - Os avisos fecham quando o chamado é assumido, concluído ou cancelado.
  - Fora do expediente, só escalona a prioridade alta.
- **`ServicoBotoeiras`**
  - `atualizarStatus(sala, status, retido)`: o `retido` vem do `tratar` do MQTT, sem mudar o
    contrato.
  - Grava em `botoeira_eventos` quando o status muda, ou quando chega um `online` que não é retido;
    isso conta como reconexão.
  - Fecha o aviso de offline quando a botoeira volta.
  - `garantirSala` abre o aviso `botoeira_nova`.
  - Os monitores de offline e de sala sem chamado abrem avisos.
- **`ServicoPush`**
  - `enviar` devolve `{tokensInvalidos, falhas}`.
  - `disparar` grava em `push_envios`, com a latência.
- **`IntegracaoMqtt`** recebe um `ObservadorBroker` (`app.sistema`) no lugar do hub. Ele grava em
  `eventos_sistema` e abre e fecha o aviso `broker`.

### Endpoints

As respostas seguem os schemas do contrato. _compat_ quer dizer que a mudança só acrescenta.

**Autenticação e "eu"**

| Endpoint                                        | Permissão          | Observações                                                                                                |
| ----------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `POST /auth/login` _compat_                     | —                  | aceita `dispositivo?:{plataforma, rotulo, versaoApp}`; a resposta traz `usuario` e `permissoes`            |
| `POST /auth/refresh` _compat_                   | —                  | —                                                                                                          |
| `POST /auth/logout` _compat_                    | —                  | —                                                                                                          |
| `POST /auth/cadastro` _compat_                  | —                  | —                                                                                                          |
| `POST /auth/eu/primeiro-acesso` _compat_        | —                  | —                                                                                                          |
| `GET /auth/eu`                                  | —                  | `EuDto`: `UsuarioDto` mais `permissoes`, `escopo`, `aprovacao`, `areaSolicitada`, `emServico` e `sessaoId` |
| `POST /auth/eu/senha`                           | —                  | —                                                                                                          |
| `POST /auth/convite/aceitar`                    | —                  | —                                                                                                          |
| `POST /auth/redefinir-senha`                    | —                  | —                                                                                                          |
| `POST /auth/painel {codigo}`                    | —                  | sessão do painel                                                                                           |
| `POST/DELETE /dispositivos`                     | —                  | o painel recebe 403                                                                                        |
| `GET /eu/sessoes`                               | —                  | —                                                                                                          |
| `DELETE /eu/sessoes/:id`                        | —                  | —                                                                                                          |
| `POST /eu/sessoes/encerrar-todas {manterAtual}` | —                  | —                                                                                                          |
| `GET/POST/DELETE /eu/filtros`                   | —                  | —                                                                                                          |
| `GET/POST /eu/turno`                            | `turnos.registrar` | —                                                                                                          |

**Chamados**

| Endpoint                        | Permissão           | Observações                                                               |
| ------------------------------- | ------------------- | ------------------------------------------------------------------------- |
| `GET /chamados`                 | `chamados.ver`      | filtros novos: `ids`, `assumidoPor`, `pedido`, `prioridade`, `q`, `antes` |
| `GET /chamados/meus`            | —                   | `{emAndamento, concluidosHoje}`                                           |
| `GET /chamados/:id`             | —                   | traz `mesmaSala:{hojeTotal, hojeMesmoPedido, ultimos[]}`                  |
| `POST /chamados/:id/concluir`   | —                   | aceita `{observacao?≤500, etiquetas?≤5}`                                  |
| `POST /chamados/:id/transferir` | —                   | aceita `{area, motivo?≤200}`                                              |
| `GET /chamados/exportar`        | `chamados.exportar` | CSV, `de` e `ate` obrigatórios, até 366 dias                              |
| `GET /relatorios/tempos`        | `analise.ver`       | —                                                                         |

O `ChamadoDto` ganha `sala:{id, codigo, nome, andar, bloco}` e `metaRespostaSeg`.

**Operação, avisos e painel**

| Endpoint                                             | Permissão         | Resposta                                                                  |
| ---------------------------------------------------- | ----------------- | ------------------------------------------------------------------------- |
| `GET /operacao/agora`                                | `operacao.ver`    | `{aguardando, aCaminho, concluidosHoje, emergencias, emServico, kpis}`    |
| `GET /operacao/salas`                                | —                 | situação de cada sala                                                     |
| `GET /operacao/salas/:id`                            | —                 | `{sala, botoeira, abertos, historico, recorrentes, linhaDoTempo, semana}` |
| `GET /operacao/equipe`                               | —                 | —                                                                         |
| `GET /botoeiras`                                     | `operacao.ver`    | —                                                                         |
| `GET /avisos?estado=abertos\|resolvidos_hoje\|todos` | `avisos.receber`  | —                                                                         |
| `POST /avisos/:id/resolver {nota?}`                  | `avisos.resolver` | —                                                                         |
| `GET /painel/estado`                                 | `painel.ver`      | sem nomes                                                                 |

**Análise.** Tudo pede `analise.ver` e aceita `?de&ate&areaIds`. O período vai até 400 dias e é
comparado com o período anterior de mesmo tamanho.

| Endpoint                                   | O que devolve                                                |
| ------------------------------------------ | ------------------------------------------------------------ |
| `/analise/visao-geral`                     | indicadores com valor, anterior e delta; `porDia`; `porArea` |
| `/analise/quando`                          | `mapaDeCalor`, `demandaVsEquipe`, `simultaneos`              |
| `/analise/onde`                            | salas com reincidência em 24 h; pedidos com espera           |
| `/analise/roteamento`                      | `transferencias`, `semRota`                                  |
| `/analise/desistencia`                     | faixas de espera `0-2`, `2-5`, `5-10`, `10-20` e `20+`       |
| `/analise/equipe`                          | — (pede também `analise.ver_pessoas`)                        |
| `/analise/confiabilidade`                  | —                                                            |
| `/analise/emergencias`                     | —                                                            |
| `/analise/achados`, `/analise/achados/:id` | —                                                            |

Como é calculado:

- mediana e p90 com `percentile_cont`;
- a meta com `situacao_meta()`;
- dia da semana e hora com `AT TIME ZONE $fuso`;
- pessoas por hora pela sobreposição de `turnos.periodo`;
- chamados simultâneos por soma acumulada;
- `statement_timeout` de 5 s.

**Administração.** Toda escrita é auditada.

| Endpoint                                                                                                             | Permissão          | Observações                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `GET /admin/usuarios`                                                                                                | `usuarios.gerir`   | aceita `?q&perfil&areaId&situacao&antes`; a situação é `ativo`, `pendente`, `convidado`, `bloqueado` ou `desativado`           |
| `GET /admin/usuarios/:id`                                                                                            | —                  | a ficha: dispositivos, sessões, chamados em 30 dias, histórico da auditoria, tentativas                                        |
| `POST /admin/usuarios`                                                                                               | —                  | `{nome, email, perfil, areaIds, motivo?}` devolve `{usuario, convite}`; sem senha                                              |
| `PATCH /admin/usuarios/:id`                                                                                          | —                  | sem `senha`                                                                                                                    |
| `POST /admin/usuarios/:id/{desativar,reativar,desbloquear,convite,redefinicao-senha,codigo-painel,sessoes/encerrar}` | —                  | —                                                                                                                              |
| `POST /admin/usuarios/lote`                                                                                          | —                  | `{ids≤100, acao, areaIds?, motivo}`                                                                                            |
| `GET /aprovacoes`                                                                                                    | `usuarios.aprovar` | o líder vê só as próprias áreas                                                                                                |
| `POST /aprovacoes/:id/{aprovar,recusar}`                                                                             | `usuarios.aprovar` | —                                                                                                                              |
| `GET /admin/acessos/sessoes`                                                                                         | —                  | —                                                                                                                              |
| `DELETE /admin/acessos/sessoes/:id`                                                                                  | —                  | —                                                                                                                              |
| `GET /admin/acessos/tentativas?agrupar=usuario\|ip`                                                                  | —                  | —                                                                                                                              |
| `GET /admin/acessos/negados`                                                                                         | —                  | —                                                                                                                              |
| `/admin/areas`                                                                                                       | `areas.gerir`      | —                                                                                                                              |
| `/admin/rotas`                                                                                                       | `rotas.gerir`      | `PATCH /admin/rotas/:id`, `GET /admin/rotas/matriz`                                                                            |
| `/admin/salas/:id/rotas`                                                                                             | —                  | —                                                                                                                              |
| `POST /admin/rotas/simular {sala, pedido, prioridade, em?}`                                                          | —                  | devolve `{areas, origem, regra, metaRespostaSeg, dentroDoExpediente, escalonamento, destinatarios, esperaMedianaNessaHoraSeg}` |
| `/admin/salas`                                                                                                       | `salas.gerir`      | aceita `andar`, `bloco` e `capacidade`; cadastrar a sala fecha o aviso `botoeira_nova`                                         |
| `GET /configuracoes?areaId`                                                                                          | `config.ver`       | —                                                                                                                              |
| `PUT /admin/configuracoes/:chave`                                                                                    | `config.gerir`     | —                                                                                                                              |
| `DELETE /admin/configuracoes/:chave?areaId`                                                                          | `config.gerir`     | —                                                                                                                              |
| `GET /admin/auditoria`                                                                                               | `auditoria.ver`    | aceita `formato=csv`                                                                                                           |
| `POST /admin/auditoria/:id/desfazer {motivo}`                                                                        | —                  | —                                                                                                                              |

**Saúde**

| Endpoint                  | Permissão     | Observações                                         |
| ------------------------- | ------------- | --------------------------------------------------- |
| `GET /saude`              | —             | público, como hoje                                  |
| `GET /sistema/saude`      | `sistema.ver` | broker, banco, tempo real, push, botoeiras, tarefas |
| `GET /sistema/botoeiras`  | —             | —                                                   |
| `GET /sistema/latencia`   | —             | —                                                   |
| `GET /sistema/incidentes` | —             | —                                                   |

O RSSI e a versão do firmware não aparecem: o contrato MQTT não muda.

### WebSocket

A conexão é `/ws?token=`. Eventos:

- `conectado`;
- `chamado.novo`, `chamado.atualizado`, `chamado.cancelado`, `chamado.removido`;
- `botoeira.atualizada`;
- `aviso.novo`, `aviso.atualizado`, `aviso.resolvido`;
- `turno.atualizado`;
- `painel.chamado`, `painel.em_servico`.

## 4. Agendador

`Agendador.executar(nome, agora)`:

- pega `pg_try_advisory_lock` e pula a execução se a trava estiver ocupada;
- não roda duas execuções da mesma tarefa ao mesmo tempo;
- grava em `agendador_execucoes`;
- registra o erro em `eventos_sistema` e não o lança.

`criarApp` recebe `relogio?` e `fuso?`. No `main.ts`, o código chama `app.agendador.iniciar()` e
`parar()`.

| Tarefa              | Intervalo |
| ------------------- | --------- |
| `monitor.botoeiras` | 60 s      |
| `escalonamento`     | 60 s      |
| `turnos.expirar`    | 15 min    |
| `achados.hora`      | 60 min    |
| `achados.completo`  | às 3h     |
| `retencao`          | às 4h     |

**Motor de achados.** Cada regra tem `{tipo, frequencia, consultar(db, limites, agora) → Caso[],
redigir(caso)}`.

- O motor faz upsert pela chave e fecha os achados abertos da regra que não reapareceram.
- `portugues.ts` tem `listaDias`, `vezes`, `plural`, `faixaHoras` e `duracao`.
- A regra de capacidade:
  - trabalha em faixas de 2 h em 28 dias;
  - exige pelo menos 10 chamados, espera maior que 1,5× a meta e mais de 2 chamados por pessoa;
  - junta as faixas adjacentes;
  - só dá a sugestão com pelo menos 3 ocorrências de cada lado (com e sem a pessoa a mais).

## 5. Contrato

- **`packages/contrato/src`:**
  - `permissoes`, `comum`;
  - um arquivo por assunto;
  - `tempoReal`;
  - `endpoints`, um registro com `{metodo, url, permissao, params?, consulta?, corpo?, resposta?,
audita?}`.
- **Continuam na API:**
  - o contrato MQTT;
  - o schema do ambiente;
  - os tipos das linhas do banco;
  - o mapa perfil → permissões.
- **Build:** com `tsc`, para `dist`. O Turbo roda com `dependsOn: ['^build']`.

## 6. Testes

**Mudanças em `tests/ambiente.ts`:**

- o `limpar()` inclui as tabelas novas com `CASCADE`, roda `semear_configuracoes()` e limpa o cache;
- helpers `ouvirTempoReal` e `RelogioFalso`;
- `tests/fixtures/historico.ts`.

| Teste       | Arquivo                 | O que prova                                                                                                             |
| ----------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| T21         | `permissoes.test.ts`    | Para cada endpoint do registro: sem token responde 401 e sem permissão responde 403                                     |
| T22         | `isolamento.test.ts`    | Fora da área responde 404 e registra auditoria em todas as rotas novas; as listas filtram; WS e push respeitam o escopo |
| T23         | `painel.test.ts`        | O painel não recebe nomes e recebe 403 fora do painel; o código serve uma vez só                                        |
| T24         | `sessoes.test.ts`       | —                                                                                                                       |
| T25         | `cadastro.test.ts`      | Aprovação                                                                                                               |
| T26         | `pessoas.test.ts`       | Convite, redefinição, desbloqueio, lote                                                                                 |
| T27         | `auditoria.test.ts`     | A auditoria grava na mesma transação                                                                                    |
| T28         | `auditoria.test.ts`     | Desfazer                                                                                                                |
| T29         | `turnos.test.ts`        | Turnos e destinatários                                                                                                  |
| T30         | `turnos.test.ts`        | Fora do expediente                                                                                                      |
| T31         | `escalonamento.test.ts` | Escalonamento                                                                                                           |
| T32         | `avisos.test.ts`        | —                                                                                                                       |
| T33         | `botoeiras.test.ts`     | —                                                                                                                       |
| T34         | `rotas.test.ts`         | O simulador dá o mesmo resultado da realidade                                                                           |
| T35 a T37   | `analise.test.ts`       | —                                                                                                                       |
| T38a a T38g | `achados.test.ts`       | —                                                                                                                       |
| T39         | `agendador.test.ts`     | —                                                                                                                       |
| T40         | `retencao.test.ts`      | —                                                                                                                       |
| T41         | `saude.test.ts`         | —                                                                                                                       |
| T42         | `chamados.test.ts`      | —                                                                                                                       |

Testes de unidade: o catálogo de permissões, `escolherDestinatarios`, `dentroDoExpediente`,
`metaDoChamado`, `resolverAreasDaSala` e `portugues.ts`.
