# Operação: subir, configurar e recuperar

## 1. Componentes e portas

| Componente                                                     | Como roda                                                                                | Porta                      |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------- |
| PostgreSQL                                                     | Docker (`infra/docker-compose.yml` no notebook, `compose.yaml` no servidor)              | 5432 (ou `POSTGRES_PORTA`) |
| Backend (API, WebSocket, console em `/console`, app em `/app`) | `pnpm --filter @botoeira/api dev`, ou `pnpm build` e `pnpm --filter @botoeira/api start` | 3000                       |
| Broker MQTT                                                    | PoC: público `broker.hivemq.com`. Piloto: Mosquitto privado (seção 6)                    | 1883 / 8883                |

Quem usa o quê:

- **Agentes** usam o app do celular (APK, ou `/app` no navegador): fila, chamado, emergência, meus
  chamados e perfil.
- **Líderes, gestão e administração** usam o **console** no computador, em `/console`: operação
  (Agora, Salas, Avisos, Histórico), análise e administração (Pessoas, Acessos, Rotas,
  Configurações, Auditoria, Saúde). O console mostra só o que a permissão da pessoa deixa.
- **Painel de parede (TV):** `/console/painel`, pareado com o código que o administrador gera em
  Pessoas, na ficha do painel. Mostra os chamados sem o nome de ninguém.
- A raiz (`/`) leva ao console.

## 2. Configuração

Há dois lugares:

- **`apps/api/.env`** (nunca versionado): o que o backend precisa para subir. Copie o
  `apps/api/.env.example` e preencha.
- **Console → Configurações:** o que muda a operação sem reiniciar nada, com cada mudança na
  Auditoria (e desfazível por lá): metas e escalonamento por área, expediente, quem recebe cada
  aviso, emergência, achados, política de cadastro, retenção dos dados e turnos.

### `apps/api/.env`

- `APP_ENV`: `local` (padrão, notebook e demonstração), `piloto` ou `producao`. Fora do `local`, o backend **se recusa a subir** e lista o que está errado quando encontra:
  - `JWT_SEGREDO` ou `ADMIN_SENHA` iguais aos do `.env.example`;
  - `CORS_ORIGENS` com `*` ou com alguma origem que não comece com `https://`;
  - `MQTT_URL` vazia, sem `mqtts://` ou apontando para um broker público (`broker.hivemq.com`, `test.mosquitto.org`, `broker.emqx.io`);
  - autocadastro aberto (`CADASTRO_ABERTO` vazio ou `true`) sem `CADASTRO_DOMINIOS`.
    No `local` o backend sobe assim mesmo (é a demonstração), mas escreve no log um aviso `ATENCAO: APP_ENV=local aceita N configuracao(oes) insegura(s)` com a mesma lista. Se esse aviso aparecer num servidor, falta `APP_ENV=piloto`.
