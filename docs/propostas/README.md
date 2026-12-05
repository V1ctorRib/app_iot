# Propostas de melhoria da base da Botoeira Inteligente

Estes documentos descrevem as mudanças propostas para levar o protótipo atual até o piloto no Hub.
**Nada aqui foi implementado ainda.** A ideia é revisar em grupo, decidir os pontos em aberto e só
depois planejar e executar, fase por fase.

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

| Fase | Documento | Objetivo | Esforço estimado | Depende de |
|---|---|---|---|---|
| 0 | [Rede de proteção](fase-0-rede-de-protecao.md) | Poder mexer no código com segurança | 1 a 2 dias | Ninguém |
| 1 | [Brechas de segurança e operação](fase-1-brechas-de-seguranca.md) | Fechar falhas sem mudar o comportamento | 2 a 3 dias | Decisão D1 |
| 2 | [Ciclo de vida do chamado](fase-2-ciclo-de-vida-do-chamado.md) | Nenhum chamado perdido nem encerrado por engano | 3 a 5 dias (backend) + 1 a 2 dias (firmware) | Decisões D2 a D6 |
| 3 | [Pronto para o piloto](fase-3-piloto.md) | Contrato, broker privado, alerta de emergência, testes de ponta a ponta | 1 a 2 semanas | Decisões D7 a D12 e o hardware |
| 4 | [Escala](fase-4-escala.md) | Só quando o piloto der certo | — | Hospedagem definida |

As decisões em aberto estão reunidas em [decisoes-pendentes.md](decisoes-pendentes.md), cada uma
com as opções e a nossa recomendação.

## O que não muda

- A stack (Node.js, Fastify, PostgreSQL, Expo) e a arquitetura do backend em módulos.
- O formato do JSON de chamado e de cancelamento. Só a Fase 3 propõe mudar o tópico, e só com o
  acordo do autor do firmware.
- O comportamento que já passa nos testes de aceite T01 a T14, com uma exceção: o teste de
  reconciliação muda, porque a Fase 2 deixa de cancelar chamados quando a botoeira volta ociosa.

## Como vamos seguir

1. O grupo lê estes documentos e responde as decisões pendentes.
2. Com as decisões fechadas, montamos o plano de implementação detalhado de cada fase.
3. Cada fase vira uma branch e um PR, com os testes novos e o CI verde.
4. Mudanças no firmware vão num PR separado, revisado pelo autor da botoeira.
