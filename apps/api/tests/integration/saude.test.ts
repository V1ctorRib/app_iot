// T41: saude do sistema e registro dos envios de push. A tela mostra broker, banco, tempo real,
// push, botoeiras, tarefas e incidentes, so para quem tem sistema.ver, e nunca leva nomes.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  aguardarPush,
  auth,
  chamado,
  criarAmbiente,
  criarUsuario,
  limpar,
  ouvirTempoReal,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let gestor: UsuarioTeste;
let lider: UsuarioTeste;
let agente: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  a.push.falhar = false;
  gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
  lider = await criarUsuario(a, "Lia Limpeza", "lider", ["limpeza"]);
  agente = await criarUsuario(a, "Rui Limpeza", "agente", ["limpeza"]);
});

const saude = async (u = gestor) =>
  a.app.http.inject({ method: "GET", url: "/sistema/saude", headers: auth(u) });
const envios = async () =>
  (
    await a.db.query<{
      motivo: string;
      chamado_id: string | null;
      tokens: number;
      falhas: number;
      latencia_ms: number | null;
      erro: string | null;
    }>("SELECT motivo, chamado_id, tokens, falhas, latencia_ms, erro FROM push_envios ORDER BY id")
  ).rows;

describe("T41 saude e envios de push", () => {
  it("cada push do chamado fica registrado com motivo, aparelhos e latencia", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("limpeza"));
    await aguardarPush();
    const [e] = await envios();
    expect(e).toMatchObject({ motivo: "chamado", chamado_id: chamadoId, tokens: 2, falhas: 0 });
    expect(e!.latencia_ms).toBeGreaterThanOrEqual(0);

    await a.app.chamados.receberChamado(chamado("emergencia", { id: "sala-03-7-7" }));
    await aguardarPush();
    expect((await envios()).map((x) => x.motivo)).toContain("emergencia");
    // o registro nunca vai para o aparelho
    expect(a.push.enviados.every((x) => !("registro" in x.msg))).toBe(true);
  });

  it("uma falha no envio fica registrada e aparece como ultimo erro", async () => {
    a.push.falhar = true;
    await a.app.chamados.receberChamado(chamado("limpeza"));
    await aguardarPush();
    expect(await envios()).toMatchObject([
      { motivo: "chamado", tokens: 2, falhas: 2, erro: "falha simulada no push" },
    ]);
    const s = (await saude()).json();
    expect(s.push).toMatchObject({ envios24h: 1, aparelhos24h: 2, falhas24h: 2 });
    expect(s.push.ultimoErro.erro).toBe("falha simulada no push");
  });

  it("mostra botoeiras offline, tarefas, quedas do broker e conexoes, sem nomes", async () => {
    await a.app.botoeiras.atualizarStatus("sala-03", "offline");
    await a.app.agendador.executar("turnos.expirar");
    await a.db.query(
      "INSERT INTO eventos_sistema (tipo, dados) VALUES ('broker_desconectado', '{\"motivo\":\"teste\"}')",
    );
    const ws = ouvirTempoReal(a, agente.id, "agente", []);

    const r = await saude();
    ws.sair();
    expect(r.statusCode).toBe(200);
    const s = r.json();
    expect(s.banco.ok).toBe(true);
    expect(s.broker.quedas24h).toBe(1);
    expect(s.botoeiras).toMatchObject({ offline: 1, online: 0 });
    expect(s.botoeiras.offlineAgora[0].sala.codigo).toBe("sala-03");
    expect(s.tarefas.map((t: { tarefa: string }) => t.tarefa)).toContain("turnos.expirar");
    expect(s.tarefas.find((t: { tarefa: string }) => t.tarefa === "turnos.expirar").ok).toBe(true);
    expect(s.incidentes[0]).toMatchObject({ tipo: "broker_desconectado" });
    expect(s.tempoReal).toEqual({ conexoes: 1, pessoas: 1 });
    expect(JSON.stringify(s)).not.toMatch(/Gil|Lia|Rui/);
  });

  it("so a gestao ve a saude (lider e agente: 403); o /saude publico continua", async () => {
    expect((await saude(lider)).statusCode).toBe(403);
    expect((await saude(agente)).statusCode).toBe(403);
    const publico = await a.app.http.inject({ method: "GET", url: "/saude" });
    expect(Object.keys(publico.json()).sort()).toEqual(["banco", "mqtt", "ok"]);
  });
});