- `TRUST_PROXY`: só com proxy reverso (HTTPS) na frente da API. Informe o IP ou a faixa do proxy (ex.: `127.0.0.1` ou `10.0.0.0/8`). Vazio, o `X-Forwarded-For` é ignorado; ligado para qualquer origem, o IP poderia ser forjado para escapar do limite de login.
- `JWT_SEGREDO`: valor aleatório longo. Gere com `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
- `ACESSO_MINUTOS` e `RENOVACAO_DIAS`: validade do token de acesso e da sessão do app e do
  console. `PAINEL_RENOVACAO_DIAS` (padrão 180): a do painel de parede, que fica meses sem ninguém
  para entrar de novo.
- `FUSO_HORARIO` (padrão `America/Sao_Paulo`): o fuso das contas de dia e hora (o "hoje" do app, o
  expediente e a análise).
- `ADMIN_EMAIL` / `ADMIN_SENHA`: primeiro administrador, criado na primeira subida se não existir nenhum.
- `MQTT_URL`, `MQTT_RAIZ`: broker e raiz de tópicos. Precisam ser **iguais** aos do firmware (`MQTT_BROKER` e `TOPICO_RAIZ`).
- `PUSH_HABILITADO`: `true` envia push pelo Expo Push Service (precisa do APK configurado, veja [apk.md](apk.md)).
- `WEB_DIR` e `CONSOLE_WEB_DIR`: pastas dos builds do app (`apps/agente/dist`) e do console
  (`apps/console/dist`). Vazias, o backend usa essas duas, relativas a ele. Na imagem Docker já
  vêm apontadas para os builds de dentro dela.
- `CADASTRO_ABERTO` e `CADASTRO_DOMINIOS`: veja a seção 4.
- `POSTGRES_SENHA`: só para o `compose.yaml` do servidor (seção 3), que cria o banco com ela.

**Saíram do `.env`** e estão em Console → Configurações: o tempo para avisar que uma botoeira está
offline (antes `BOTOEIRA_OFFLINE_MINUTOS`, padrão 5 min) e o tempo de "sala aguardando sem
chamado" (antes `SALA_SEM_CHAMADO_MINUTOS`, padrão 2 min). Se ainda estiverem no seu `.env`, o
backend ignora.

O backend aplica as migrações do banco sozinho ao iniciar (`apps/api/migrations/*.sql`) e roda as
tarefas periódicas (monitor das botoeiras, escalonamento, expiração de turnos, achados e retenção)
pelo agendador ([ADR-0007](adr/0007-avisos-escalonamento-e-agendador.md)). Com mais de uma
instância, cada tarefa roda numa só.

## 3. Rodar

### No notebook (desenvolvimento e demonstração)

```bash
pnpm infra:up                                   # banco (POSTGRES_PORTA=5433 se a 5432 estiver ocupada)
pnpm --filter @botoeira/api seed:demo           # opcional: contas de demonstração e 4 semanas de histórico
pnpm --filter @botoeira/api dev                 # API (recarrega ao salvar)
pnpm --filter @botoeira/console dev             # console com recarga (porta 5173)
# ou, modo "produção", com o console e o app servidos pela API:
pnpm build && pnpm --filter @botoeira/api start
```

Após mudar o app ou o console, gere de novo a versão web: `pnpm build`.

### No servidor do Hub (piloto)

Uma máquina com Docker roda o banco, o broker privado e a API, que já traz o console e o app web:

```bash
# uma vez: certificados e credenciais do broker (seção 6) e o apps/api/.env com APP_ENV=piloto
docker compose --env-file apps/api/.env up -d --build
docker compose --env-file apps/api/.env logs -f api   # confira a subida
```

A imagem é a do `apps/api/Dockerfile` (`docker build -f apps/api/Dockerfile .` na raiz). Ela roda
como usuário sem privilégio e não carrega segredo nenhum: tudo vem do `apps/api/.env`. O
`MQTT_URL` tem de usar o mesmo nome ou IP do certificado do broker (o do `gerar-certificados.sh`),
e o `MQTT_CA_ARQUIVO` já é montado pelo compose.

**Saúde:** `GET http://localhost:3000/saude` → `{"ok":true,"banco":true,"mqtt":true}`. Com `mqtt:false`, o backend perdeu o broker. Ele tenta reconectar a cada 5 s e abre um aviso para a gestão. O detalhe (broker, banco, tempo real, push, botoeiras e incidentes) está em Console → Saúde.

### Acesso pelo celular

1. Notebook e celular no **mesmo Wi-Fi**. Descubra o IP do notebook com `ipconfig` ("Endereço IPv4", ex.: `192.168.1.2`).
2. Libere a porta 3000 no Firewall do Windows (PowerShell **como administrador**):
   ```powershell
   New-NetFirewallRule -DisplayName "Botoeira backend 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```
3. Navegador do celular: `http://IP-DO-NOTEBOOK:3000/app`. No APK, o endereço fica em "Configurar servidor", na tela de login.

## 4. Contas de usuário

- **Convite:** em Console → Pessoas, o administrador convida pelo e-mail e escolhe perfil e áreas.
  O link vale uma vez; a pessoa cria a própria senha.
- **Autocadastro pelo app:** quem toca em "Criar uma conta" responde o questionário (nome e área)
  e fica **aguardando aprovação** de um líder da área ou do administrador, em Console → Pessoas.
  Até lá, não vê chamado nenhum. A política fica em Configurações → Cadastro: `aprovacao` (padrão)
  ou `automatica` (a área vale na hora, e a gestão é avisada).
- Para aceitar só e-mails institucionais, use `CADASTRO_DOMINIOS=hubgoias.com.br` no `apps/api/.env` (vários domínios separados por vírgula). Para desligar o autocadastro, use `CADASTRO_ABERTO=false`. Reinicie o backend depois de mudar.
- **Esqueceu a senha:** o administrador gera um link de
  redefinição na ficha da pessoa. Senhas erradas demais bloqueiam a conta; o desbloqueio também é
  pela ficha.
- **Sessões:** cada pessoa vê no Perfil (app) os aparelhos onde a conta está aberta e encerra os
  outros. O administrador encerra todas pela ficha, e desativar a pessoa corta o acesso na hora
  (tokens, push e WebSocket).

Os perfis são agente, líder, gestor, administrador e painel, cada um com as suas permissões
([ADR-0005](adr/0005-permissoes-por-capacidade.md)). O isolamento por área é sempre do servidor.

**Tutorial guiado** ([ADR-0010](adr/0010-tutorial-guiado.md)): no primeiro acesso, o app e o
console mostram cada parte da tela, conforme o perfil. A pessoa pode pular. Para rever, use
"Rever tutorial" no Perfil do app ou no menu do console; o botão de ajuda no topo de uma tela
explica só aquela tela. Quem já viu fica registrado no servidor, por pessoa. No APK, o tutorial
termina com o teste do alarme; quem pula vê na fila a faixa "Teste o alarme deste celular" até
testar.

## 5. Áreas, salas e rotas

Tudo pelo console, sem mexer no código, e cada mudança vai para a Auditoria:

- **Rotas** (Console → Rotas): ligam o código do pedido (`limpeza`) ou um prefixo (`manut_*`) a uma ou mais áreas, com exceções por sala. O simulador mostra para onde um pedido iria, com as mesmas regras da produção. Um pedido sem rota vai para a **Triagem**, e a gestão recebe um aviso.
- **Salas** (Console → Salas): nome, andar, bloco e capacidade. O código precisa ser igual ao `SALA_ID` do firmware. Uma sala desconhecida que enviar chamado é criada automaticamente, para o chamado não se perder, e aparece como botoeira nova nos Avisos.
- **Áreas** (Console → Configurações → Áreas): nome e ativação.

As rotas iniciais seguem a seção 3 da especificação (ar-condicionado → Segurança, confirmado).

## 6. Broker MQTT privado (obrigatório no piloto: F1/F2)

```bash
cd infra/mosquitto
./gerar-certificados.sh 192.168.1.2              # IP/nome do broker -> certs/ (ca.crt vai para a botoeira e o backend)
./gerar-credenciais.sh backend 'SENHA_FORTE_BACKEND'
./gerar-credenciais.sh sala-03 'SENHA_FORTE_SALA03'   # uma credencial por botoeira (usuário = código da sala)
cd ../.. && docker compose -f infra/docker-compose.yml --profile broker up -d
```

1. Ajuste a raiz em `infra/mosquitto/acl` (hoje `hubgoias/botoeira`).
2. Coloque a **mesma** raiz em `MQTT_RAIZ` (backend) e em `TOPICO_RAIZ` (firmware).
3. No `apps/api/.env`: `MQTT_URL=mqtts://192.168.1.2:8883`, `MQTT_USUARIO=backend`, `MQTT_SENHA=...`, `MQTT_CA_ARQUIVO=../../infra/mosquitto/certs/ca.crt`.

A ACL deixa cada botoeira publicar só em `chamados`, `alertas` e no próprio `status`/`estado`, e assinar só a própria `resposta` (teste T13).

> **Limitação conhecida do contrato atual:** todas as botoeiras publicam no mesmo tópico `<raiz>/chamados` e a sala vai dentro do JSON. O broker não consegue impedir uma botoeira clonada de mandar um JSON com outra sala. Para fechar isso, seria preciso um tópico por sala (`<raiz>/<sala>/chamados`), uma mudança de contrato a combinar com o firmware.

## 7. Backup e recuperação

```bash
./infra/backup.sh                                          # gera infra/backups/botoeira-AAAA-MM-DD_HHMMSS.dump (mantém 30)
./infra/restaurar.sh infra/backups/ARQUIVO.dump            # restaura num banco de TESTE e mostra contagens
./infra/restaurar.sh infra/backups/ARQUIVO.dump --producao # SOBRESCREVE o banco (pare o backend antes)
```

**Backup diário (Windows):** no Agendador de Tarefas, crie uma tarefa diária com o programa `C:\Program Files\Git\bin\bash.exe` e o argumento `-c "cd /c/Users/SEU_USUARIO/.../app_iot && ./infra/backup.sh"`.
Copie os `.dump` para fora do notebook (pendrive, nuvem). Backup que só existe no mesmo disco não protege contra perda do notebook.

### Recuperação

| Situação                                          | O que fazer                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend caiu                                      | Rode `pnpm --filter @botoeira/api start` de novo. Nada se perde: tudo é gravado no banco antes de notificar, e chamados abertos continuam na fila (T07).                                                                                                                                            |
| Banco corrompido ou notebook trocado              | Suba o Docker, rode `./infra/restaurar.sh BACKUP --producao`, depois o backend                                                                                                                                                                                                                      |
| Esqueceram a senha do admin                       | Outro administrador gera o link de redefinição em Console → Pessoas. Se não houver nenhum: `docker compose -f infra/docker-compose.yml exec postgres psql -U botoeira -c "DELETE FROM usuarios WHERE perfil='administrador'"` e reinicie o backend (recria a partir de `ADMIN_EMAIL`/`ADMIN_SENHA`) |
| Botoeira não muda de estado após "A caminho"      | Veja Console → Saúde (broker), a raiz de tópicos e a sala em Console → Salas. O detalhe do chamado avisa quando a botoeira não foi avisada                                                                                                                                                          |
| Chamado com o selo "Botoeira não acompanha mais"  | A botoeira reiniciou ou a sala fez outro pedido. O chamado continua valendo: vá até a sala ou confirme com ela, e conclua ou deixe a sala cancelar. "A caminho" e "Concluir" não aparecem na tela da botoeira                                                                                       |
| Aviso "sala aguardando, mas o chamado não chegou" | A botoeira está esperando atendimento, mas o chamado não chegou ao sistema (backend ou broker fora do ar na hora do pedido). Vá até a sala                                                                                                                                                          |

## 8. Problemas comuns

- **Celular não conecta:** confira o IP, o firewall (passo 3) e se o celular está no mesmo Wi-Fi. O app mostra "Sem conexão com o servidor (endereço)".
- **Push não chega:** só funciona no APK (não no Expo Go nem na web) e depende do FCM configurado ([apk.md](apk.md)). No Perfil do app, "Testar chamado" mostra se as notificações estão bloqueadas.
- **`pnpm test` falha com erro de conexão:** o PostgreSQL do Docker precisa estar rodando. O banco `botoeira_teste` é criado na primeira subida do container. Com o banco em outra porta, informe `TEST_DATABASE_URL=postgres://botoeira:botoeira@localhost:5433/botoeira_teste`.
- **`pnpm test:e2e` não conecta no broker:** suba o broker do teste com `pnpm e2e:broker` (porta 18830).
- **`pnpm test` recusa o banco:** os testes apagam o banco antes de rodar e só aceitam um banco cujo nome termine em `_teste`. Confira a `TEST_DATABASE_URL`.
- **OneDrive:** o projeto está numa pasta do OneDrive, e as pastas `node_modules` têm milhares de arquivos. Se a sincronização pesar, exclua `node_modules` da sincronização ou mova o projeto para fora do OneDrive.
