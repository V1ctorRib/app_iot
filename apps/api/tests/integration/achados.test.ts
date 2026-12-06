// T38a a T38g: uma por regra de achado. Cada uma prova o limite minimo (abaixo dele nao ha frase),
// a frase exata, que rodar de novo atualiza o mesmo achado e que ele fecha quando o caso some.
// No fim, o isolamento por area (T22): achado de outra area responde 404 com auditoria.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  auth,
  criarAmbiente,
  criarUsuario,
  limpar,
  type Ambiente,
  type UsuarioTeste,
} from "../ambiente.js";
import { inserirChamado, inserirTurno, local } from "../fixtures/historico.js";

let a: Ambiente;
let gestor: UsuarioTeste;
let agente: UsuarioTeste;
let agente2: UsuarioTeste;
beforeAll(async () => {
  a = await criarAmbiente();
});
afterAll(async () => {
  await a.app.http.close();
  await a.db.end();
});
beforeEach(async () => {
  await limpar(a);
  gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
  agente = await criarUsuario(a, "Rui Limpeza", "agente", ["limpeza"]);
  agente2 = await criarUsuario(a, "Ana Limpeza", "agente", ["limpeza"]);
});

/** Segunda, 30/11, meio-dia (hora local). */
const AGORA = local(30, 12);

const rodar = async (agora = AGORA) => {
  const r = await a.app.agendador.executar("achados.completo", agora);
  expect(r).toMatchObject({ executou: true, ok: true });
  return r;
};
interface Achado {
  id: string;
  tipo: string;
  texto: string;
  sugestao: string | null;
  chamadoIds: string[];
  atualizadoEm: string;
  fechadoEm: string | null;
}
const achados = async (tipo: string, u = gestor, estado = "abertos"): Promise<Achado[]> =>
  (
    await a.app.http.inject({
      method: "GET",
      url: `/analise/achados?estado=${estado}`,
      headers: auth(u),
    })
  )
    .json()
    .filter((x: Achado) => x.tipo === tipo);
const novaSala = async (codigo: string, nome: string) => {
  await a.db.query("INSERT INTO salas (codigo, nome) VALUES ($1, $2)", [codigo, nome]);
  await a.db.query("INSERT INTO botoeiras (sala_id) SELECT id FROM salas WHERE codigo = $1", [
    codigo,
  ]);
};

describe("T38a capacidade", () => {
  /** N chamados numa terca as 14h, cada um esperando `espera` min, com `pessoas` em servico. */
  async function terca(dia: number, n: number, espera: number, pessoas: UsuarioTeste[]) {
    for (const p of pessoas) await inserirTurno(a, p.id, local(dia, 13), local(dia, 17));
    const ids = [];
    for (let i = 0; i < n; i++)
      ids.push(
        await inserirChamado(a, {
          pedido: "limpeza",
          areas: ["limpeza"],
          recebido: local(dia, 14, i * 10),
          assumidoApos: espera,
          concluidoApos: 5,
        }),
      );
    return ids;
  }

  it("abaixo de 10 chamados na faixa nao ha achado", async () => {
    await terca(17, 5, 18, [agente]);
    await terca(24, 4, 18, [agente]);
    await rodar();
    expect(await achados("capacidade")).toEqual([]);
  });

  it("frase exata, atualiza o mesmo achado e fecha quando o caso some", async () => {
    const ids = [...(await terca(17, 5, 18, [agente])), ...(await terca(24, 5, 18, [agente]))];
    await rodar();
    const [achado] = await achados("capacidade");
    expect(achado).toMatchObject({
      texto:
        "Limpeza, terças das 14h às 16h: espera mediana de 18 min, quase 2× a meta, com 1 pessoa em serviço.",
      sugestao: null,
    });
    expect([...achado!.chamadoIds].sort()).toEqual([...ids].sort());

    await terca(24, 1, 30, []); // um chamado a mais: a mesma chave, outro numero
    await rodar(local(30, 13));
    const [depois] = await achados("capacidade");
    expect(depois!.id).toBe(achado!.id);
    expect(depois!.chamadoIds).toHaveLength(11);
    expect(depois!.atualizadoEm).not.toBe(achado!.atualizadoEm);

    await a.db.query("DELETE FROM chamados");
    await rodar(local(30, 14));
    expect(await achados("capacidade")).toEqual([]);
    const [fechado] = await achados("capacidade", gestor, "fechados");
    expect(fechado).toMatchObject({ id: achado!.id, fechadoEm: local(30, 14).toISOString() });
  });

  it("sugere com o mesmo horario nos dias com mais gente (3 de cada lado)", async () => {
    await terca(17, 5, 18, [agente]);
    await terca(24, 5, 18, [agente]);
    await terca(10, 4, 6, [agente, agente2]);
    await rodar();
    const [achado] = await achados("capacidade");
    expect(achado!.sugestao).toBe(
      "Nos dias com 2 pessoas em serviço nesse horário, a espera mediana foi de 6 min.",
    );
  });
});

