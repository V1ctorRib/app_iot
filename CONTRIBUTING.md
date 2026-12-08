# Como contribuir

## Fluxo

Dois branches de vida longa ([ADR-0009](docs/adr/0009-fluxo-dev-main.md)): a `dev` recebe o trabalho
do dia a dia, e a `main` é o que roda no piloto.

1. Crie um branch a partir da `dev`, com o nome `tipo/descricao-curta` (ex.: `feat/avisos`,
   `fix/fila-depois-da-transferencia`).
2. Faça commits pequenos e coesos (veja abaixo).
3. Antes de abrir o PR, rode o gate: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
4. Abra o PR para a `dev` (`gh pr create --base dev`). O template já vem com as seções.
5. O CI precisa ficar verde para o merge.

**Publicar:** um PR da `dev` para a `main`. A `main` só aceita PR da `dev` ou de `hotfix/*`.

**Correção urgente:** um branch `hotfix/descricao` a partir da `main`, PR para a `main` e, depois do
merge, a `main` mergeada de volta na `dev`.

## Commits

Padrão: `tipo(escopo): descrição`, em português, com o título de até ~72 caracteres.

| Tipo       | Quando usar                                                   |
| ---------- | ------------------------------------------------------------- |
| `feat`     | funcionalidade nova                                           |
| `fix`      | correção de bug                                               |
| `refactor` | mudança de código sem mudar o comportamento                   |
| `test`     | só testes                                                     |
| `docs`     | só documentação (incluindo ADRs)                              |
| `ci`       | GitHub Actions                                                |
| `chore`    | ferramentas, configuração e dependências, sem mudar o produto |

Escopo é o app ou pacote tocado (`api`, `agente`, `console`, `contrato`, `cliente-api`,
`design-system`, `firmware`) ou a área (`infra`, `e2e`, `adr`, `ci`, `claude`). Sem escopo quando a
mudança é do repositório inteiro.

```
feat(api): avisos persistidos
fix(agente): fila sem o chamado depois da transferência
docs(adr): permissões por capacidade
```

O corpo é opcional e curto: só o que o título não diz. A explicação longa vai no PR.

Para o git abrir o editor com o guia do padrão, ative o template uma vez por clone:

```bash
git config commit.template .gitmessage
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

## Regras

- Toda correção vem com o teste que prova que ela funciona.
- Versões exatas, com o `pnpm-lock.yaml` no mesmo commit da dependência.
- Mudança estrutural vem com uma ADR em [`docs/adr/`](docs/adr/README.md).
- O contrato MQTT não muda sem o acordo do autor do firmware.
- As regras completas estão no [CLAUDE.md](CLAUDE.md).
