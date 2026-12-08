# ADR-0010: Tutorial guiado por perfil, lembrado no servidor

- Status: aceito
- Data: 2026-12-06

## Contexto

A plataforma nova tem um app para quem atende e um console com até 13 telas para a gestão. Quem
entra pela primeira vez não sabe o que é "Em serviço", por que um chamado some da fila ou onde se
resolve um aviso. Um manual em PDF não é lido. O Wagner pediu uma apresentação como a do Ceia
Platform: no primeiro acesso, o sistema mostra cada parte da tela e explica, e depois um botão
permite rever.

## Decisão

- **Um tutorial por aplicação** (`app` e `console`), com capítulos e passos escritos em
  `src/tutorial/roteiro.ts` de cada uma. Cada capítulo e passo diz quais permissões pede (basta
  uma); a pessoa só vê o que o perfil dela abre. O painel de parede não tem tutorial.
- **Abre sozinho no primeiro acesso,** com "Pular" sempre visível. Depois, só quando a pessoa pede:
  "Rever tutorial" no menu do console e no Perfil do app, e o botão de ajuda no topo de cada tela,
  que roda só o capítulo dela.
- **O servidor lembra, por pessoa:** tabela `tutoriais_vistos` (migration 018), com a versão e se a
  pessoa pulou. `GET /auth/eu` devolve `tutoriais`, e `POST /eu/tutoriais/:id` marca. Quem viu no
  APK não vê de novo no navegador. Subir `VERSAO_TUTORIAL_*` mostra o tutorial outra vez a todos
  quando o roteiro mudar bastante.
- **Motor próprio nos dois,** sem biblioteca nova:
  - console: véu em SVG com máscara recortando o alvo (`data-tutorial`), cartão que troca de lado
    quando não cabe, teclado (← → Esc), foco preso no cartão e `role="dialog"`;
  - app: `Modal` com o véu em `react-native-svg` e o alvo medido com `measureInWindow`
    (`useAlvo`). Os passos de atender e da emergência mostram um exemplo desenhado com os
    componentes de verdade, porque a fila do primeiro dia pode estar vazia.
- **Um alvo que não aparece a tempo é pulado,** e o véu segura os toques durante o tutorial.
- **O app termina com "Teste o alarme agora"** (só no APK, para quem atende). Quem pula vê na fila
  a faixa "Teste o alarme deste celular" até testar; isso fica guardado no aparelho, porque é o
  aparelho que precisa tocar.

## Alternativas

- **Biblioteca de tour** (react-joyride, driver.js, react-native-spotlight-tour): resolveria o
  console ou o app, mas não os dois com o mesmo modelo de roteiro e permissões, traria visual fora
  da Base Nuvem e, no app, mais uma dependência nativa para acompanhar a cada SDK do Expo.
- **Guardar "já vi" no aparelho** (localStorage, SecureStore): mais simples, mas a pessoa veria
  tudo de novo em cada aparelho e navegador, e não haveria como mostrar de novo a todos depois de
  uma mudança grande.
- **Só uma página de ajuda:** ninguém abre antes de precisar.

## Consequências

- Mudar uma tela pode tirar um alvo do lugar. Os testes do roteiro conferem que todo alvo citado
  está marcado em alguma tela (`tutorial.test.tsx` no console, `roteiro.test.ts` no app), e T43
  cobre o registro no servidor.
- Os testes de ponta a ponta marcam o tutorial como visto antes de entrar (`pularTutoriais`), menos
  os do próprio tutorial (`agente-tutorial.spec.ts` e `console-tutorial.spec.ts`).
- O texto do tutorial é produto: mudanças de fluxo precisam revisar o roteiro junto.
