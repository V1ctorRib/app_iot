// T29 (turnos e destinatarios) e T30 (fora do expediente). O push do chamado vai para quem esta em
// servico; o turno fecha sozinho no logout do ultimo aparelho, na desativacao, na troca de area
// (reabrindo com as areas novas) e na duracao maxima. A fila (WebSocket) nao muda.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  aguardarPush,
  auth,
  chamado,
  criarAmbiente,
  criarUsuario,
  limpar,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let admin: UsuarioTeste;
let ana: UsuarioTeste;
let bia: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  admin = await criarUsuario(a, "Ana Admin", "administrador");
  ana = await criarUsuario(a, "Ana Limpeza", "agente", ["limpeza"]);
  bia = await criarUsuario(a, "Bia Limpeza", "agente", ["limpeza"]);
});

const turno = (u: UsuarioTeste, emServico?: boolean) =>
  a.app.http.inject(
    emServico === undefined
      ? { method: "GET", url: "/eu/turno", headers: auth(u) }
      : { method: "POST", url: "/eu/turno", headers: auth(u), payload: { emServico } },
  );
const idArea = async (codigo: string) =>
  (await a.db.query<{ id: string }>("SELECT id FROM areas WHERE codigo = $1", [codigo])).rows[0]!
    .id;
const turnosDe = async (u: UsuarioTeste) =>
  (
    await a.db.query<{ encerrado_por: string | null }>(
      "SELECT encerrado_por FROM turnos WHERE usuario_id = $1 ORDER BY inicio, fim NULLS LAST",
      [u.id],
    )
  ).rows.map((r) => r.encerrado_por);
const pushDoChamado = async (pedido = "limpeza", extra = {}) => {
  a.push.enviados = [];
  await a.app.chamados.receberChamado(chamado(pedido, extra));
  await aguardarPush();
  return a.push.destinatarios;
};

describe("T29 turnos e destinatarios", () => {
  it("ligar o turno guarda as areas, e idempotente e aparece no /auth/eu", async () => {
    const r = await turno(ana, true);
    expect(r.json()).toMatchObject({ emServico: true, areas: [{ codigo: "limpeza" }] });
    expect((await turno(ana, true)).json().desde).toBe(r.json().desde);
    expect((await turno(ana)).json().emServico).toBe(true);
    const eu = (
      await a.app.http.inject({ method: "GET", url: "/auth/eu", headers: auth(ana) })
    ).json();
    expect(eu.emServico).toBe(true);
    expect((await turno(ana, false)).json()).toEqual({ emServico: false, desde: null, areas: [] });
    expect(await turnosDe(ana)).toEqual(["proprio"]);
  });

  it("o administrador nao registra turno (403)", async () => {
    expect((await turno(admin, true)).statusCode).toBe(403);
  });

  it("o push vai so para quem esta em servico; sem ninguem, para a area toda", async () => {
    expect(await pushDoChamado()).toEqual([ana.tokenPush, bia.tokenPush].sort());
    await turno(ana, true);
    expect(await pushDoChamado("limpeza", { id: "sala-03-1-2" })).toEqual([ana.tokenPush]);
  });

  it("a emergencia segue o mesmo turno, mas toca para todos com todosDaAreaSempre", async () => {
    const seg = await criarUsuario(a, "Seu Seguranca", "agente", ["seguranca"]);
    const seg2 = await criarUsuario(a, "Sem Turno", "agente", ["seguranca"]);
    await turno(seg, true);
    const emergencia = await pushDoChamado("emergencia");
    expect(emergencia).toContain(seg.tokenPush);
    expect(emergencia).not.toContain(seg2.tokenPush);
    await a.app.http.inject({
      method: "PUT",
      url: "/admin/configuracoes/emergencia",
      headers: auth(admin),
      payload: { valor: { metaRespostaMin: null, todosDaAreaSempre: true } },
    });
    await a.db.query("UPDATE chamados SET status = 'cancelado'");
    expect(await pushDoChamado("emergencia", { id: "sala-03-9-9" })).toContain(seg2.tokenPush);
  });

  it("logout do ultimo aparelho fecha o turno; com outro aparelho aberto, nao", async () => {
    await turno(ana, true);
    const outro = (
      await a.app.http.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: ana.email, senha: "SenhaForte@123" },
      })
    ).json();
    await a.app.http.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { tokenRenovacao: ana.tokenRenovacao },
    });
    expect(await turnosDe(ana)).toEqual([null]);
    await a.app.http.inject({
      method: "POST",
      url: "/auth/logout",
      payload: { tokenRenovacao: outro.tokenRenovacao },
    });
    expect(await turnosDe(ana)).toEqual(["logout"]);
  });

  it("desativar fecha o turno", async () => {
    await turno(ana, true);
    await a.app.http.inject({
      method: "POST",
      url: `/admin/usuarios/${ana.id}/desativar`,
      headers: auth(admin),
      payload: {},
    });
    expect(await turnosDe(ana)).toEqual(["desativacao"]);
  });

  it("trocar a area fecha o turno e abre outro com as areas novas", async () => {
    await turno(ana, true);
    const r = await a.app.http.inject({
      method: "PATCH",
      url: `/admin/usuarios/${ana.id}`,
      headers: auth(admin),
      payload: { areaIds: [await idArea("ti")] },
    });
    expect(r.statusCode).toBe(200);
    expect(await turnosDe(ana)).toEqual(["areas_alteradas", null]);
    const { rows } = await a.db.query(
      `SELECT a.codigo FROM turnos t JOIN turno_areas ta ON ta.turno_id = t.id
         JOIN areas a ON a.id = ta.area_id WHERE t.usuario_id = $1 AND t.fim IS NULL`,
      [ana.id],
    );
    expect(rows).toEqual([{ codigo: "ti" }]);
  });

  it("o turno esquecido expira na duracao maxima", async () => {
    await turno(ana, true);
    await a.db.query("UPDATE turnos SET inicio = now() - interval '15 hours'");
    const r = await a.app.agendador.executar("turnos.expirar");
    expect(r.resultado).toEqual({ expirados: 1 });
    const { rows } = await a.db.query<{ horas: number }>(
      "SELECT extract(epoch FROM fim - inicio) / 3600 AS horas FROM turnos",
    );
    expect(Number(rows[0]!.horas)).toBe(14);
  });
});

describe("T30 fora do expediente", () => {
  it("o chamado normal fora do expediente segue a regra da area; a emergencia, nao", async () => {
    const lider = await criarUsuario(a, "Lia Lider", "lider", ["limpeza"]);
    await a.app.http.inject({
      method: "PUT",
      url: "/admin/configuracoes/expediente",
      headers: auth(admin),
      payload: {
        areaId: await idArea("limpeza"),
        valor: { dias: {}, foraDoExpediente: "lideres" },
      },
    });
    expect(await pushDoChamado()).toEqual([lider.tokenPush]);

    await a.app.http.inject({
      method: "PUT",
      url: "/admin/configuracoes/expediente",
      headers: auth(admin),
      payload: {
        areaId: await idArea("limpeza"),
        valor: { dias: {}, foraDoExpediente: "ninguem" },
      },
    });
    expect(await pushDoChamado("limpeza", { id: "sala-03-2-2" })).toEqual([]);
    // a fila continua recebendo
    const fila = (
      await a.app.http.inject({ method: "GET", url: "/chamados", headers: auth(ana) })
    ).json();
    expect(fila).toHaveLength(2);
  });
});
