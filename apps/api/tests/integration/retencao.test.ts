// T40: retencao. Apaga o que passou do prazo de cada tabela, em lotes; chamados e auditoria
// administrativa ficam para sempre ate alguem configurar um prazo; chamado aberto nunca sai; e a
// auditoria continua recusando DELETE fora da retencao.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ServicoRetencao } from "../../src/modulos/retencao/servico.js";
import {
  auth,
  criarAmbiente,
  criarUsuario,
  limpar,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";
import { inserirChamado } from "../fixtures/historico.js";

let a: Ambiente;
let admin: UsuarioTeste;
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
});

const AGORA = new Date("2026-12-01T12:00:00Z");
const DIA = 86_400_000;
const atras = (dias: number) => new Date(AGORA.getTime() - dias * DIA);
const contar = async (tabela: string) =>
  Number((await a.db.query(`SELECT count(*) FROM ${tabela}`)).rows[0].count);
const PADRAO = {
  chamadosMeses: null as number | null,
  auditoriaAdminMeses: null as number | null,
  auditoriaAcessosDias: 365,
  tentativasLoginDias: 90,
  sessoesDias: 90,
  botoeiraEventosDias: 180,
  pushEnviosDias: 90,
  eventosSistemaDias: 90,
};
const configurar = (valor: Partial<typeof PADRAO>) =>
  a.app.http.inject({
    method: "PUT",
    url: "/admin/configuracoes/retencao",
    headers: auth(admin),
    payload: { valor: { ...PADRAO, ...valor } },
  });

async function semear() {
  for (const [dias, n] of [
    [400, 2],
    [10, 1],
  ] as const)
    for (let i = 0; i < n; i++) {
      await a.db.query(
        "INSERT INTO auditoria_acessos (usuario_id, acao, recurso, criado_em) VALUES ($1, 'ver', 'chamado', $2)",
        [admin.id, atras(dias)],
      );
      await a.db.query(
        "INSERT INTO tentativas_login (email, resultado, criado_em) VALUES ('x@teste.local', 'senha_errada', $1)",
        [atras(dias)],
      );
      await a.db.query(
        `INSERT INTO botoeira_eventos (sala_id, tipo, retido, criado_em)
         SELECT id, 'online', false, $1 FROM salas WHERE codigo = 'sala-03'`,
        [atras(dias)],
      );
      await a.db.query(
        "INSERT INTO push_envios (motivo, tokens, criado_em) VALUES ('aviso', 1, $1)",
        [atras(dias)],
      );
      await a.db.query(
        "INSERT INTO eventos_sistema (tipo, criado_em) VALUES ('backend_iniciado', $1)",
        [atras(dias)],
      );
    }
}

describe("T40 retencao", () => {
  it("apaga o que passou do prazo de cada tabela e guarda o recente", async () => {
    await semear();
    const antes = await contar("botoeira_eventos");
    const r = await a.app.agendador.executar("retencao", AGORA);
    expect(r).toMatchObject({ executou: true, ok: true });
    expect(r.resultado).toMatchObject({
      auditoria_acessos: 2,
      tentativas_login: 2,
      botoeira_eventos: 2,
      push_envios: 2,
      eventos_sistema: 2,
    });
    expect(r.resultado).not.toHaveProperty("chamados"); // sem prazo: ficam para sempre
    expect(r.resultado).not.toHaveProperty("auditoria_admin");
    for (const t of ["auditoria_acessos", "tentativas_login", "push_envios", "eventos_sistema"])
      expect(await contar(t), t).toBe(1);
    expect(await contar("botoeira_eventos")).toBe(antes - 2);
  });

  it("chamados so com prazo configurado, e nunca um chamado aberto", async () => {
    const velho = (canceladoApos?: number) =>
      inserirChamado(a, {
        pedido: "limpeza",
        areas: ["limpeza"],
        recebido: atras(300),
        ...(canceladoApos ? { canceladoApos } : {}),
      });
    await velho(5); // cancelado: sai
    const aberto = await velho(); // aguardando ha 300 dias: fica
    await inserirChamado(a, { pedido: "limpeza", areas: ["limpeza"], recebido: atras(10) });

    await a.app.agendador.executar("retencao", AGORA);
    expect(await contar("chamados")).toBe(3);

    expect((await configurar({ chamadosMeses: 6 })).statusCode).toBe(200);
    const r = await a.app.agendador.executar("retencao", AGORA);
    expect(r.resultado).toMatchObject({ chamados: 1 });
    const { rows } = await a.db.query("SELECT id FROM chamados ORDER BY recebido_em");
    expect(rows.map((x) => x.id)).toContain(aberto);
    expect(rows).toHaveLength(2);
  });

  it("a auditoria administrativa so sai com prazo, e continua recusando DELETE fora dela", async () => {
    await configurar({ auditoriaAdminMeses: 12 }); // grava uma entrada de agora
    await a.db.query(
      `INSERT INTO auditoria_admin (ator_nome, acao, recurso, depois, criado_em)
       VALUES ('Sistema', 'teste.velho', 'teste', '{}', $1), ('Sistema', 'teste.velho', 'teste', '{}', $1)`,
      [atras(500)],
    );
    await expect(a.db.query("DELETE FROM auditoria_admin")).rejects.toThrow(/so aceita insercao/);
    const r = await a.app.agendador.executar("retencao", AGORA);
    expect(r.resultado).toMatchObject({ auditoria_admin: 2 });
    const { rows } = await a.db.query("SELECT acao FROM auditoria_admin");
    expect(rows).toEqual([{ acao: "config.alterar" }]);
  });

  it("apaga em lotes ate acabar", async () => {
    for (let i = 0; i < 5; i++)
      await a.db.query(
        "INSERT INTO eventos_sistema (tipo, criado_em) VALUES ('backend_iniciado', $1)",
        [atras(200)],
      );
    const r = await new ServicoRetencao(a.db, a.app.config, 2).executar(AGORA);
    expect(r.eventos_sistema).toBe(5);
    expect(await contar("eventos_sistema")).toBe(0);
  });
});
