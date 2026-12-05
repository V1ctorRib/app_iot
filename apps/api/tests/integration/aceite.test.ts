// Testes de aceite da especificacao (secao 12), automatizados contra o banco real.
// T02, T08 e T10 (isolamento) DEVEM rodar a cada mudanca no backend.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { IntegracaoMqtt } from "../../src/integracoes/mqtt/cliente.js";
import {
  aguardarPush,
  auth,
  chamado,
  criarAmbiente,
  criarUsuario,
  limpar,
  SENHA_TESTE,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let seguranca: UsuarioTeste, limpeza: UsuarioTeste, ti: UsuarioTeste, manutencao: UsuarioTeste;
let gestor: UsuarioTeste, admin: UsuarioTeste, seguranca2: UsuarioTeste;

beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  seguranca = await criarUsuario(a, "Ana Seguranca", "agente", ["seguranca"]);
  seguranca2 = await criarUsuario(a, "Bruno Seguranca", "agente", ["seguranca"]);
  limpeza = await criarUsuario(a, "Carla Limpeza", "agente", ["limpeza"]);
  ti = await criarUsuario(a, "Davi TI", "agente", ["ti"]);
  manutencao = await criarUsuario(a, "Eva Manutencao", "agente", ["manutencao"]);
  gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
  admin = await criarUsuario(a, "Ivo Admin", "administrador");
});

const listar = async (u: UsuarioTeste, q = "") =>
  (await a.app.http.inject({ method: "GET", url: `/chamados${q}`, headers: auth(u) })).json() as {
    id: string;
    status: string;
    tentativas: number;
  }[];
const acao = (u: UsuarioTeste, id: string, qual: "a-caminho" | "concluir") =>
  a.app.http.inject({ method: "POST", url: `/chamados/${id}/${qual}`, headers: auth(u) });

