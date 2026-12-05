// Notificacoes do celular (Android/iOS). Na web o arquivo usado e push.web.ts.
//
// Dois caminhos:
//  1. Notificacao LOCAL: o app recebe o chamado pelo WebSocket e mostra a notificacao do sistema
//     (som + vibracao). Funciona sem Firebase, com o app aberto ou em segundo plano.
//  2. PUSH remoto (Expo Push Service -> FCM): chega mesmo com o app fechado. Precisa do Firebase
//     configurado no APK (docs/apk.md). Quando o push esta ativo, a notificacao local nao e repetida.
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { api } from "../api/cliente";
import type { ChamadoDto as Chamado } from "@botoeira/contrato";
import { endpoints } from "@botoeira/contrato";

// Canais Android. Um canal nao muda depois de criado, por isso as versoes "_v2".
// O backend usa os mesmos ids no channelId do push.
export const CANAL_CHAMADOS = "chamados_v2";
export const CANAL_EMERGENCIA = "emergencia_v2";
const VIBRACAO_CHAMADO = [0, 400, 250, 400];
const VIBRACAO_EMERGENCIA = [0, 1000, 500, 1000, 500, 1000, 500, 1000, 500, 1000];

/** Toque na notificacao abre o chamado (inclusive com o app fechado). */
export function useAbrirChamadoPeloPush() {
  const router = useRouter();
  const ultima = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const id = ultima?.notification.request.content.data?.chamadoId;
    if (typeof id === "string") router.push(`/chamado/${id}`);
  }, [ultima, router]);
}

let token: string | null = null;
export const tokenPushAtual = () => token;

// Mostra a notificacao (banner, som) mesmo com o app aberto
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let canaisProntos: Promise<void> | null = null;
function criarCanais(): Promise<void> {
  if (Platform.OS !== "android") return Promise.resolve();
  canaisProntos ??= (async () => {
    await Notifications.setNotificationChannelAsync(CANAL_CHAMADOS, {
      name: "Chamados",
      description: "Chamado novo da sua área",
      importance: Notifications.AndroidImportance.MAX,
      sound: "default",
      enableVibrate: true,
      vibrationPattern: VIBRACAO_CHAMADO,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      lightColor: "#0E7490",
    });
    await Notifications.setNotificationChannelAsync(CANAL_EMERGENCIA, {
      name: "Emergências",
      description: "Alarme de emergência (toca mesmo no silencioso)",
      importance: Notifications.AndroidImportance.MAX,
      sound: "alarme.wav", // arquivo empacotado pelo plugin (app.json)
      audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM },
      enableVibrate: true,
      vibrationPattern: VIBRACAO_EMERGENCIA,
      bypassDnd: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      lightColor: "#DC2626",
    });
    // canais antigos (versoes anteriores do app)
    await Notifications.deleteNotificationChannelAsync("chamados").catch(() => undefined);
    await Notifications.deleteNotificationChannelAsync("emergencia").catch(() => undefined);
  })().catch(() => {
    canaisProntos = null;
  });
  return canaisProntos;
}

/** Cria os canais e pede a permissao de notificacao. Devolve se pode notificar. */
export async function configurarNotificacoes(): Promise<boolean> {
  try {
    await criarCanais(); // no Android 13+ o canal precisa existir antes do pedido de permissao
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    return status === "granted";
  } catch {
    return false;
  }
}

/**
 * Mostra a notificacao do sistema para um chamado recebido pelo WebSocket.
 * Nao repete se o push remoto ja estiver ativo (ele mesmo notifica).
 */
export async function notificarChamadoLocal(c: Chamado): Promise<void> {
  if (token) return;
  try {
    await criarCanais();
    const emergencia = c.prioridade === "alta";
    await Notifications.scheduleNotificationAsync({
      content: {
        title: emergencia ? `🚨 EMERGÊNCIA - ${c.sala.nome}` : `Novo chamado - ${c.sala.nome}`,
        body: c.descricao,
        data: { chamadoId: c.id },
        sound: emergencia ? "alarme.wav" : "default",
        vibrate: emergencia ? VIBRACAO_EMERGENCIA : VIBRACAO_CHAMADO,
        priority: Notifications.AndroidNotificationPriority.MAX,
      },
      trigger:
        Platform.OS === "android"
          ? { channelId: emergencia ? CANAL_EMERGENCIA : CANAL_CHAMADOS }
          : null,
    });
  } catch {
    // sem permissao: o chamado ainda aparece na fila
  }
}

/**
 * Push remoto (app fechado): obtem o token do aparelho e registra no backend.
 * Devolve um texto explicando o motivo quando nao foi possivel.
 */
export async function registrarPush(): Promise<{
  ok: boolean;
  permissao: boolean;
  motivo?: string;
}> {
  if (!Device.isDevice)
    return { ok: false, permissao: false, motivo: "Push exige um aparelho físico" };
  const permissao = await configurarNotificacoes();
  if (!permissao)
    return {
      ok: false,
      permissao,
      motivo:
        "Permissão de notificação negada. Ative em Configurações → Apps → Botoeira → Notificações.",
    };
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return { ok: false, permissao, motivo: "App sem projectId do EAS" };
    token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api.chamar(endpoints.registrarDispositivo, {
      corpo: { token, plataforma: Platform.OS === "ios" ? "ios" : "android" },
    });
    return { ok: true, permissao };
  } catch {
    token = null;
    return {
      ok: false,
      permissao,
      motivo:
        "Avisos com o app aberto ou em segundo plano: ativos. Com o app fechado: falta configurar o Firebase (docs/apk.md).",
    };
  }
}
