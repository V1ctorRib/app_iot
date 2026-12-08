// Quem recebe o push de um chamado (puro, testado em unit/destinatarios.test.ts). O WebSocket nao
// muda: a fila continua chegando para toda a area. So o push (o celular tocando) segue o turno.
//
//  - Emergencia: quem esta em servico na area; ninguem em servico (ou `todosDaAreaSempre`), a area
//    toda. Ignora o expediente.
//  - Normal fora do expediente: `foraDoExpediente` (normal, lideres, gestao ou ninguem).
//  - Normal: com `respeitarTurnos`, quem esta em servico; ninguem em servico, `semNinguemEmServico`
//    (todos, lideres ou gestao). O padrao "todos" e o comportamento de antes dos turnos.
import type { Configuracoes, Perfil, Prioridade } from "@botoeira/contrato";
import { perfisCom } from "../permissoes/catalogo.js";

export interface Candidato {
  id: string;
  perfil: Perfil;
  areaIds: string[];
  emServico: boolean;
}

export interface RegrasDaArea {
  dentroDoExpediente: boolean;
  expediente: Configuracoes["expediente"];
  notificacao: Configuracoes["notificacao"];
}

export interface EntradaDestinatarios {
  prioridade: Prioridade;
  areaIds: string[];
  regras: (areaId: string) => RegrasDaArea;
  emergencia: Configuracoes["emergencia"];
  candidatos: Candidato[];
}

export interface Destinatarios {
  usuarioIds: string[];
  /** Areas sem ninguem em servico (o push foi pela regra de reserva). */
  ninguemEmServico: string[];
  /** Areas em que o chamado chegou fora do expediente. */
  foraDoExpediente: string[];
}

export function escolherDestinatarios(e: EntradaDestinatarios): Destinatarios {
  const atende = new Set(perfisCom("chamados.ver"));
  const gestaoPerfis = new Set(perfisCom("avisos.receber", "chamados.ver_todas_areas"));
  const lideresPerfis = new Set(perfisCom("avisos.receber").filter((p) => !gestaoPerfis.has(p)));
  const gestao = e.candidatos.filter((c) => gestaoPerfis.has(c.perfil));
  const daArea = (a: string) =>
    e.candidatos.filter((c) => atende.has(c.perfil) && c.areaIds.includes(a));
  const lideresOuGestao = (a: string) => {
    const l = daArea(a).filter((c) => lideresPerfis.has(c.perfil));
    return l.length ? l : gestao;
  };

  const escolhidos = new Set<string>();
  const ninguemEmServico: string[] = [];
  const foraDoExpediente: string[] = [];
  const add = (cs: Candidato[]) => cs.forEach((c) => escolhidos.add(c.id));

  for (const a of e.areaIds) {
    const todos = daArea(a);
    const emServico = todos.filter((c) => c.emServico);
    if (e.prioridade === "alta") {
      if (emServico.length === 0) ninguemEmServico.push(a);
      add(e.emergencia.todosDaAreaSempre || emServico.length === 0 ? todos : emServico);
      continue;
    }
    const r = e.regras(a);
    if (!r.dentroDoExpediente) {
      foraDoExpediente.push(a);
      const fora = r.expediente.foraDoExpediente;
      if (fora === "ninguem") continue;
      if (fora === "lideres") {
        add(lideresOuGestao(a));
        continue;
      }
      if (fora === "gestao") {
        add(gestao);
        continue;
      }
    }
    if (!r.notificacao.respeitarTurnos) {
      add(todos);
      continue;
    }
    if (emServico.length) {
      add(emServico);
      continue;
    }
    ninguemEmServico.push(a);
    const reserva = r.notificacao.semNinguemEmServico;
    add(reserva === "todos" ? todos : reserva === "lideres" ? lideresOuGestao(a) : gestao);
  }
  return { usuarioIds: [...escolhidos].sort(), ninguemEmServico, foraDoExpediente };
}