describe("aceite", () => {
  it('T01 chamado normal: ar_ligar vai para a Seguranca, "A caminho" e "Concluir" avisam a botoeira', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("ar_ligar"));
    await aguardarPush();
    expect((await listar(seguranca)).map((c) => c.id)).toEqual([chamadoId]);
    expect(a.push.destinatarios).toContain(seguranca.tokenPush);

    const r1 = await acao(seguranca, chamadoId!, "a-caminho");
    expect(r1.statusCode).toBe(200);
    expect(r1.json().respostaEnviada).toBe(true);
    const r2 = await acao(seguranca, chamadoId!, "concluir");
    expect(r2.json().chamado.status).toBe("atendido");
    expect(a.mqtt.respostas).toEqual([
      { sala: "sala-03", status: "a_caminho" },
      { sala: "sala-03", status: "concluido" },
    ]);
  });

  it("T02 isolamento: limpeza so chega a area Limpeza (lista e push)", async () => {
    await a.app.chamados.receberChamado(chamado("limpeza"));
    await aguardarPush();
    expect(await listar(limpeza)).toHaveLength(1);
    for (const u of [seguranca, ti, manutencao]) expect(await listar(u)).toHaveLength(0);
    expect(await listar(gestor)).toHaveLength(1); // gestor ve todas as areas
    expect(a.push.destinatarios).toEqual([limpeza.tokenPush]);
  });

  it("T03 reenvio: 3 tentativas do mesmo id geram um unico chamado com a tentativa atualizada", async () => {
    const msg = chamado("ti");
    const r1 = await a.app.chamados.receberChamado(msg);
    const r2 = await a.app.chamados.receberChamado({ ...msg, tentativa: 2 });
    const r3 = await a.app.chamados.receberChamado({ ...msg, tentativa: 3 });
    expect([r1.novo, r2.novo, r3.novo]).toEqual([true, false, false]);
    const lista = await listar(ti);
    expect(lista).toHaveLength(1);
    expect(lista[0]!.tentativas).toBe(3);
  });

  it("T04 cancelamento pela sala: sai da fila e fica como cancelado no historico", async () => {
    const msg = chamado("limpeza");
    await a.app.chamados.receberChamado(msg);
    await a.app.chamados.receberCancelamento({ id: msg.id, sala: msg.sala });
    expect(await listar(limpeza, "?status=aguardando,a_caminho")).toHaveLength(0);
    expect((await listar(limpeza, "?status=cancelado"))[0]!.status).toBe("cancelado");
  });

  it("T05 emergencia: vai para Seguranca e Gestao, com push de emergencia", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("emergencia"));
    await aguardarPush();
    expect((await listar(seguranca)).map((c) => c.id)).toEqual([chamadoId]);
    expect(await listar(limpeza)).toHaveLength(0);
    const envio = a.push.enviados.find((e) => e.msg.emergencia);
    expect(envio?.tokens.sort()).toEqual(
      [gestor.tokenPush, seguranca.tokenPush, seguranca2.tokenPush].sort(),
    );
  });

  it("T07 reinicio: chamado aberto continua gravado no banco", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("apoio"));
    const { rows } = await a.db.query("SELECT status FROM chamados WHERE id = $1", [chamadoId]);
    expect(rows[0].status).toBe("aguardando");
  });

  it("T08 agente de Limpeza abrindo chamado de TI recebe 404 e fica na auditoria", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("ti"));
    const r = await a.app.http.inject({
      method: "GET",
      url: `/chamados/${chamadoId}`,
      headers: auth(limpeza),
    });
    expect(r.statusCode).toBe(404);
    const { rows } = await a.db.query("SELECT acao FROM auditoria_acessos WHERE usuario_id = $1", [
      limpeza.id,
    ]);
    expect(rows).toEqual([{ acao: "ver" }]);
    expect(
      (await a.app.http.inject({ method: "GET", url: `/chamados/${chamadoId}`, headers: auth(ti) }))
        .statusCode,
    ).toBe(200);
  });

  it("T09 codigo desconhecido vai para a Triagem e a Gestao e avisada", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("item_novo"));
    await aguardarPush();
    const r = await a.app.http.inject({
      method: "GET",
      url: `/chamados/${chamadoId}`,
      headers: auth(gestor),
    });
    expect(r.json().areas.map((x: { codigo: string }) => x.codigo)).toEqual(["triagem"]);
    expect(r.json().semRota).toBe(true);
    expect(
      a.push.enviados.some(
        (e) => e.msg.titulo === "Rota não cadastrada" && e.tokens.includes(gestor.tokenPush),
      ),
    ).toBe(true);
  });

  it("T10 acao em chamado de outra area e negada e nada e publicado na botoeira", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("ti"));
    expect((await acao(limpeza, chamadoId!, "a-caminho")).statusCode).toBe(404);
    expect((await acao(limpeza, chamadoId!, "concluir")).statusCode).toBe(404);
    expect(a.mqtt.respostas).toEqual([]);
    const { rowCount } = await a.db.query("SELECT 1 FROM auditoria_acessos WHERE usuario_id = $1", [
      limpeza.id,
    ]);
    expect(rowCount).toBe(2);
  });

  it('T11 dois agentes tocam "A caminho" ao mesmo tempo: so o primeiro assume', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("apoio"));
    const [r1, r2] = await Promise.all([
      acao(seguranca, chamadoId!, "a-caminho"),
      acao(seguranca2, chamadoId!, "a-caminho"),
    ]);
    const codigos = [r1.statusCode, r2.statusCode].sort();
    expect(codigos).toEqual([200, 409]);
    const perdedor = r1.statusCode === 409 ? r1 : r2;
    expect(perdedor.json().codigo).toBe("ja_assumido");
    expect(perdedor.json().mensagem).toMatch(/Em atendimento por/);
    expect(a.mqtt.respostas).toHaveLength(1);
  });

  it("T12 usuario desativado: token deixa de valer e push e removido", async () => {
    const r = await a.app.http.inject({
      method: "PATCH",
      url: `/admin/usuarios/${limpeza.id}`,
      headers: auth(admin),
      payload: { ativo: false },
    });
    expect(r.statusCode).toBe(200);
    expect(
      (await a.app.http.inject({ method: "GET", url: "/chamados", headers: auth(limpeza) }))
        .statusCode,
    ).toBe(401);
    expect(
      (
        await a.app.http.inject({
          method: "POST",
          url: "/auth/refresh",
          payload: { tokenRenovacao: limpeza.tokenRenovacao },
        })
      ).statusCode,
    ).toBe(401);
    const { rowCount } = await a.db.query("SELECT 1 FROM dispositivos_push WHERE usuario_id = $1", [
      limpeza.id,
    ]);
    expect(rowCount).toBe(0);
    const login = await a.app.http.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: limpeza.email, senha: SENHA_TESTE },
    });
    expect(login.statusCode).toBe(401);
  });

  it("T12 logout: sessao revogada e aparelho sai da lista de push", async () => {
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { tokenRenovacao: ti.tokenRenovacao, tokenPush: ti.tokenPush },
    });
    expect(r.statusCode).toBe(204);
    expect(
      (
        await a.app.http.inject({
          method: "POST",
          url: "/auth/refresh",
          payload: { tokenRenovacao: ti.tokenRenovacao },
        })
      ).statusCode,
    ).toBe(401);
    await a.app.chamados.receberChamado(chamado("ti"));
    await aguardarPush();
    expect(a.push.destinatarios).not.toContain(ti.tokenPush);
  });

  it("T14 varias botoeiras ao mesmo tempo: sem perda nem duplicacao, cada uma na area certa", async () => {
    const msgs = Array.from({ length: 12 }, (_, i) =>
      chamado(["limpeza", "ti", "manut_luz", "ar_ligar"][i % 4]!, {
        sala: `sala-${10 + i}`,
        id: `sala-${10 + i}-1-1`,
      }),
    );
    await Promise.all([...msgs, ...msgs].map((m) => a.app.chamados.receberChamado(m))); // cada um 2x
    expect(await listar(gestor)).toHaveLength(12);
    expect(await listar(limpeza)).toHaveLength(3);
    expect(await listar(seguranca)).toHaveLength(3);
  });
});

