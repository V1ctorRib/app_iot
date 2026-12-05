# Gerar o APK (Android) e ativar o push

O APK é compilado na nuvem pelo **EAS Build** (serviço do Expo), sem Android Studio no notebook. Você precisa de uma conta gratuita em https://expo.dev.

## 1. Primeira vez

```bash
cd apps/agente
npx eas-cli@latest login            # entre com a sua conta Expo
npx eas-cli@latest init             # cria o projeto no EAS e grava o projectId no app.json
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
5. Gere o APK de novo (`pnpm apk`). No app, em **Ajustes → Verificar notificações**, deve aparecer "Notificações ativas neste aparelho".

O backend envia o push pelo Expo Push Service (`PUSH_HABILITADO=true` no `apps/api/.env`). Emergências vão pelo canal "Emergências", com prioridade máxima e vibração longa.

### Alerta de emergência com o app fechado

Com o app aberto, a emergência ocupa a tela inteira e toca o alarme até alguém tocar "Estou a caminho". Com o app fechado, chega um push de prioridade máxima. Ao tocar nele, o app abre e mostra o alerta em tela cheia. Para não perder emergências, peça a cada agente que:

- permita as notificações do app;
- desative a **economia de bateria** para o app (Configurações → Apps → Botoeira Hub Goiás → Bateria → Sem restrições);
- não silencie o canal "Emergências".

Teste em pelo menos dois modelos de aparelho (critério da fase F4).

## 5. Atualizar o app

Mudou o código? Gere outro APK com `pnpm apk` e instale por cima. Os dados ficam no servidor, e só é preciso entrar de novo se a sessão tiver expirado.