describe("T38b reincidencia", () => {
  async function pedidos(sala: string, horarios: [number, number][]) {
    for (const [dia, hora] of horarios)
      await inserirChamado(a, {
        pedido: "limpeza",
        descricao: "Limpeza",
        areas: ["limpeza"],
        sala,
        recebido: local(dia, hora),
      });
  }

  it("so com o triplo da segunda colocada e 5 pedidos; frase com os repetidos em 24 h", async () => {
    await novaSala("sala-05", "Sala 05");
    await pedidos("sala-03", [
      [24, 10],
      [24, 15],
      [26, 9],
      [27, 10],
    ]);
    await pedidos("sala-05", [
      [25, 10],
      [28, 10],
    ]);
    await rodar();
    expect(await achados("reincidencia")).toEqual([]); // 4 pedidos: abaixo do minimo

    await pedidos("sala-03", [
      [28, 11],
      [29, 12],
    ]);
    await rodar();
    const [achado] = await achados("reincidencia");
    expect(achado!.texto).toBe(
      "Sala 03: 6 pedidos de limpeza em 7 dias, o triplo da segunda colocada (Sala 05, com 2). " +
        "Um deles veio menos de 24 h depois do anterior.",
    );
    expect(achado!.chamadoIds).toHaveLength(6);

    await rodar(local(30, 13));
    expect((await achados("reincidencia"))[0]!.id).toBe(achado!.id);

    await pedidos("sala-05", [
      [29, 11],
      [29, 12],
    ]); // 6 contra 4: menos que o dobro, o caso some
    await rodar(local(30, 14));
    expect(await achados("reincidencia")).toEqual([]);
  });
});

describe("T38c rota faltando", () => {
  it("3 pedidos sem rota que sempre foram para a mesma area; fecha quando a rota e criada", async () => {
    const semRota = (dia: number, area = "manutencao") =>
      inserirChamado(a, { pedido: "cafe", areas: [area], semRota: true, recebido: local(dia, 9) });
    await semRota(20);
    await semRota(21);
    await rodar();
    expect(await achados("rota_faltando")).toEqual([]);

    await semRota(22);
    await rodar();
    const [achado] = await achados("rota_faltando");
    expect(achado).toMatchObject({
      texto:
        'O pedido "cafe" chegou sem rota 3 vezes e sempre foi transferido para Manutenção: falta a rota de cafe.',
      sugestao: 'Criar a rota "cafe" para Manutenção.',
    });

    await a.db.query(
      "INSERT INTO rotas (padrao, area_id) SELECT 'cafe', id FROM areas WHERE codigo = 'manutencao'",
    );
    try {
      await rodar(local(30, 13));
      expect(await achados("rota_faltando")).toEqual([]);
    } finally {
      await a.db.query("DELETE FROM rotas WHERE padrao = 'cafe'");
    }
  });

  it("se um deles foi para outra area, nao ha achado", async () => {
    for (const [dia, area] of [
      [20, "manutencao"],
      [21, "manutencao"],
      [22, "ti"],
    ] as const)
      await inserirChamado(a, {
        pedido: "cafe",
        areas: [area],
        semRota: true,
        recebido: local(dia, 9),
      });
    await rodar();
    expect(await achados("rota_faltando")).toEqual([]);
  });
});