describe("regras adicionais", () => {
  it("concluir: so quem assumiu ou a gestao", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("apoio"));
    expect((await acao(seguranca, chamadoId!, "concluir")).json().codigo).toBe("nao_assumido");
    await acao(seguranca, chamadoId!, "a-caminho");
    expect((await acao(seguranca2, chamadoId!, "concluir")).statusCode).toBe(403);
    expect((await acao(gestor, chamadoId!, "concluir")).statusCode).toBe(200);
  });

  it("responde a botoeira so para o chamado aberto mais recente da sala", async () => {
    const antigo = await a.app.chamados.receberChamado(chamado("apoio", { id: "sala-03-1-1" }));
    await a.app.chamados.receberChamado(chamado("apoio", { id: "sala-03-2-9" }));
    const r = await acao(seguranca, antigo.chamadoId!, "a-caminho");
    expect(r.json().respostaEnviada).toBe(false);
    expect(a.mqtt.respostas).toEqual([]);
  });

  it("transferencia: some da fila de origem e entra na de destino", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("ar_ligar"));
    const r = await a.app.http.inject({
      method: "POST",
      url: `/chamados/${chamadoId}/transferir`,
      headers: auth(seguranca),
      payload: { area: "manutencao" },
    });
    expect(r.statusCode).toBe(200);
    expect(await listar(seguranca)).toHaveLength(0);
    expect(await listar(manutencao)).toHaveLength(1);
    const det = await a.app.http.inject({
      method: "GET",
      url: `/chamados/${chamadoId}`,
      headers: auth(manutencao),
    });
    expect(det.json().eventos.map((e: { tipo: string }) => e.tipo)).toContain("transferido");
  });

  it("fila: emergencia no topo, depois do mais antigo para o mais novo", async () => {
    const c1 = await a.app.chamados.receberChamado(chamado("apoio"));
    const c2 = await a.app.chamados.receberChamado(
      chamado("apoio", { sala: "sala-04", id: "sala-04-1-1" }),
    );
    const em = await a.app.chamados.receberChamado(
      chamado("emergencia", { sala: "sala-05", id: "sala-05-1-1" }),
    );
    expect((await listar(seguranca, "?ordem=fila")).map((c) => c.id)).toEqual([
      em.chamadoId,
      c1.chamadoId,
      c2.chamadoId,
    ]);
  });

  it("login: bloqueio apos 5 senhas erradas", async () => {
    for (let i = 0; i < 5; i++)
      await a.app.http.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: ti.email, senha: "errada" },
      });
    const r = await a.app.http.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: ti.email, senha: SENHA_TESTE },
    });
    expect(r.statusCode).toBe(429);
  });

  it("refresh rotaciona o token (o antigo deixa de valer)", async () => {
    const r1 = await a.app.http.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { tokenRenovacao: ti.tokenRenovacao },
    });
    expect(r1.statusCode).toBe(200);
    const r2 = await a.app.http.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { tokenRenovacao: ti.tokenRenovacao },
    });
    expect(r2.statusCode).toBe(401);
  });

  it("cadastros so para administrador", async () => {
    expect(
      (await a.app.http.inject({ method: "GET", url: "/admin/usuarios", headers: auth(gestor) }))
        .statusCode,
    ).toBe(403);
    expect(
      (await a.app.http.inject({ method: "GET", url: "/admin/usuarios", headers: auth(admin) }))
        .statusCode,
    ).toBe(200);
    expect(
      (await a.app.http.inject({ method: "GET", url: "/botoeiras", headers: auth(limpeza) }))
        .statusCode,
    ).toBe(403);
  });

  it("MQTT: mensagens da botoeira passam pelo contrato e atualizam o painel de botoeiras (T06)", async () => {
    const raiz = "hubgoias7f3a/botoeira";
    const mqtt = new IntegracaoMqtt(
      { MQTT_URL: "", MQTT_RAIZ: raiz },
      a.app.chamados,
      a.app.botoeiras,
      a.app.hub,
      { info() {}, warn() {}, error() {} },
    );
    await mqtt.tratar(
      `${raiz}/chamados`,
      JSON.stringify({ ...chamado("limpeza"), tipo: "chamado" }),
      false,
    );
    await mqtt.tratar(`${raiz}/chamados`, "{json quebrado", false);
    await mqtt.tratar(`${raiz}/sala-03/status`, "online", true);
    await mqtt.tratar(`${raiz}/sala-03/status`, "offline", false); // Last Will
    expect(await listar(limpeza)).toHaveLength(1);
    const b = (
      await a.app.http.inject({ method: "GET", url: "/botoeiras", headers: auth(gestor) })
    ).json();
    expect(b.find((x: { sala: { codigo: string } }) => x.sala.codigo === "sala-03").status).toBe(
      "offline",
    );
  });
});

