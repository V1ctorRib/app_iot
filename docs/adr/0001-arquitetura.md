# ADR-0001: Arquitetura e stack do app da Botoeira

- Status: aceito
- Data: 2026-12-03

## Contexto

A especificação ("App da Botoeira Inteligente", 30/11/2026) pede um backend que receba os chamados por MQTT e aplique isolamento por área, um app Android (web desejável), um painel administrativo e operação simples, mantida por uma pessoa. O PoC roda no notebook do desenvolvedor, que tem pouco espaço em disco (cerca de 10 GB livres).

## Decisões

1. **Stack recomendada pela especificação:** Node.js + TypeScript + Fastify no backend, PostgreSQL, React Native + Expo (SDK 58) no app. A mesma linguagem nas duas pontas.
2. **Backend como monólito modular** (`apps/api/src/modulos/{autenticacao,usuarios,areas,salas,chamados,notificacoes}`), com a integração MQTT isolada em `integracoes/mqtt`. É o único ponto que fala MQTT: o app nunca fala com o broker.
3. **Isolamento por área aplicado no servidor**, em toda consulta e ação. O usuário é recarregado do banco a cada requisição, então desativar alguém vale na hora. Chamado de outra área responde 404 e gera registro de auditoria.
4. **Idempotência no banco:** índice único parcial `(sala_id, origem_id)` para chamados abertos. Mensagens da botoeira são processadas em série. "A caminho" usa `SELECT … FOR UPDATE`, então só o primeiro agente assume.
5. **Um único app para Android e web:** o painel administrativo é uma aba do app (perfil administrador), não um terceiro projeto. A versão web é servida pelo próprio backend em `/app`, na mesma origem da API.
6. **Push pelo Expo Push Service**, que entrega via FCM no Android. O backend só faz HTTP, sem SDK do Firebase. Os aparelhos que recebem cada push são escolhidos no servidor.
7. **APK pelo EAS Build (nuvem):** evita instalar Android Studio e SDK (6 a 10 GB) no notebook.
8. **Broker no PoC:** o backend usa o mesmo broker público do Wokwi (`broker.hivemq.com`) para testar já com a botoeira simulada, sem mudar o firmware. O Mosquitto privado com TLS e ACL por sala está pronto em `infra/` e é obrigatório antes do piloto (mudanças F1/F2 do firmware).

## Consequências

- Os testes de isolamento (T02, T08, T10) e os demais testes de aceite rodam automaticamente contra um PostgreSQL real (`pnpm test`).
- O push só funciona no APK com o FCM configurado ([../apk.md](../apk.md)). No Expo Go e na web, o tempo real é só pelo WebSocket.
- Na web, os tokens ficam no `localStorage` (o `expo-secure-store` não existe no navegador). Para web em produção, avaliar cookies HttpOnly.
- O contrato MQTT foi mantido. A limitação de identidade da botoeira no tópico compartilhado `chamados` está documentada em [../operacao.md](../operacao.md).
