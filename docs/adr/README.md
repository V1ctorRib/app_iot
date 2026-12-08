# Decisões de arquitetura (ADRs)

Cada ADR registra uma decisão, o contexto e o que ela custa. Uma ADR aceita não é editada: se a
decisão mudar, escreva outra que a substitua e marque a antiga como `substituída por ADR-000N`.

| ADR                                              | Decisão                                             | Status |
| ------------------------------------------------ | --------------------------------------------------- | ------ |
| [0001](0001-arquitetura.md)                      | Arquitetura                                         | aceito |
| [0002](0002-ciclo-de-vida-do-chamado.md)         | Ciclo de vida do chamado                            | aceito |
| [0003](0003-monorepo-pnpm-turborepo.md)          | Monorepo com pnpm e Turborepo                       | aceito |
| [0004](0004-app-do-agente-e-console.md)          | App do agente (Expo) separado do console web (Vite) | aceito |
| [0005](0005-permissoes-por-capacidade.md)        | Permissões por capacidade e escopo por área         | aceito |
| [0006](0006-design-system-base-nuvem.md)         | Design system Base Nuvem na raiz                    | aceito |
| [0007](0007-avisos-escalonamento-e-agendador.md) | Avisos persistidos, escalonamento e agendador       | aceito |
| [0008](0008-achados-por-regras.md)               | Achados por regras, sem IA                          | aceito |
| [0009](0009-fluxo-dev-main.md)                   | Fluxo `dev` → `main`                                | aceito |
| [0010](0010-tutorial-guiado.md)                  | Tutorial guiado por perfil, lembrado no servidor    | aceito |

As decisões do firmware ficam em [firmware/docs/adr/](../../firmware/docs/adr/).

Formato: `# ADR-000N: título`, depois Status, Data, Contexto, Decisão, Alternativas e Consequências.