describe("T38d transferencia", () => {
  async function transferir(n: number, de: string, para: string) {
    for (let i = 0; i < n; i++) {
      const id = await inserirChamado(a, { pedido: "x", areas: [para], recebido: local(20, 9, i) });
      await a.db.query(
        `INSERT INTO chamado_eventos (chamado_id, tipo, area_id, detalhe, criado_em)
         SELECT $1, 'transferido', id, jsonb_build_object('de', jsonb_build_array($2::text), 'para', $3::text), $4
           FROM areas WHERE codigo = $3`,
        [id, de, para, local(20, 9, i + 1)],
      );
    }
  }

  it("um par com 40% ou mais de 5 transferencias", async () => {
    await transferir(3, "triagem", "manutencao");
    await transferir(1, "limpeza", "ti");
    await rodar();
    expect(await achados("transferencia")).toEqual([]); // 4 no total

    await transferir(1, "triagem", "manutencao");
    await rodar();
    const lista = await achados("transferencia");
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      texto: "8 em cada 10 transferências saem da Triagem para a Manutenção (4 de 5 em 4 semanas).",
      sugestao: "Os pedidos que chegam sem rota podem ter uma rota direta: veja quais são.",
    });
    expect(lista[0]!.chamadoIds).toHaveLength(4);

    // cinco semanas depois as transferencias saem da janela: fecha
    await rodar(new Date(AGORA.getTime() + 35 * 86_400_000));
    expect(await achados("transferencia")).toEqual([]);
  });
});

describe("T38e desistencia", () => {
  async function faixa(cancelados: number, assumidos: number) {
    for (let i = 0; i < cancelados; i++)
      await inserirChamado(a, {
        pedido: "limpeza",
        areas: ["limpeza"],
        recebido: local(20, 8 + i),
        canceladoApos: 15,
      });
    for (let i = 0; i < assumidos; i++)
      await inserirChamado(a, {
        pedido: "limpeza",
        areas: ["limpeza"],
        recebido: local(21, 8 + i),
        assumidoApos: 12,
        concluidoApos: 5,
      });
  }

  it("abaixo de 10 chamados na faixa, ou com 20% exatos, nao ha achado", async () => {
    await faixa(3, 6);
    await rodar();
    expect(await achados("desistencia")).toEqual([]);
    await limpar(a);
    gestor = await criarUsuario(a, "Gil Gestor", "gestor", ["gestao"]);
    await faixa(2, 8);
    await rodar();
    expect(await achados("desistencia")).toEqual([]);
  });

  it("frase exata com a proporcao", async () => {
    await faixa(3, 7);
    await rodar();
    const [achado] = await achados("desistencia");
    expect(achado!.texto).toBe(
      "Limpeza: com espera de 10 a 20 min, 3 em cada 10 salas desistem (3 de 10 chamados em 4 semanas).",
    );
    expect(achado!.chamadoIds).toHaveLength(3);
  });
});

