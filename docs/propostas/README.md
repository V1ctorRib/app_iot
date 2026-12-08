# Propostas de melhoria da base da Botoeira Inteligente

Estes documentos descrevem as mudanças propostas para levar o protótipo atual até o piloto no Hub.
O autor revisou as propostas em [revisao-das-propostas.md](revisao-das-propostas.md), e a nossa
resposta está em [resposta-a-revisao.md](resposta-a-revisao.md). As decisões fechadas estão em
[decisoes-pendentes.md](decisoes-pendentes.md). As Fases 0, 1 e 2 estão em implementação na branch
`chore/robustez`, e o firmware da Fase 2 na branch `feat/firmware-robustez`.

## Conclusão da análise

A base é boa e deve ser mantida. A arquitetura segue a especificação, o isolamento por área é feito
no servidor, a idempotência é garantida pelo banco e os testes de isolamento já são automáticos.
Os problemas encontrados são pontuais. Nenhum exige reescrever o projeto. Faltam três coisas:

1. **A rede de proteção em volta do código:** CI, testes rodando a cada mudança e proteção contra
   apagar o banco errado.
2. **Algumas brechas de segurança e de operação,** quase todas de configuração.
3. **Regras para casos do ciclo de vida do chamado que a especificação não previu:** a botoeira que
   reinicia, o backend fora do ar e o pedido novo com outro chamado ativo.

## Princípios que guiam as propostas

- **Na dúvida, o sistema não encerra um chamado sozinho.** Ele avisa e deixa uma pessoa decidir.
  Ir até uma sala à toa custa uma caminhada; deixar de ir quando alguém precisa custa o objetivo
  do sistema.
- **Cada correção entra com o teste que prova que ela funciona.** Por isso a Fase 0 vem antes.
- **O contrato MQTT só muda com o acordo do autor do firmware,** como pede a especificação.
- **Primeiro o que é necessário para o piloto.** Escala, nuvem e vários clientes ficam para
  depois.

## As fases

| Fase | Documento                                                         | Objetivo                                                                      | Esforço estimado                             | Depende de                                            |
| ---- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------- |
| 0    | [Rede de proteção](fase-0-rede-de-protecao.md)                    | Poder mexer no código com segurança                                           | 1 a 2 dias                                   | Ninguém                                               |
| 1    | [Brechas de segurança e operação](fase-1-brechas-de-seguranca.md) | Fechar falhas sem mudar o comportamento                                       | 2 a 3 dias                                   | D1 decidida: autocadastro mantido para a demonstração |
| 2    | [Ciclo de vida do chamado](fase-2-ciclo-de-vida-do-chamado.md)    | Nenhum chamado perdido nem encerrado por engano                               | 3 a 5 dias (backend) + 1 a 2 dias (firmware) | D2 a D6 decididas                                     |
| 3    | [Pronto para o piloto](fase-3-piloto.md)                          | Contrato, broker privado, alerta de emergência, testes de ponta a ponta       | 1 a 2 semanas                                | Decisões D7 a D12 e o hardware                        |
| 4    | [Escala](fase-4-escala.md)                                        | Só quando o piloto der certo                                                  | —                                            | Hospedagem definida                                   |
| —    | [Visão de produto](produto-e-ux.md)                               | Perfis redesenhados, console do administrador, análise de gargalos e app novo | 10 a 14 semanas, em 6 etapas                 | Fases 0 a 2                                           |

As decisões estão reunidas em [decisoes-pendentes.md](decisoes-pendentes.md), cada uma com as
opções, a nossa recomendação e o que foi decidido.

## O que não muda

- A stack (Node.js, Fastify, PostgreSQL, Expo) e a arquitetura do backend em módulos.
- O formato do JSON de chamado e de cancelamento. Só a Fase 3 propõe mudar o tópico, e só com o
  acordo do autor do firmware.
- O comportamento que já passa nos testes de aceite T01 a T14, com uma exceção: o teste de
  reconciliação muda, porque a Fase 2 deixa de cancelar chamados quando a botoeira volta ociosa.

## Como vamos seguir

1. ~~O grupo lê estes documentos e responde as decisões pendentes.~~ Feito.
2. A ordem segue a sugerida pelo autor: correções baratas e CI, depois a Fase 2. A recusa de
   configuração insegura (1.1) entra no primeiro lote, junto com as correções baratas.
3. Cada lote entra com os testes novos e o CI verde.
4. Mudanças no firmware vão num PR separado, revisado pelo autor da botoeira.
5. A Fase 3 ganha o seu próprio plano quando a botoeira física chegar.
