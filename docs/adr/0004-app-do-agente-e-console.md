# ADR-0004: App do agente (Expo) separado do console web (Vite)

- Status: aceito
- Data: 2026-12-05
- Proposta: [propostas/produto-e-ux.md](../propostas/produto-e-ux.md), seção 6

## Contexto

Hoje existe um app Expo só, que roda no Android e na web. O gestor e o administrador usam no
computador uma tela feita para o celular, e as telas de administração deixam o app do agente pesado.
O protótipo aprovado tem duas experiências diferentes: a fila no celular, para quem anda pelo prédio,
e um console com menu lateral, tabelas e gráficos, para quem fica na mesa.

## Decisão

|            | App do agente (`apps/agente`)                           | Console (`apps/console`)                                   |
| ---------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| Quem usa   | agente, líder e gestor em campo                         | líder, gestor, administrador e o painel de TV              |
| Onde       | APK Android; web em `/app` como plano B (iPhone, mesa)  | navegador do computador, em `/console`                     |
| Tecnologia | Expo SDK 58, expo-router                                | Vite, React 19, React Router, TanStack Query, Tailwind v4  |
| O que faz  | fila, detalhe, emergência, meus chamados, perfil, turno | operação, análise, administração, auditoria, saúde, painel |

- O backend serve os dois builds: `/app` (agente) e `/console` (console). `/` redireciona para o
  console.
- O agente que abre o console vê "Use o app do celular", com o link do APK. O servidor responde 403
  de qualquer forma: quem decide é a permissão (ADR-0005), não a tela.
- O líder e o gestor também instalam o APK, para receber emergências com o celular bloqueado.
- As chaves de armazenamento são separadas (`botoeira.*` no app, `botoeira.console.*` no console),
  para as duas sessões não se misturarem na mesma origem.
- O app nunca fala MQTT, e o console também não.

## Alternativas

- **Continuar com um app só:** cada tela de computador vira um compromisso com o celular, e o
  bundle do agente carrega a administração inteira.
- **Console em Expo web:** reaproveita componentes, mas o React Native Web não dá tabelas, teclado e
  layout de mesa sem brigar com a plataforma.
- **Console em Next:** não precisamos de renderização no servidor; o backend já serve arquivos
  estáticos.

## Consequências

- Os dois consomem `packages/contrato` e `packages/cliente-api`, então a regra de negócio não se
  duplica.
- As telas de `botoeiras`, `admin` e `RelatorioTempos` saem do app do agente.
- Dois builds para publicar; o Dockerfile final junta os dois na imagem da API.
