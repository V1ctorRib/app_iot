# ADR-0009: Fluxo dev → main

- Status: aceito
- Data: 2026-12-05

## Contexto

Até aqui os PRs iam direto para a `main`, que é o que roda no piloto. A plataforma nova é uma
mudança grande, que precisa ser validada antes de chegar ao Hub.

## Decisão

- `main`: o que está em produção (piloto). Só recebe PR vindo da `dev` ou de `hotfix/*`.
- `dev`: integração. Todo PR de trabalho aponta para ela.
- Branches de trabalho: `feat/*`, `fix/*`, `chore/*`, `docs/*`, a partir da `dev`.
- O CI tem um job "origem do PR" que recusa PR para a `main` de outra origem.
- `backup/main-antes-robustez` guarda a `main` anterior aos merges das Fases 1 e 2 de robustez.
- Merge só com o CI verde.

## Consequências

- A `dev` é validada (CI, E2E e teste à mão no piloto) antes de virar `main`.
- Um hotfix sai da `main` e volta para a `dev` depois do merge.