// Fase 2: ciclo de vida do chamado (docs/adr/0002-ciclo-de-vida-do-chamado.md).
// Principio: o sistema nunca encerra um chamado sozinho. Ele marca, avisa e deixa uma pessoa decidir.
describe("ciclo de vida do chamado", () => {
  const raiz = "hubgoias7f3a/botoeira";
  const novaIntegracao = () =>
    new IntegracaoMqtt(
      { MQTT_URL: "", MQTT_RAIZ: raiz },
      a.app.chamados,
      a.app.botoeiras,
      a.app.hub,
      { info() {}, warn() {}, error() {} },
    );
  const estado = (m: IntegracaoMqtt, sala: string, valor: string, retido = false) =>
    m.tratar(`${raiz}/${sala}/estado`, valor, retido);
  const publicar = (m: IntegracaoMqtt, corpo: object) =>
    m.tratar(`${raiz}/chamados`, JSON.stringify(corpo), false);
  const detalhe = async (u: UsuarioTeste, id: string) =>
    (
      await a.app.http.inject({ method: "GET", url: `/chamados/${id}`, headers: auth(u) })
    ).json() as {
      status: string;
      botoeiraDesvinculadaEm: string | null;
      areas: { codigo: string }[];
      eventos: { tipo: string; detalhe: Record<string, unknown> | null }[];
    };
  /** Escuta o WebSocket como um gestor conectado. */
  const ouvirGestao = () => {
    const msgs: { tipo: string; dados: Record<string, unknown> }[] = [];
    const sair = a.app.hub.registrar(gestor.id, "gestor", [], {
      readyState: 1,
      send: (m) => msgs.push(JSON.parse(m)),
      close() {},
    });
    return { msgs, sair };
  };

  it.each([false, true])(
    'T15 a botoeira volta "ocioso" (retido: %s): o chamado continua aberto, marcado, e a gestao e avisada',
    async (retido) => {
      const m = novaIntegracao();
      const { chamadoId } = await a.app.chamados.receberChamado(chamado("limpeza"));
      const ws = ouvirGestao();
      await estado(m, "sala-03", "ocioso", retido);
      ws.sair();

      const d = await detalhe(limpeza, chamadoId!);
      expect(d.status).toBe("aguardando");
      expect(d.botoeiraDesvinculadaEm).not.toBeNull();
      expect(d.eventos.find((e) => e.tipo === "botoeira_desvinculada")?.detalhe).toEqual({
        motivo: "reinicio",
      });
      expect(ws.msgs.find((x) => x.tipo === "aviso.botoeira_desvinculada")?.dados).toMatchObject({
        chamadoId,
        motivo: "reinicio",
      });

      // Continua na fila e pode ser atendido, mas a botoeira nao recebe resposta sobre ele
      expect(await listar(limpeza, "?status=aguardando")).toHaveLength(1);
      const r = await acao(limpeza, chamadoId!, "a-caminho");
      expect(r.statusCode).toBe(200);
      expect(r.json().respostaEnviada).toBe(false);
      expect(a.mqtt.respostas).toEqual([]);
    },
  );

  it("T15 emergencia desvinculada avisa por push a area e a gestao, sem repetir aparelho", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("emergencia"));
    await aguardarPush();
    a.push.enviados = [];
    await estado(novaIntegracao(), "sala-03", "ocioso");
    await aguardarPush();
    expect(a.push.enviados).toHaveLength(1);
    expect(a.push.enviados[0]!.msg.dados).toMatchObject({ chamadoId });
    expect(a.push.enviados[0]!.tokens).toEqual(
      [admin.tokenPush, gestor.tokenPush, seguranca.tokenPush, seguranca2.tokenPush].sort(),
    );
  });

  it("T15b a botoeira retoma o chamado (reenvio com o mesmo id): a marcacao sai e ela volta a receber a resposta", async () => {
    const m = novaIntegracao();
    const msg = chamado("limpeza", { id: "sala-03-7-100" });
    const { chamadoId } = await a.app.chamados.receberChamado(msg);
    await estado(m, "sala-03", "ocioso");
    expect((await detalhe(limpeza, chamadoId!)).botoeiraDesvinculadaEm).not.toBeNull();

    await a.app.chamados.receberChamado({ ...msg, tentativa: 4 });
    const d = await detalhe(limpeza, chamadoId!);
    expect(d.botoeiraDesvinculadaEm).toBeNull();
    expect(d.eventos.map((e) => e.tipo)).toContain("botoeira_revinculada");
    expect(await listar(gestor)).toHaveLength(1); // nao duplicou
    expect((await acao(limpeza, chamadoId!, "a-caminho")).json().respostaEnviada).toBe(true);
  });

  it('T16 sala "aguardando" sem chamado no sistema: a gestao e avisada uma unica vez', async () => {
    const m = novaIntegracao();
    await m.tratar(`${raiz}/sala-08/status`, "online", false);
    await estado(m, "sala-08", "aguardando");
    const ws = ouvirGestao();
    expect(await a.app.botoeiras.avisarAguardandoSemChamado(0)).toBe(1);
    expect(await a.app.botoeiras.avisarAguardandoSemChamado(0)).toBe(0); // uma vez por episodio
    ws.sair();
    expect(ws.msgs.filter((x) => x.tipo === "aviso.sala_sem_chamado")).toHaveLength(1);
    await aguardarPush();
    expect(a.push.destinatarios).toEqual([admin.tokenPush, gestor.tokenPush].sort());

    // novo episodio: saiu de "aguardando" e voltou
    await estado(m, "sala-08", "ocioso");
    await estado(m, "sala-08", "aguardando");
    expect(await a.app.botoeiras.avisarAguardandoSemChamado(0)).toBe(1);
  });

  it("T16 nao avisa antes do prazo, nem quando a sala tem o chamado", async () => {
    const m = novaIntegracao();
    await estado(m, "sala-08", "aguardando");
    expect(await a.app.botoeiras.avisarAguardandoSemChamado(2)).toBe(0); // acabou de entrar em "aguardando"
    await a.db.query(`UPDATE botoeiras SET estado_desde = now() - interval '3 minutes'
                       WHERE sala_id = (SELECT id FROM salas WHERE codigo = 'sala-08')`);
    await a.app.chamados.receberChamado(chamado("limpeza", { sala: "sala-08", id: "sala-08-1-1" }));
    expect(await a.app.botoeiras.avisarAguardandoSemChamado(2)).toBe(0);
  });

  it("T17 pedido novo com outro aberto: os dois valem, o anterior fica marcado e nao recebe resposta", async () => {
    const anterior = await a.app.chamados.receberChamado(chamado("limpeza", { id: "sala-03-1-1" }));
    const novo = await a.app.chamados.receberChamado(chamado("ti", { id: "sala-03-2-9" }));

    const d = await detalhe(gestor, anterior.chamadoId!);
    expect(d.status).toBe("aguardando");
    expect(d.eventos.find((e) => e.tipo === "botoeira_desvinculada")?.detalhe).toEqual({
      motivo: "pedido_novo",
    });
    expect((await detalhe(gestor, novo.chamadoId!)).botoeiraDesvinculadaEm).toBeNull();

    expect((await acao(limpeza, anterior.chamadoId!, "a-caminho")).json().respostaEnviada).toBe(
      false,
    );
    expect((await acao(ti, novo.chamadoId!, "a-caminho")).json().respostaEnviada).toBe(true);
    expect(a.mqtt.respostas).toEqual([{ sala: "sala-03", status: "a_caminho" }]);
  });

  it("T18 transferir uma emergencia da Seguranca para a Manutencao mantem a Gestao", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("emergencia"));
    await aguardarPush();
    a.push.enviados = [];
    const r = await a.app.http.inject({
      method: "POST",
      url: `/chamados/${chamadoId}/transferir`,
      headers: auth(seguranca),
      payload: { area: "manutencao" },
    });
    expect(r.statusCode).toBe(200);
    expect(
      r
        .json()
        .areas.map((x: { codigo: string }) => x.codigo)
        .sort(),
    ).toEqual(["gestao", "manutencao"]);
    expect(await listar(seguranca)).toHaveLength(0);
    expect(await listar(manutencao)).toHaveLength(1);
    await aguardarPush();
    expect(a.push.destinatarios).toEqual([manutencao.tokenPush]); // so o destino recebe o push de novo chamado
  });

  it("T18 gestor transfere: saem todas as areas, menos a Gestao", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("emergencia"));
    const r = await a.app.http.inject({
      method: "POST",
      url: `/chamados/${chamadoId}/transferir`,
      headers: auth(gestor),
      payload: { area: "ti" },
    });
    expect(
      r
        .json()
        .areas.map((x: { codigo: string }) => x.codigo)
        .sort(),
    ).toEqual(["gestao", "ti"]);
    const de = (await detalhe(gestor, chamadoId!)).eventos.find(
      (e) => e.tipo === "transferido",
    )?.detalhe;
    expect(de).toMatchObject({ de: ["seguranca"], para: "ti", mantidas: ["gestao"] });
  });

  it("T18 agente que tambem e da Gestao transfere: a Gestao fica", async () => {
    const segEGestao = await criarUsuario(a, "Hugo Seguranca e Gestao", "agente", [
      "seguranca",
      "gestao",
    ]);
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("emergencia"));
    const r = await a.app.http.inject({
      method: "POST",
      url: `/chamados/${chamadoId}/transferir`,
      headers: auth(segEGestao),
      payload: { area: "manutencao" },
    });
    expect(r.statusCode).toBe(200);
    expect(
      r
        .json()
        .areas.map((x: { codigo: string }) => x.codigo)
        .sort(),
    ).toEqual(["gestao", "manutencao"]);
  });

  it("reenvio de um chamado ja concluido, mesmo horas depois, nao abre outro e a botoeira recebe o fim", async () => {
    const msg = chamado("limpeza", { id: "sala-03-6-1" });
    const { chamadoId } = await a.app.chamados.receberChamado(msg);
    await acao(limpeza, chamadoId!, "a-caminho");
    a.mqtt.online = false; // o "concluido" se perde no caminho
    await acao(limpeza, chamadoId!, "concluir");
    a.mqtt.online = true;
    await a.db.query(`UPDATE chamados SET recebido_em = now() - interval '3 hours' WHERE id = $1`, [
      chamadoId,
    ]);
    a.mqtt.respostas = [];

    // a botoeira religa (ou volta ao Wi-Fi) e reenvia o mesmo id, com a tentativa que guardou
    const r = await a.app.chamados.receberChamado({ ...msg, tentativa: 7 });
    expect(r).toEqual({ chamadoId: null, novo: false });
    expect(await listar(gestor)).toHaveLength(1);
    expect(a.mqtt.respostas).toEqual([{ sala: "sala-03", status: "concluido" }]);
    const ev = (await detalhe(gestor, chamadoId!)).eventos.find(
      (e) => e.tipo === "reenvio_ignorado",
    );
    expect(ev?.detalhe).toMatchObject({ tentativa: 7, respondido: "concluido" });
  });

  it("reenvio de um chamado cancelado nao abre outro e nao responde nada", async () => {
    const msg = chamado("limpeza", { id: "sala-03-6-2" });
    await a.app.chamados.receberChamado(msg);
    await a.app.chamados.receberCancelamento({ id: msg.id, sala: msg.sala });
    const r = await a.app.chamados.receberChamado({ ...msg, tentativa: 4 });
    expect(r.novo).toBe(false);
    expect(await listar(gestor)).toHaveLength(1);
    expect(a.mqtt.respostas).toEqual([]);
  });

  it("tentativa 1 com o id de um chamado encerrado e um pedido novo (firmware antigo zerava o contador)", async () => {
    const msg = chamado("limpeza", { id: "sala-03-1-5" });
    const { chamadoId } = await a.app.chamados.receberChamado(msg);
    await acao(limpeza, chamadoId!, "a-caminho");
    await acao(limpeza, chamadoId!, "concluir");
    const r = await a.app.chamados.receberChamado(msg);
    expect(r.novo).toBe(true);
    expect(await listar(gestor)).toHaveLength(2);
  });

  it('botoeira em "a caminho" com o chamado ja concluido recebe o "concluido" de novo', async () => {
    const m = novaIntegracao();
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("limpeza"));
    await acao(limpeza, chamadoId!, "a-caminho");
    await estado(m, "sala-03", "a_caminho"); // ainda em atendimento: nada a reenviar
    expect(a.mqtt.respostas).toEqual([{ sala: "sala-03", status: "a_caminho" }]);

    a.mqtt.online = false;
    await acao(limpeza, chamadoId!, "concluir"); // o "concluido" se perde
    a.mqtt.online = true;
    await estado(m, "sala-03", "a_caminho", true); // a botoeira religa em "a caminho"
    expect(a.mqtt.respostas).toEqual([
      { sala: "sala-03", status: "a_caminho" },
      { sala: "sala-03", status: "concluido" },
    ]);
  });

  it('"A caminho" no chamado A espera um chamado novo B da mesma sala: a botoeira nao recebe resposta do A', async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("limpeza"));
    // Outra transacao (como a de um chamado novo chegando) segura a sala
    const c = await a.db.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        `SELECT pg_advisory_xact_lock(hashtextextended('sala:' || sala_id::text, 0)) FROM chamados WHERE id = $1`,
        [chamadoId],
      );
      let terminou = false;
      const resposta = acao(limpeza, chamadoId!, "a-caminho").then((r) => {
        terminou = true;
        return r;
      });
      await new Promise((r) => setTimeout(r, 150));
      expect(terminou).toBe(false); // o "A caminho" esperou a sala
      // o chamado B chega e o A deixa de ser o acompanhado pela botoeira
      await c.query(`UPDATE chamados SET botoeira_desvinculada_em = now() WHERE id = $1`, [
        chamadoId,
      ]);
      await c.query("COMMIT");
      const r = await resposta;
      expect(r.statusCode).toBe(200);
      expect(r.json().respostaEnviada).toBe(false);
      expect(a.mqtt.respostas).toEqual([]);
    } finally {
      c.release();
    }
  });

  it("migration 004: dados antigos com varios abertos na sala ficam so com o mais recente sem marca", async () => {
    const r1 = await a.app.chamados.receberChamado(chamado("limpeza"));
    const r2 = await a.app.chamados.receberChamado(chamado("ti"));
    const r3 = await a.app.chamados.receberChamado(chamado("apoio"));
    await a.db.query("UPDATE chamados SET botoeira_desvinculada_em = NULL"); // como antes da 003
    const sql = readFileSync(
      new URL("../../migrations/004_marcar_chamados_antigos.sql", import.meta.url),
      "utf8",
    );
    await a.db.query(sql);
    const { rows } = await a.db.query<{ id: string; marcado: boolean }>(
      "SELECT id, botoeira_desvinculada_em IS NOT NULL AS marcado FROM chamados",
    );
    const marcado = Object.fromEntries(rows.map((x) => [x.id, x.marcado]));
    expect([marcado[r1.chamadoId!], marcado[r2.chamadoId!], marcado[r3.chamadoId!]]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('ordem: cancelamento seguido de "ocioso" nao marca nada (o chamado ja foi cancelado)', async () => {
    const m = novaIntegracao();
    const msg = chamado("limpeza", { id: "sala-03-3-5" });
    const { chamadoId } = await a.app.chamados.receberChamado(msg);
    await Promise.all([
      publicar(m, { tipo: "cancelamento", id: msg.id, sala: msg.sala }),
      estado(m, "sala-03", "ocioso"),
    ]);
    const d = await detalhe(gestor, chamadoId!);
    expect(d.status).toBe("cancelado");
    expect(d.botoeiraDesvinculadaEm).toBeNull();
  });

  // Este e o seguinte provam a fila por sala: sem ela, a mensagem que tem menos trabalho antes de
  // chegar ao banco passa na frente. (O teste anterior so confere o resultado: ele passa com ou
  // sem a fila.)
  it('ordem: "ocioso" seguido de cancelamento marca e depois cancela, na ordem publicada', async () => {
    const m = novaIntegracao();
    const msg = chamado("limpeza", { id: "sala-03-3-6" });
    const { chamadoId } = await a.app.chamados.receberChamado(msg);
    await Promise.all([
      estado(m, "sala-03", "ocioso"),
      publicar(m, { tipo: "cancelamento", id: msg.id, sala: msg.sala }),
    ]);
    const d = await detalhe(gestor, chamadoId!);
    expect(d.status).toBe("cancelado");
    const tipos = d.eventos
      .map((e) => e.tipo)
      .filter((t) => t === "botoeira_desvinculada" || t === "cancelado");
    expect(tipos).toEqual(["botoeira_desvinculada", "cancelado"]);
  });

  it('ordem: "ocioso" seguido de um chamado novo nao marca o chamado novo', async () => {
    const m = novaIntegracao();
    await Promise.all([
      estado(m, "sala-03", "ocioso"),
      publicar(m, { ...chamado("limpeza", { id: "sala-03-4-1" }), tipo: "chamado" }),
    ]);
    const [c] = await listar(gestor);
    expect((await detalhe(gestor, c!.id)).botoeiraDesvinculadaEm).toBeNull();
  });

  it("contrato: tentativa alta do reenvio sem limite e aceita", async () => {
    const m = novaIntegracao();
    await publicar(m, {
      ...chamado("limpeza", { id: "sala-03-5-1", tentativa: 500 }),
      tipo: "chamado",
    });
    expect((await listar(gestor))[0]!.tentativas).toBe(500);
  });
});
