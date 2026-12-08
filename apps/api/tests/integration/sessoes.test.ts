// T24: sessoes por aparelho. Encerrar uma sessao derruba o token de acesso e o tempo real dela na
// hora, sem derrubar os outros aparelhos. Tentativas de login e acessos negados ficam registrados.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  auth,
  chamado,
  criarAmbiente,
  criarUsuario,
  limpar,
  ouvirTempoReal,
  SENHA_TESTE,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";

let a: Ambiente;
let agente: UsuarioTeste;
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
  agente = await criarUsuario(a, "Agente Sessoes", "agente", ["limpeza"]);
  admin = await criarUsuario(a, "Admin Sessoes", "administrador");
});

interface Aparelho {
  token: string;
  tokenRenovacao: string;
}

async function entrar(u: UsuarioTeste, rotulo: string, senha = SENHA_TESTE): Promise<Aparelho> {
  const r = await a.app.http.inject({
    method: "POST",
    url: "/auth/login",
    headers: { "user-agent": `navegador ${rotulo}` },
    payload: {
      email: u.email,
      senha,
      dispositivo: { plataforma: "android", rotulo, versaoApp: "2.0.0" },
    },
  });
  expect(r.statusCode).toBe(200);
  return { token: r.json().tokenAcesso, tokenRenovacao: r.json().tokenRenovacao };
}

const comToken = (token: string) => ({ authorization: `Bearer ${token}` });
const sessoes = async (token: string) =>
  (
    await a.app.http.inject({ method: "GET", url: "/eu/sessoes", headers: comToken(token) })
  ).json() as {
    id: string;
    rotulo: string | null;
    plataforma: string | null;
    atual: boolean;
  }[];
const eu = (token: string) =>
  a.app.http.inject({ method: "GET", url: "/auth/eu", headers: comToken(token) });

const renovar = (tokenRenovacao: string) =>
  a.app.http.inject({ method: "POST", url: "/auth/refresh", payload: { tokenRenovacao } });

