// Testar os avisos deste celular: uma notificação de chamado comum ou o alarme de emergência, sem
// passar pelo servidor. Usado no Perfil, no fim do tutorial e na faixa da fila. O alarme testado
// fica guardado no aparelho (preferências), e a faixa "Teste o alarme" some.
import type { ChamadoDto } from "@botoeira/contrato";
import { salvarPreferencias } from "../sessao/preferencias";
import { configurarNotificacoes, notificarChamadoLocal, registrarPush } from "./push";

const BLOQUEADAS =
  "Notificações bloqueadas. Ative em Configurações → Apps → Botoeira Hub Goiás → Notificações.";

function chamadoDeTeste(emergencia: boolean): ChamadoDto {
  return {
    id: "teste",
    origemId: "teste",
    sala: { id: "teste", codigo: "teste", nome: "Teste", andar: null, bloco: null },
    pedido: emergencia ? "emergencia" : "limpeza",
    descricao: emergencia ? "Teste do alarme de emergência" : "Teste de notificação",
    prioridade: emergencia ? "alta" : "normal",
    status: "aguardando",
    tentativas: 1,
    horaBotoeira: null,
    semRota: false,
    areas: [],
    recebidoEm: new Date().toISOString(),
    assumidoPor: null,
    assumidoEm: null,
    concluidoEm: null,
    canceladoEm: null,
    botoeiraDesvinculadaEm: null,
    metaRespostaSeg: null,
    metaAtendimentoSeg: null,
    escalonamentoEtapa: null,
    observacao: null,
    etiquetas: [],
  };
}

/** Dispara o teste e devolve o que dizer à pessoa. */
export async function testarAviso(emergencia: boolean): Promise<{ ok: boolean; mensagem: string }> {
  if (!(await configurarNotificacoes())) return { ok: false, mensagem: BLOQUEADAS };
  await notificarChamadoLocal(chamadoDeTeste(emergencia));
  if (emergencia) await salvarPreferencias({ alarmeTestado: true });
  const push = await registrarPush();
  return {
    ok: true,
    mensagem: push.ok
      ? "Notificação enviada. Com o app fechado, os avisos também chegam."
      : `Notificação enviada. ${push.motivo ?? ""}`.trim(),
  };
}
