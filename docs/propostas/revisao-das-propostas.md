# Revisão das propostas de robustez

Revisão dos documentos em [docs/propostas/](README.md) (branch `chore/robustez`). Cada ponto foi conferido no código atual.

**Conclusão:** a análise está correta na grande maioria dos pontos, cita as linhas certas e não propõe reescrever o projeto. Os problemas apontados são reais. As ressalvas abaixo são de prioridade e de uma decisão em aberto, não de mérito.

## Problemas confirmados no código

| Item                                                                                                 | Problema                                                                                                                                                                                                | Gravidade          |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| [1.4](fase-1-brechas-de-seguranca.md#14-o-processo-não-pode-cair-por-causa-de-um-aviso)              | O push de botoeira offline é disparado sem `.catch`. Se o banco falhar nessa hora, o backend inteiro cai (WebSocket, MQTT e chamados em andamento).                                                     | **Alta**           |
| [2.2](fase-2-ciclo-de-vida-do-chamado.md#22-o-backend-fica-fora-do-ar-e-o-chamado-se-perde)          | Com o backend fora do ar quando a sala faz o pedido, o chamado se perde: a botoeira reenvia só 3 vezes (cerca de 1 minuto). Fere a regra "nenhum chamado pode se perder" da especificação.              | **Alta**           |
| [3.1](fase-3-piloto.md#31-tópico-de-chamados-por-sala)                                               | Uma botoeira clonada consegue se passar por outra sala (a sala vai dentro do JSON, num tópico compartilhado). A limitação já estava documentada; a proposta traz a solução.                             | **Alta no piloto** |
| [2.1](fase-2-ciclo-de-vida-do-chamado.md#21-a-botoeira-reinicia-e-o-chamado-fica-aberto-para-sempre) | Quando a botoeira reinicia, o contador do id recomeça. Um id novo pode repetir o de um chamado antigo ainda aberto, e o backend junta os dois como se fossem um reenvio. Este caso não estava previsto. | Média              |
| [2.3](fase-2-ciclo-de-vida-do-chamado.md#23-a-sala-faz-um-pedido-novo-e-o-anterior-fica-órfão)       | Um pedido novo com outro aberto deixa o anterior "órfão": a botoeira deixa de acompanhá-lo e o app não mostra isso.                                                                                     | Média              |
| [2.4](fase-2-ciclo-de-vida-do-chamado.md#24-transferir-uma-emergência-tira-também-a-gestão)          | Transferir uma emergência apaga todas as áreas, inclusive a Gestão.                                                                                                                                     | Média              |
| [0.1](fase-0-rede-de-protecao.md#01-trava-no-banco-de-teste)                                         | Os testes apagam o banco (`DROP SCHEMA public CASCADE`) sem conferir qual é. Com a variável errada, apagam o banco de desenvolvimento.                                                                  | Média              |
| [1.3](fase-1-brechas-de-seguranca.md#13-limite-de-tentativas-de-login)                               | O limite de tentativas de login é contornado com `/auth/login?x=1`, e o IP pode ser forjado por causa do `trustProxy: true`. O bloqueio por usuário continua funcionando.                               | Média              |
| [1.6](fase-1-brechas-de-seguranca.md#16-ajustes-pequenos)                                            | Id inválido nas rotas de admin vira erro 500; o logout apaga o token de push informado sem conferir o dono; há código morto em `useTempoReal.ts`.                                                       | Baixa              |

## Recomendações com que concordamos

- **Fase 0 antes de tudo:** CI no GitHub e trava do banco de teste. Sem isso, cada correção é feita às cegas.
- **O princípio "na dúvida, o sistema não encerra um chamado sozinho".** É melhor que a reconciliação atual, que **cancela** o chamado quando a botoeira volta ociosa. A marcação "botoeira desvinculada" mantém o chamado e avisa quem atende.
- **D2 e D3:** guardar o chamado ativo e o contador na memória flash da botoeira, e continuar reenviando depois da 3ª tentativa. Corrigem os problemas 2.1 e 2.2 na origem.
- **1.1 (`APP_ENV`):** recusar subir fora do PoC com o segredo de exemplo, o CORS aberto ou o broker público. Evita ir ao ar inseguro por esquecimento.
- **D4 = A, D6 = A e D9 = "em todos os aparelhos"**, como recomendado.

## Ressalvas

1. **D1 (autocadastro) contradiz uma decisão já tomada no projeto.** Hoje a pessoa cria a conta e a área escolhida vale na hora. A proposta recomenda aprovação do administrador, porque do jeito atual qualquer pessoa com acesso ao servidor pode escolher Segurança e receber emergências. Tecnicamente a proposta está certa, e o risco já tinha sido apontado quando o autocadastro foi feito. Um meio-termo possível: manter o autocadastro e exigir aprovação **só para Segurança e Gestão**, que recebem emergências.

2. **Alguns itens podem esperar o piloto.** São boas práticas, mas não bloqueiam nada:
   - fixar as versões exatas no backend (0.5): o `package-lock.json` versionado e o `npm ci` já travam as versões instaladas;
   - gerar os tipos do app a partir do OpenAPI (3.6);
   - o teste de ponta a ponta com Playwright (3.5).

3. **Limite de login no banco (1.3).** Funciona, mas para uma única instância o plugin `@fastify/rate-limit` resolve com menos código. O essencial agora é comparar a rota (e não a URL) e desligar o `trustProxy` por padrão. Guardar no banco faz sentido quando houver mais de uma instância (Fase 4).

4. **Faltou um ponto para produção:** a API também precisa de **HTTPS**, com proxy reverso e certificado, e o APK de produção deve deixar de aceitar HTTP comum (`usesCleartextTraffic`, hoje ligado para o PoC). A Fase 3 trata TLS só para o broker.

5. **Detalhes desatualizados nos documentos:**
   - o backend tem hoje **36** testes, não 30 (6 novos cobrem o autocadastro);
   - o alarme de emergência já usa um canal próprio, com som de alarme e vibração longa. Mesmo assim, o ponto do 3.4 continua valendo: com o app fechado, o som toca uma vez só, e a tela cheia exige um módulo nativo (_full-screen intent_).

## Ordem sugerida

1. **Correções baratas, que não dependem de decisão** (uma branch, com testes):
   - `.catch` no push de botoeira offline (1.4) e `unhandledRejection` só com log no `main.ts`;
   - trava do banco de teste (0.1);
   - limite de login comparando a rota e `trustProxy` configurável (parte de 1.3);
   - ajustes da 1.6;
   - CI no GitHub (0.4).
2. **Decisões:** D1 pelo grupo, considerando o conflito acima; D2 a D6 junto com o autor do firmware.
3. **Fase 2**, a mais importante para o piloto.
4. **Fase 3** em paralelo com a montagem da botoeira física, incluindo o HTTPS da API (ressalva 4).
