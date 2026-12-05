# Resposta à revisão das propostas

Resposta à [revisão do autor](revisao-das-propostas.md). Obrigado pela revisão. Ela conferiu cada
ponto no código e corrigiu detalhes que estavam desatualizados. As decisões que resultaram dela
estão em [decisoes-pendentes.md](decisoes-pendentes.md).

## O que mudou nas propostas por causa da revisão

| Ponto da revisão                                      | O que fizemos                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1: o autocadastro contradiz uma decisão já tomada    | **Fica como está, para a demonstração.** A 1.1 recusa subir fora do `local` com o autocadastro aberto sem `CADASTRO_DOMINIOS`, e o grupo volta ao tema antes do piloto. O meio-termo sugerido (aprovação só para Segurança e Gestão) foi registrado como opção na [1.2](fase-1-brechas-de-seguranca.md#12-autocadastro). |
| Versões exatas podem esperar                          | Saíram da Fase 0. O lockfile e o `npm ci` já travam as versões.                                                                                                                                                                                                                                                          |
| OpenAPI (3.6) e E2E (3.5) podem esperar               | Ficam na Fase 3, fora do plano atual.                                                                                                                                                                                                                                                                                    |
| Limite de login no banco é exagero para uma instância | Concordamos. A contagem fica na memória, corrigida (veja abaixo), e o banco fica para a Fase 4.                                                                                                                                                                                                                          |
| Faltou HTTPS para a API                               | Entrou como item [3.10](fase-3-piloto.md#310-https-da-api), com o `usesCleartextTraffic` desligado no build de produção.                                                                                                                                                                                                 |
| 36 testes, não 30                                     | Corrigido na Fase 0.                                                                                                                                                                                                                                                                                                     |
| O alarme de emergência já tem canal próprio           | Corrigido no 3.4, que continua valendo para o app fechado.                                                                                                                                                                                                                                                               |

## Onde mantivemos a nossa posição

### `TRUST_PROXY` recebe o endereço do proxy, e não só ligado ou desligado

A revisão pede o `trustProxy` desligado por padrão, e concordamos com o padrão. Mas a própria
revisão (ressalva 4) pede um proxy reverso na frente da API para o HTTPS. Com o proxy na frente e o
`trustProxy` desligado, todas as requisições chegam com o IP do proxy, e o Hub inteiro divide um
único limite: 20 senhas erradas de qualquer pessoa bloqueiam o login de todos por um minuto.

Por isso o `TRUST_PROXY` fica vazio por padrão (desligado) e, quando houver proxy, recebe o endereço
dele. O Fastify aceita uma lista de IPs ou faixas, e só acredita no `X-Forwarded-For` quando a
requisição vem de um desses endereços.

### O `@fastify/rate-limit` não resolve o caso do login

O plugin conta **todas** as requisições da rota, e não tem opção para contar só as falhas (conferido
no README da versão 11.3.0). O limite atual conta só as senhas erradas, o que é o comportamento
certo: uma turma fazendo login ao mesmo tempo atrás do mesmo IP não pode ser bloqueada por acertar a
senha. Por isso mantemos o contador atual, com as correções:

- comparar a rota, e não a URL (o `?x=1` deixa de escapar);
- limpar as chaves vencidas, para a memória não crescer sem limite;
- incrementar o contador por usuário num comando atômico.

### A recusa de configuração insegura (1.1) entra no primeiro lote

Na ordem sugerida, a 1.1 ficava depois das decisões. Com o autocadastro mantido, é a 1.1 que impede
a configuração da demonstração de ir ao piloto por esquecimento. Ela também não muda nada no
`local`, então não depende de nenhuma decisão. Por isso entra junto com as correções baratas.

## Observações

- **A 2.1 vai além do id repetido.** A revisão resume a 2.1 como o contador que recomeça e repete o
  id. Esse é um dos problemas. O outro é que, depois de reiniciar, a botoeira não sabe mais qual
  chamado estava acompanhando: a sala fica sem nenhuma informação, e a resposta "A caminho" não
  aparece na tela. Por isso a D2 (guardar o chamado na flash) resolve mais que o id.
- **A fila por sala (2.0) é pré-requisito da Fase 2.** Hoje as mensagens MQTT são tratadas em
  paralelo. Com a marcação da Fase 2, um `cancelamento` seguido de `ocioso` pode ser processado
  fora de ordem e marcar um chamado que já tinha sido cancelado. A fila por sala garante a ordem
  sem travar as outras salas.

## Ordem de execução

| Lote | O que entra                                                                                                    | Branch                                                      |
| ---- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 0    | Estes documentos atualizados                                                                                   | `chore/robustez`                                            |
| 1    | Fase 0 (trava do banco, porta do Postgres, CI, `CLAUDE.md`) e as correções da Fase 1: 1.4, 1.3, 1.6, 1.1 e 1.5 | `chore/robustez`                                            |
| 2    | Fase 2 no backend e no app                                                                                     | `chore/robustez`                                            |
| 3    | Fase 2 no firmware (flash, reenvio sem limite, pergunta antes de trocar de pedido)                             | `feat/firmware-robustez`, com PR próprio para a sua revisão |
