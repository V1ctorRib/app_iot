# Gerar o APK (Android) e ativar o push

O APK é compilado na nuvem pelo **EAS Build** (serviço do Expo), sem Android Studio no notebook. O projeto do EAS é o da conta Expo do Victor (`owner` e `projectId` no `apps/agente/app.json`): para gerar o APK, entre com essa conta ou peça a ele para te convidar no projeto.

## 1. Primeira vez

```bash
cd apps/agente
npx eas-cli@latest login            # a conta Expo com acesso ao projeto
npx eas-cli@latest whoami           # confira a conta antes de gerar
```

## 2. Endereço do backend

O `eas.json` (perfil `preview`) define `EXPO_PUBLIC_API_URL=http://192.168.1.2:3000`, o IP atual do notebook. Se o IP mudar, edite esse valor antes de gerar o APK. Também dá para trocar depois, no próprio app: tela de login, "Configurar servidor".

## 3. Gerar o APK

```bash
cd apps/agente
pnpm apk             # = npx eas-cli@latest build -p android --profile preview
```

Ao terminar (alguns minutos), o terminal e a página do build em expo.dev mostram um **link e um QR code**. Abra no celular, baixe o `.apk` e instale. O Android vai pedir para permitir a instalação de fontes desconhecidas.

Na primeira compilação, o EAS pergunta se deve gerar a chave de assinatura (keystore) do Android: responda **sim**. Ela fica guardada na sua conta Expo.

## 4. Notificações push (para o chamado chegar com o app fechado: RF02, RF07)

O push no Android usa o Firebase Cloud Messaging (FCM). Sem isso, o app funciona normalmente com ele aberto (WebSocket), mas não recebe push com ele fechado.

1. Em https://console.firebase.google.com, crie um projeto e adicione um **app Android** com o pacote `br.com.hubgoias.botoeira`.
2. Baixe o `google-services.json`, coloque em `apps/agente/google-services.json` e adicione em `apps/agente/app.json`, dentro de `"android"`:
   ```json
   "googleServicesFile": "./google-services.json"
   ```
3. No Firebase: **Configurações do projeto → Contas de serviço → Gerar nova chave privada** (arquivo JSON). **Não** coloque esse arquivo no repositório.
4. Envie a chave para o EAS:
   ```bash
   npx eas-cli@latest credentials
   # Android → production → Google Service Account → Manage your Google Service Account Key for Push Notifications (FCM V1) → Upload
   ```
5. Gere o APK de novo (`pnpm apk`). No app, em **Perfil → Avisos**, toque em "Testar chamado" e "Testar alarme": a notificação e o alarme têm de aparecer. Se as notificações estiverem bloqueadas, o próprio Perfil diz onde liberar.

O backend envia o push pelo Expo Push Service (`PUSH_HABILITADO=true` no `apps/api/.env`). Emergências vão pelo canal "Emergências", com prioridade máxima e vibração longa.

### Alerta de emergência com o app fechado

Com o app aberto, a emergência ocupa a tela inteira e toca o alarme até alguém da área tocar "Estou indo". Com o app fechado, chega um push de prioridade máxima. Ao tocar nele, o app abre e mostra o alerta em tela cheia. Para não perder emergências, peça a cada agente que:

- permita as notificações do app;
- desative a **economia de bateria** para o app (Configurações → Apps → Botoeira Hub Goiás → Bateria → Sem restrições);
- não silencie o canal "Emergências".

Teste em pelo menos dois modelos de aparelho (critério da fase F4).

## 5. Atualizar o app

Mudou o código? Gere outro APK com `pnpm apk` e instale por cima. Os dados ficam no servidor, e só é preciso entrar de novo se a sessão tiver expirado.

### APKs da versão anterior à plataforma nova

**Os APKs antigos precisam ser trocados.** O backend da plataforma nova mudou o que o app recebe
(permissões, turnos, a aprovação do cadastro) e não mantém uma camada de compatibilidade com o app
antigo. Instale o APK novo em todos os aparelhos antes de subir o backend novo no piloto.

O que mudou no app:

- O visual segue a Base Nuvem: fontes Figtree e JetBrains Mono carregadas no app, ícones em SVG
  (`react-native-svg`) e tema claro e escuro, que segue o do celular ou o escolhido no Perfil.
- As abas são Fila, Meus chamados e Perfil. Histórico, botoeiras, cadastros e relatórios saíram do
  app e estão no console web (`/console`), feito para o computador.
- "Em serviço" (no topo da fila e no Perfil) diz ao sistema quem deve receber o push. Fora de
  serviço, o celular só toca na emergência, e só se ninguém da área estiver em serviço.
- Quem cria a conta escolhe a área e espera a aprovação de um líder da área ou do administrador.
- O Perfil mostra os aparelhos onde a conta está aberta e encerra os outros.
