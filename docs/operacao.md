# Operação: subir, configurar e recuperar

## 1. Componentes e portas

| Componente                                  | Como roda                                                                                | Porta                      |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------- |
| PostgreSQL                                  | Docker (`infra/docker-compose.yml`)                                                      | 5432 (ou `POSTGRES_PORTA`) |
| Backend (API, WebSocket, app web em `/app`) | `pnpm --filter @botoeira/api dev`, ou `pnpm build` e `pnpm --filter @botoeira/api start` | 3000                       |
| Broker MQTT                                 | PoC: público `broker.hivemq.com`. Piloto: Mosquitto privado (`--profile broker`)         | 1883 / 8883                |

## 2. Configuração (`apps/api/.env`)

Copie `apps/api/.env.example` para `apps/api/.env`. Os campos mais importantes:

- `APP_ENV`: `local` (padrão, notebook e demonstração), `piloto` ou `producao`. Fora do `local`, o backend **se recusa a subir** e lista o que está errado quando encontra:
  - `JWT_SEGREDO` ou `ADMIN_SENHA` iguais aos do `.env.example`;
  - `CORS_ORIGENS` com `*` ou com alguma origem que não comece com `https://`;
  - `MQTT_URL` vazia, sem `mqtts://` ou apontando para um broker público (`broker.hivemq.com`, `test.mosquitto.org`, `broker.emqx.io`);
  - autocadastro aberto (`CADASTRO_ABERTO` vazio ou `true`) sem `CADASTRO_DOMINIOS`.
    No `local` o backend sobe assim mesmo (é a demonstração), mas escreve no log um aviso `ATENCAO: APP_ENV=local aceita N configuracao(oes) insegura(s)` com a mesma lista. Se esse aviso aparecer num servidor, falta `APP_ENV=piloto`.
- `TRUST_PROXY`: só com proxy reverso (HTTPS) na frente da API. Informe o IP ou a faixa do proxy (ex.: `127.0.0.1` ou `10.0.0.0/8`). Vazio, o `X-Forwarded-For` é ignorado; ligado para qualquer origem, o IP poderia ser forjado para escapar do limite de login.

