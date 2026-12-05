<!-- Título do PR: tipo(escopo): descrição, no mesmo padrão dos commits (ver CONTRIBUTING.md). -->

## O que muda

<!-- 3 a 6 bullets, pelo efeito, não pela lista de arquivos. -->

-

## Por quê

<!-- O problema que o PR resolve. Cite as ADRs (docs/adr/) quando houver. -->

## Como verificar

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

<!-- Comandos extras (subir um serviço, simular um chamado) e o resultado esperado. -->

## Fora deste PR

<!-- Opcional: o que fica para depois, se ajudar quem revisa. Apague a seção se não usar. -->

## Checklist

- [ ] Gate verde: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`
- [ ] Toda correção vem com o teste que a prova
- [ ] Isolamento por área conferido no servidor (REST, WebSocket e push), se a mudança toca dados
- [ ] Contrato MQTT intacto, ou acordado com o autor do firmware
- [ ] Versões exatas, com o `pnpm-lock.yaml` no mesmo commit da dependência
- [ ] Se a decisão é estrutural, há uma ADR em `docs/adr/`
- [ ] Nenhum segredo em código, em `.env.example` ou em log
