// Versao web: o navegador nao recebe push deste app (o tempo real vem pelo WebSocket).
// expo-notifications nao funciona na web, entao nada daqui toca nele.
import type { ChamadoDto as Chamado } from "@botoeira/contrato";

export const tokenPushAtual = (): string | null => null;

export async function configurarNotificacoes(): Promise<boolean> {
  return false;
}

export async function notificarChamadoLocal(_c: Chamado): Promise<void> {}

export async function registrarPush(): Promise<{
  ok: boolean;
  permissao: boolean;
  motivo?: string;
}> {
  return { ok: false, permissao: false, motivo: "Push não disponível na versão web" };
}

export function useAbrirChamadoPeloPush(): void {}