describe("T38f ninguem em servico", () => {
  const noite = async (dias: number[]) => {
    for (const dia of dias)
      await inserirChamado(a, {
        pedido: "limpeza",
        areas: ["limpeza"],
        recebido: local(dia, 22, 10),
      });
  };

  it("so para areas que usam turno, com 3 chamados na semana; fecha quando alguem cobre", async () => {
    await noite([25, 26, 27]);
    await rodar();
    expect(await achados("ninguem_em_servico")).toEqual([]); // a Limpeza nao usa turno

    await inserirTurno(a, agente.id, local(20, 8), local(20, 12));
    await rodar();
    const [achado] = await achados("ninguem_em_servico");
    expect(achado!.texto).toBe(
      "Limpeza: 3 chamados chegaram sem ninguém em serviço nos últimos 7 dias. A maioria das 22h à meia-noite.",
    );

    await inserirTurno(a, agente.id, local(27, 21), local(27, 23));
    await rodar(local(30, 13));
    expect(await achados("ninguem_em_servico")).toEqual([]); // sobraram 2
  });
});

describe("T38g botoeira instavel", () => {
  const evento = (sala: string, tipo: "online" | "offline", em: Date) =>
    a.db.query(
      `INSERT INTO botoeira_eventos (sala_id, tipo, retido, criado_em)
       SELECT id, $2, false, $3 FROM salas WHERE codigo = $1`,
      [sala, tipo, em],
    );

  it("3 reinicios na semana, acima das outras; com o tempo offline na mesma frase", async () => {
    await novaSala("sala-05", "Sala 05");
    await evento("sala-03", "online", local(25, 9));
    await evento("sala-03", "online", local(26, 9));
    await rodar();
    expect(await achados("botoeira_instavel")).toEqual([]);

    await evento("sala-03", "online", local(27, 9));
    await rodar();
    const [achado] = await achados("botoeira_instavel");
    expect(achado!.texto).toBe("A botoeira da Sala 03 reiniciou 3 vezes na semana.");
    expect(achado!.sugestao).toBe("Verifique o Wi-Fi e a tomada da Sala 03.");

    await evento("sala-03", "offline", local(28, 10));
    await evento("sala-03", "online", local(28, 11, 30));
    await rodar(local(30, 13));
    const [depois] = await achados("botoeira_instavel");
    expect(depois!.id).toBe(achado!.id);
    expect(depois!.texto).toBe(
      "A botoeira da Sala 03 reiniciou 4 vezes e ficou 1 h 30 offline na semana.",
    );
  });
});

describe("T22 achados no escopo", () => {
  it("o lider de outra area nao ve o achado: lista filtrada, detalhe 404 com auditoria", async () => {
    const liderTi = await criarUsuario(a, "Tito Ti", "lider", ["ti"]);
    const liderLimpeza = await criarUsuario(a, "Lia Limpeza", "lider", ["limpeza"]);
    await inserirTurno(a, agente.id, local(20, 8), local(20, 12));
    for (const dia of [25, 26, 27])
      await inserirChamado(a, { pedido: "limpeza", areas: ["limpeza"], recebido: local(dia, 22) });
    await rodar();

    const [achado] = await achados("ninguem_em_servico", liderLimpeza);
    expect(achado).toBeDefined();
    expect(await achados("ninguem_em_servico", liderTi)).toEqual([]);
    const detalhe = (u: UsuarioTeste) =>
      a.app.http.inject({ method: "GET", url: `/analise/achados/${achado!.id}`, headers: auth(u) });
    const r = await detalhe(liderLimpeza);
    expect(r.statusCode).toBe(200);
    expect(r.json().chamados).toHaveLength(3);
    expect((await detalhe(liderTi)).statusCode).toBe(404);
    const { rows } = await a.db.query(
      "SELECT recurso, recurso_id FROM auditoria_acessos WHERE usuario_id = $1",
      [liderTi.id],
    );
    expect(rows).toEqual([{ recurso: "achado", recurso_id: achado!.id }]);
    const limpeza = (await a.db.query("SELECT id FROM areas WHERE codigo = 'limpeza'")).rows[0].id;
    const filtro = await a.app.http.inject({
      method: "GET",
      url: `/analise/achados?areaIds=${limpeza}`,
      headers: auth(liderTi),
    });
    expect(filtro.statusCode).toBe(404);
  });
});