- `JWT_SEGREDO`: valor aleatório longo. Gere com `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
- `ADMIN_EMAIL` / `ADMIN_SENHA`: primeiro administrador, criado na primeira subida se não existir nenhum.
- `MQTT_URL`, `MQTT_RAIZ`: broker e raiz de tópicos. Precisam ser **iguais** aos do firmware (`MQTT_BROKER` e `TOPICO_RAIZ`).
- `PUSH_HABILITADO`: `true` envia push pelo Expo Push Service (precisa do APK configurado, veja [apk.md](apk.md)).
- `BOTOEIRA_OFFLINE_MINUTOS`: minutos offline antes de avisar a gestão (RF13).
- `SALA_SEM_CHAMADO_MINUTOS` (padrão 2): se a botoeira fica "aguardando" por mais que isso e o sistema não tem nenhum chamado da sala, a gestão é avisada (o chamado se perdeu no caminho; vá até a sala).

O backend aplica as migrações do banco sozinho ao iniciar (`apps/api/migrations/*.sql`).

## 3. Rodar

```bash
docker compose -f infra/docker-compose.yml up -d     # banco
# Porta 5432 ocupada por outro Postgres? Use outra e ajuste a DATABASE_URL:
#   POSTGRES_PORTA=5433 docker compose -f infra/docker-compose.yml up -d
pnpm --filter @botoeira/api dev                         # desenvolvimento (recarrega ao salvar)
# ou, modo "produção":
pnpm build && pnpm --filter @botoeira/api start
```

Após mudar o app, gere de novo a versão web: `pnpm --filter @botoeira/agente build`.

**Saúde:** `GET http://localhost:3000/saude` → `{"ok":true,"banco":true,"mqtt":true}`. Com `mqtt:false`, o backend perdeu o broker. Ele tenta reconectar a cada 5 s e avisa a gestão no app.

### Acesso pelo celular

1. Notebook e celular no **mesmo Wi-Fi**. Descubra o IP do notebook com `ipconfig` ("Endereço IPv4", ex.: `192.168.1.2`).
2. Libere a porta 3000 no Firewall do Windows (PowerShell **como administrador**):
   ```powershell
   New-NetFirewallRule -DisplayName "Botoeira backend 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```
3. Navegador do celular: `http://IP-DO-NOTEBOOK:3000/app`. No APK, o endereço fica em "Configurar servidor", na tela de login.

## 4. Contas de usuário (autocadastro)

Qualquer pessoa com o app pode tocar em **"Criar conta"** no login (nome, e-mail e senha). No primeiro acesso, ela responde um questionário com **nome** e **área em que trabalha**. A partir daí, recebe **só os chamados dessa área**.

- A área escolhida **vale na hora** (decisão do projeto). A **gestão é avisada** no app e por push ("Novo usuário: Fulano entrou na área X").
- Depois do primeiro acesso, a pessoa **não consegue trocar a área sozinha**. Só o administrador muda, em **Cadastros → Usuários**, e também pode desativar a conta.
- Contas criadas assim são sempre **agente**. Gestor e administrador só são definidos pelo administrador.
- Para aceitar só e-mails institucionais, use `CADASTRO_DOMINIOS=hubgoias.com.br` no `apps/api/.env` (vários domínios separados por vírgula). Para desligar o autocadastro, use `CADASTRO_ABERTO=false`. Reinicie o backend depois de mudar.

> **Atenção à segurança:** com o autocadastro aberto e a área valendo na hora, quem tiver o app pode escolher **Segurança** e ver emergências. Fique de olho nos avisos de "Novo usuário" e, antes do piloto, considere ativar `CADASTRO_DOMINIOS`.

## 5. Usuários, áreas, salas e rotas

Tudo pela aba **Cadastros** do app, como administrador, sem mexer no código (RF10):

- **Usuários:** perfil (agente, gestor ou administrador) e áreas atendidas. Desativar um usuário corta o acesso na hora (tokens revogados, push removido, WebSocket derrubado).
- **Rotas:** ligam o código do pedido (`limpeza`) ou um prefixo (`manut_*`) a uma ou mais áreas. Um pedido sem rota vai para a **Triagem**, e a gestão é avisada.
- **Salas:** o código precisa ser igual ao `SALA_ID` do firmware. Uma sala desconhecida que enviar chamado é criada automaticamente, para o chamado não se perder.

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

| Situação                                          | O que fazer                                                                                                                                                                                                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend caiu                                      | Rode `pnpm --filter @botoeira/api start` de novo. Nada se perde: tudo é gravado no banco antes de notificar, e chamados abertos continuam na fila (T07).                                                                                                                  |
| Banco corrompido ou notebook trocado              | Suba o Docker, rode `./infra/restaurar.sh BACKUP --producao`, depois o backend                                                                                                                                                                                            |
| Esqueceram a senha do admin                       | Outro administrador redefine em Cadastros. Se não houver nenhum: `docker compose -f infra/docker-compose.yml exec postgres psql -U botoeira -c "DELETE FROM usuarios WHERE perfil='administrador'"` e reinicie o backend (recria a partir de `ADMIN_EMAIL`/`ADMIN_SENHA`) |
| Botoeira não muda de estado após "A caminho"      | Veja `/saude` (mqtt), a raiz de tópicos e o painel **Botoeiras**. O detalhe do chamado avisa quando a botoeira não foi avisada                                                                                                                                            |
| Chamado com o selo "Botoeira não acompanha mais"  | A botoeira reiniciou ou a sala fez outro pedido. O chamado continua valendo: vá até a sala ou confirme com ela, e conclua ou deixe a sala cancelar. "A caminho" e "Concluir" não aparecem na tela da botoeira                                                             |
| Aviso "sala aguardando, mas o chamado não chegou" | A botoeira está esperando atendimento, mas o chamado não chegou ao sistema (backend ou broker fora do ar na hora do pedido). Vá até a sala                                                                                                                                |

## 8. Problemas comuns

- **Celular não conecta:** confira o IP, o firewall (passo 3) e se o celular está no mesmo Wi-Fi. O app mostra "Sem conexão com o servidor (endereço)".
- **Push não chega:** só funciona no APK (não no Expo Go nem na web) e depende do FCM configurado ([apk.md](apk.md)). Em Ajustes, "Verificar notificações" mostra o motivo.
- **`pnpm test` falha com erro de conexão:** o PostgreSQL do Docker precisa estar rodando. O banco `botoeira_teste` é criado na primeira subida do container. Com o banco em outra porta, informe `TEST_DATABASE_URL=postgres://botoeira:botoeira@localhost:5433/botoeira_teste`.
- **`pnpm test` recusa o banco:** os testes apagam o banco antes de rodar e só aceitam um banco cujo nome termine em `_teste`. Confira a `TEST_DATABASE_URL`.
- **OneDrive:** o projeto está numa pasta do OneDrive, e as pastas `node_modules` têm milhares de arquivos. Se a sincronização pesar, exclua `node_modules` da sincronização ou mova o projeto para fora do OneDrive.