describe("T24 sessoes e acessos", () => {
  it("o WebSocket que fecha enquanto o token e conferido nao fica registrado", async () => {
    const antes = a.app.hub.estatisticas().conexoes;
    const query = a.db.query.bind(a.db) as (...args: unknown[]) => unknown;
    // conferir o token fica lento, para o socket fechar no meio
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (a.db as any).query = async (...args: unknown[]) => {
      await new Promise((r) => setTimeout(r, 100));
      return query(...args);
    };
    try {
      const ws = await a.app.http.injectWS(`/ws?token=${agente.token}`);
      ws.terminate();
      await new Promise((r) => setTimeout(r, 400));
    } finally {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (a.db as any).query = query;
    }
    expect(a.app.hub.estatisticas().conexoes).toBe(antes);
  });

  it('a primeira mensagem do WebSocket e "conectado", ja com a conexao inscrita', async () => {
    // O app e o console buscam tudo de novo ao receber "conectado": se ela chegasse antes da
    // inscricao, um chamado criado no meio nao viria nem na busca nem por evento
    const antes = a.app.hub.estatisticas().conexoes;
    const query = a.db.query.bind(a.db) as (...args: unknown[]) => unknown;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (a.db as any).query = async (...args: unknown[]) => {
      await new Promise((r) => setTimeout(r, 100));
      return query(...args);
    };
    try {
      const ws = await a.app.http.injectWS(`/ws?token=${agente.token}`);
      const primeira = await new Promise<string>((r) =>
        ws.once("message", (m: Buffer) => r(m.toString())),
      );
      expect((JSON.parse(primeira) as { tipo: string }).tipo).toBe("conectado");
      expect(a.app.hub.estatisticas().conexoes).toBe(antes + 1);
      ws.terminate();
    } finally {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (a.db as any).query = query;
    }
  });

  it("se o banco falha no meio da renovacao, a sessao antiga continua valendo", async () => {
    const celular = await entrar(agente, "Moto G");
    // o INSERT da sessao nova falha depois que o UPDATE ja revogou a antiga
    await a.db.query(`CREATE FUNCTION teste_falhar_sessao() RETURNS trigger LANGUAGE plpgsql
                        AS $$ BEGIN RAISE EXCEPTION 'banco fora'; END $$`);
    await a.db.query(`CREATE TRIGGER falhar_sessao BEFORE INSERT ON sessoes
                        FOR EACH ROW EXECUTE FUNCTION teste_falhar_sessao()`);
    try {
      expect((await renovar(celular.tokenRenovacao)).statusCode).toBe(500);
    } finally {
      await a.db.query("DROP TRIGGER falhar_sessao ON sessoes");
      await a.db.query("DROP FUNCTION teste_falhar_sessao()");
    }
    const r = await renovar(celular.tokenRenovacao);
    expect(r.statusCode).toBe(200);
    expect((await eu(r.json().tokenAcesso)).statusCode).toBe(200);
  });

  it("cada aparelho e uma sessao, com rotulo, e a rotacao mantem a mesma sessao", async () => {
    const celular = await entrar(agente, "Moto G");
    const lista = await sessoes(celular.token);
    const minha = lista.find((s) => s.atual)!;
    expect(minha.rotulo).toBe("Moto G");
    expect(minha.plataforma).toBe("android");

    const renovada = await a.app.http.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { tokenRenovacao: celular.tokenRenovacao },
    });
    const depois = await sessoes(renovada.json().tokenAcesso);
    expect(depois.map((s) => s.id)).toEqual(lista.map((s) => s.id));
    expect(depois.find((s) => s.atual)!.id).toBe(minha.id);

    const r = await eu(celular.token);
    expect(r.json().sessaoId).toBe(minha.id);
    expect(r.json().permissoes).toContain("chamados.atender");
    expect(r.json().escopo.todas).toBe(false);
  });

  it("encerrar uma sessao derruba o token e o tempo real dela, e so dela", async () => {
    const celular = await entrar(agente, "Celular");
    const tablet = await entrar(agente, "Tablet");
    const idTablet = (await sessoes(tablet.token)).find((s) => s.atual)!.id;
    const wsTablet = ouvirTempoReal(a, agente.id, "agente", [], idTablet);
    const idCelular = (await sessoes(celular.token)).find((s) => s.atual)!.id;
    const wsCelular = ouvirTempoReal(a, agente.id, "agente", [], idCelular);

    const r = await a.app.http.inject({
      method: "DELETE",
      url: `/eu/sessoes/${idTablet}`,
      headers: comToken(celular.token),
    });
    expect(r.statusCode).toBe(204);
    expect((await eu(tablet.token)).statusCode).toBe(401);
    expect((await eu(celular.token)).statusCode).toBe(200);
    expect(wsTablet.fechada).toBe("sessao_encerrada");
    expect(wsCelular.fechada).toBeNull();
    const renovar = await a.app.http.inject({
      method: "POST",
      url: "/auth/refresh",
      payload: { tokenRenovacao: tablet.tokenRenovacao },
    });
    expect(renovar.statusCode).toBe(401);
    wsCelular.sair();
  });

  it("sair de todos os outros aparelhos mantem o atual", async () => {
    const um = await entrar(agente, "Um");
    const dois = await entrar(agente, "Dois");
    const r = await a.app.http.inject({
      method: "POST",
      url: "/eu/sessoes/encerrar-todas",
      headers: comToken(um.token),
      payload: { manterAtual: true },
    });
    // a sessao do criarUsuario e a "Dois"
    expect(r.json().encerradas).toBe(2);
    expect((await eu(um.token)).statusCode).toBe(200);
    expect((await eu(dois.token)).statusCode).toBe(401);
  });

  it("nao encerra a sessao de outra pessoa (404)", async () => {
    const doAdmin = (await sessoes(admin.token))[0]!.id;
    const r = await a.app.http.inject({
      method: "DELETE",
      url: `/eu/sessoes/${doAdmin}`,
      headers: auth(agente),
    });
    expect(r.statusCode).toBe(404);
    expect((await eu(admin.token)).statusCode).toBe(200);
  });

  it("o administrador ve e encerra sessoes, e isso vai para a auditoria", async () => {
    const celular = await entrar(agente, "Celular do agente");
    const lista = (
      await a.app.http.inject({
        method: "GET",
        url: "/admin/acessos/sessoes",
        headers: auth(admin),
      })
    ).json() as { id: string; rotulo: string | null; usuario: { nome: string } }[];
    const alvo = lista.find((s) => s.rotulo === "Celular do agente")!;
    expect(alvo.usuario.nome).toBe("Agente Sessoes");

    const r = await a.app.http.inject({
      method: "DELETE",
      url: `/admin/acessos/sessoes/${alvo.id}`,
      headers: auth(admin),
    });
    expect(r.statusCode).toBe(204);
    expect((await eu(celular.token)).statusCode).toBe(401);
    const { rows } = await a.db.query(
      "SELECT acao, recurso_id FROM auditoria_admin WHERE acao = 'sessao.encerrar'",
    );
    expect(rows).toEqual([{ acao: "sessao.encerrar", recurso_id: agente.id }]);
    const motivo = await a.db.query(
      "SELECT DISTINCT motivo_revogacao FROM sessoes WHERE familia_id = $1 AND revogada_por IS NOT NULL",
      [alvo.id],
    );
    expect(motivo.rows[0].motivo_revogacao).toBe("encerrada_pelo_admin");
  });

  it("registra as tentativas de login que falharam, por pessoa e por ip", async () => {
    for (let i = 0; i < 2; i++)
      await a.app.http.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: agente.email, senha: "errada" },
      });
    await a.app.http.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: "ninguem@teste.local", senha: "errada" },
    });

    const porUsuario = (
      await a.app.http.inject({
        method: "GET",
        url: "/admin/acessos/tentativas?agrupar=usuario",
        headers: auth(admin),
      })
    ).json() as {
      usuario: { nome: string } | null;
      email: string;
      total: number;
      porResultado: Record<string, number>;
    }[];
    const doAgente = porUsuario.find((t) => t.usuario?.nome === "Agente Sessoes")!;
    expect(doAgente.total).toBe(2);
    expect(doAgente.porResultado).toEqual({ senha_errada: 2 });
    expect(porUsuario.find((t) => t.email === "ninguem@teste.local")!.porResultado).toEqual({
      email_desconhecido: 1,
    });

    const porIp = (
      await a.app.http.inject({
        method: "GET",
        url: "/admin/acessos/tentativas?agrupar=ip",
        headers: auth(admin),
      })
    ).json() as { ip: string; total: number }[];
    expect(porIp[0]!.total).toBe(3);
  });

  it("acessos negados por area aparecem com quem, o que e o ip", async () => {
    const { chamadoId } = await a.app.chamados.receberChamado(chamado("ti"));
    const r = await a.app.http.inject({
      method: "GET",
      url: `/chamados/${chamadoId}`,
      headers: auth(agente),
    });
    expect(r.statusCode).toBe(404);
    const negados = (
      await a.app.http.inject({
        method: "GET",
        url: "/admin/acessos/negados",
        headers: auth(admin),
      })
    ).json() as {
      usuario: { nome: string };
      recurso: string;
      recursoId: string;
      ip: string | null;
    }[];
    expect(negados[0]).toMatchObject({
      usuario: { nome: "Agente Sessoes" },
      recurso: "chamado",
      recursoId: chamadoId,
    });
    expect(negados[0]!.ip).not.toBeNull();
  });
});
