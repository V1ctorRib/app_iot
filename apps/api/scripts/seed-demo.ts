// Dados de demonstracao para a plataforma nova (so no APP_ENV=local):
//  - um agente por area (dois na Limpeza e na Manutencao), lideres, gestor, administrador e o painel;
//  - 12 salas com andar e bloco, cada uma com a sua botoeira;
//  - 4 semanas de historico (chamados, turnos, transferencias, eventos das botoeiras), feitas para a
//    Analise e os achados mostrarem dados: a Manutencao sobrecarregada as tercas e quintas a tarde,
//    a Sala 03 pedindo limpeza demais, o pedido "cafe" sem rota e a botoeira da Sala 10 instavel;
//  - 3 chamados abertos agora, para o Agora e o painel.
// Com --vitrine (seed:vitrine), para apresentações e capturas de tela: mais pessoas e salas, o
// dobro e meio de chamados, o dia de hoje movimentado até agora, uma fila cheia, observações ao
// concluir, cadastros esperando aprovação, sessões por aparelho, tentativas de login, acessos
// negados, envios de push e ocorrências do sistema. Sem a opção, nada muda (o e2e usa o padrão).
// E deterministico (mesma semente) e pode rodar de novo: apaga o que ele mesmo criou antes.
//   pnpm --filter @botoeira/api seed:demo            -> senha padrao Demo@2026
//   pnpm --filter @botoeira/api seed:demo -- MinhaSenha
//   pnpm --filter @botoeira/api seed:vitrine
import { carregarConfig } from "../src/compartilhado/config.js";
import { criarPool } from "../src/compartilhado/db.js";
import { migrar } from "../src/compartilhado/migrar.js";
import { ServicoAchados } from "../src/modulos/achados/servico.js";
import { gerarHashSenha } from "../src/modulos/autenticacao/senhas.js";
import { ServicoConfiguracoes } from "../src/modulos/configuracoes/servico.js";

const config = carregarConfig();
if (config.APP_ENV !== "local") {
  console.error(`seed:demo so roda no APP_ENV=local (agora: ${config.APP_ENV}).`);
  process.exit(1);
}

const VITRINE = process.argv.includes("--vitrine");
const senha = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "Demo@2026";
const usuarios = [
  {
    nome: "Sérgio Segurança",
    email: "seguranca@demo.local",
    perfil: "agente",
    areas: ["seguranca"],
  },
  {
    nome: "Marta Manutenção",
    email: "manutencao@demo.local",
    perfil: "agente",
    areas: ["manutencao"],
  },
  {
    nome: "Mauro Manutenção",
    email: "manutencao2@demo.local",
    perfil: "agente",
    areas: ["manutencao"],
  },
  { nome: "Lúcia Limpeza", email: "limpeza@demo.local", perfil: "agente", areas: ["limpeza"] },
  { nome: "Luís Limpeza", email: "limpeza2@demo.local", perfil: "agente", areas: ["limpeza"] },
  { nome: "Tiago TI", email: "ti@demo.local", perfil: "agente", areas: ["ti"] },
  {
    nome: "Lara Líder Limpeza",
    email: "lider.limpeza@demo.local",
    perfil: "lider",
    areas: ["limpeza"],
  },
  {
    nome: "Miguel Líder Manutenção",
    email: "lider.manutencao@demo.local",
    perfil: "lider",
    areas: ["manutencao"],
  },
  {
    nome: "Glória Gestora",
    email: "gestor@demo.local",
    perfil: "gestor",
    areas: ["gestao", "triagem"],
  },
  { nome: "Alberto Administrador", email: "admin@demo.local", perfil: "administrador", areas: [] },
  { nome: "Painel da Recepção", email: "painel@demo.local", perfil: "painel", areas: [] },
];
if (VITRINE)
  usuarios.push(
    {
      nome: "Renata Ronda",
      email: "seguranca2@demo.local",
      perfil: "agente",
      areas: ["seguranca"],
    },
    { nome: "Bianca Brito", email: "limpeza3@demo.local", perfil: "agente", areas: ["limpeza"] },
    {
      nome: "Diego Duarte",
      email: "manutencao3@demo.local",
      perfil: "agente",
      areas: ["manutencao"],
    },
    { nome: "Carla Campos", email: "ti2@demo.local", perfil: "agente", areas: ["ti"] },
    { nome: "Vera Vasconcelos", email: "triagem@demo.local", perfil: "agente", areas: ["triagem"] },
    {
      nome: "Sandro Líder Segurança",
      email: "lider.seguranca@demo.local",
      perfil: "lider",
      areas: ["seguranca"],
    },
  );
/** Cadastros feitos pelo app que ainda esperam o líder da área (só na vitrine). */
const pendentes = VITRINE
  ? [
      { nome: "Paulo Prado", email: "paulo.prado@demo.local", area: "limpeza" },
      { nome: "Júlia Moraes", email: "julia.moraes@demo.local", area: "ti" },
    ]
  : [];

const salas = Array.from({ length: VITRINE ? 20 : 12 }, (_, i) => {
  const n = String(i + 1).padStart(2, "0");
  return {
    codigo: `sala-${n}`,
    nome: `Sala ${n}`,
    andar: i < 6 ? "Térreo" : i < 12 ? "1º andar" : "2º andar",
    bloco: i % 2 ? "B" : "A",
    capacidade: 20 + (i % 4) * 10,
  };
});

// ---- Gerador deterministico (mulberry32) ----
let semente = 42;
function aleatorio(): number {
  semente = (semente + 0x6d2b79f5) | 0;
  let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const entre = (min: number, max: number) => min + aleatorio() * (max - min);
const escolher = <T>(xs: readonly T[]): T => xs[Math.floor(aleatorio() * xs.length)]!;

/** Hora local de Sao Paulo (UTC-3, sem horario de verao) num dia relativo a hoje. */
const HOJE = new Date();
const hojeLocal = new Date(HOJE.getTime() - 3 * 3_600_000);
function local(diasAtras: number, hora: number, minuto = 0): Date {
  return new Date(
    Date.UTC(
      hojeLocal.getUTCFullYear(),
      hojeLocal.getUTCMonth(),
      hojeLocal.getUTCDate() - diasAtras,
      hora + 3,
      minuto,
    ),
  );
}
const diaDaSemana = (diasAtras: number) => {
  const d = local(diasAtras, 12).getUTCDay();
  return d === 0 ? 7 : d; // ISO: 1 = segunda
};

const PEDIDOS: Record<string, { pedido: string; descricao: string }[]> = {
  limpeza: [{ pedido: "limpeza", descricao: "Limpeza" }],
  manutencao: [
    { pedido: "manut_luz", descricao: "Manut.: iluminação" },
    { pedido: "manut_projetor", descricao: "Manut.: projetor/TV" },
    { pedido: "manut_porta", descricao: "Manut.: porta" },
  ],
  ti: [{ pedido: "ti", descricao: "Suporte de TI" }],
  seguranca: [
    { pedido: "ar_mais_frio", descricao: "Ar-cond.: mais frio" },
    { pedido: "apoio", descricao: "Apoio da segurança" },
  ],
};
/** O que o agente escreve ao concluir (só na vitrine), com o atalho que escolheu. */
const OBSERVACOES: Record<string, [string, string][]> = {
  limpeza: [
    ["Lixeiras trocadas e mesa limpa.", "resolvido no local"],
    ["Café derramado no carpete, limpo.", "resolvido no local"],
    ["Faltou saco de lixo grande, voltei depois.", "precisa de peça"],
    ["Sala já estava limpa quando cheguei.", "sem defeito"],
  ],
  manutencao: [
    ["Lâmpada queimada trocada.", "resolvido no local"],
    ["Cabo HDMI com mau contato, troquei.", "resolvido no local"],
    ["Projetor precisa de lâmpada nova, pedido aberto.", "precisa de peça"],
    ["Porta só estava travada, ajustei a mola.", "resolvido no local"],
  ],
  ti: [
    ["Notebook não pegava o Wi-Fi do Hub, reconfigurei.", "resolvido no local"],
    ["Roteador da sala reiniciado.", "resolvido no local"],
    ["Internet normal, era a VPN do visitante.", "sem defeito"],
  ],
  seguranca: [
    ["Ar ajustado para 22 °C.", "resolvido no local"],
    ["Visitante acompanhado até a recepção.", "resolvido no local"],
    ["Ar já estava no mínimo, avisei a Manutenção.", "precisa de peça"],
  ],
};
/** Chamados por hora util, por area. */
const RITMO: Record<string, number> = { limpeza: 0.9, manutencao: 0.5, ti: 0.5, seguranca: 0.35 };

const db = criarPool(config.DATABASE_URL);
await migrar(db);
const hash = await gerarHashSenha(senha);

// ---- Pessoas ----
const ids: Record<string, string> = {};
for (const u of usuarios) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO usuarios (nome, email, senha_hash, perfil, aprovacao)
     VALUES ($1, $2, $3, $4, 'aprovado')
     ON CONFLICT (email) DO UPDATE SET nome = EXCLUDED.nome, senha_hash = EXCLUDED.senha_hash,
                                       perfil = EXCLUDED.perfil, ativo = true, aprovacao = 'aprovado'
     RETURNING id`,
    // o painel nao entra com senha: o administrador gera o codigo de pareamento no console
    [u.nome, u.email, u.perfil === "painel" ? null : hash, u.perfil],
  );
  ids[u.email] = rows[0]!.id;
  await db.query("DELETE FROM usuario_areas WHERE usuario_id = $1", [rows[0]!.id]);
  await db.query(
    "INSERT INTO usuario_areas (usuario_id, area_id) SELECT $1, id FROM areas WHERE codigo = ANY($2)",
    [rows[0]!.id, u.areas],
  );
}
const agentesDa = (area: string) =>
  usuarios.filter((u) => u.perfil === "agente" && u.areas.includes(area)).map((u) => ids[u.email]!);
for (const p of pendentes)
  await db.query(
    `INSERT INTO usuarios (nome, email, senha_hash, perfil, aprovacao, area_solicitada_id, criado_em)
     VALUES ($1, $2, $3, 'agente', 'pendente', (SELECT id FROM areas WHERE codigo = $4),
             now() - interval '40 minutes')
     ON CONFLICT (email) DO UPDATE SET aprovacao = 'pendente', ativo = true,
            area_solicitada_id = EXCLUDED.area_solicitada_id`,
    [p.nome, p.email, hash, p.area],
  );

// ---- Salas e botoeiras ----
for (const s of salas) {
  await db.query(
    `INSERT INTO salas (codigo, nome, andar, bloco, capacidade, cadastrada_em)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (codigo) DO UPDATE SET nome = EXCLUDED.nome, andar = EXCLUDED.andar,
            bloco = EXCLUDED.bloco, capacidade = EXCLUDED.capacidade,
            cadastrada_em = COALESCE(salas.cadastrada_em, now())`,
    [s.codigo, s.nome, s.andar, s.bloco, s.capacidade],
  );
  await db.query(
    `INSERT INTO botoeiras (sala_id, status, ultimo_sinal_em, online_desde)
     SELECT id, 'online', now(), now() - interval '2 days' FROM salas WHERE codigo = $1
     ON CONFLICT (sala_id) DO NOTHING`,
    [s.codigo],
  );
}
const salaId = new Map(
  (await db.query<{ id: string; codigo: string }>("SELECT id, codigo FROM salas")).rows.map((r) => [
    r.codigo,
    r.id,
  ]),
);
const areaId = new Map(
  (await db.query<{ id: string; codigo: string }>("SELECT id, codigo FROM areas")).rows.map((r) => [
    r.codigo,
    r.id,
  ]),
);

// ---- Limpa o que uma rodada anterior criou ----
await db.query(
  "DELETE FROM push_envios WHERE chamado_id IN (SELECT id FROM chamados WHERE origem_id LIKE 'demo-%')",
);
await db.query("DELETE FROM chamados WHERE origem_id LIKE 'demo-%'");
await db.query("DELETE FROM turnos WHERE usuario_id = ANY($1::uuid[])", [Object.values(ids)]);
await db.query(
  "DELETE FROM botoeira_eventos WHERE sala_id = ANY($1::uuid[]) AND criado_em < now()",
  [[...salaId.values()]],
);

// ---- Turnos: dias uteis das 8h as 17h; na Manutencao, o Mauro so de manha ----
for (let d = 28; d >= 0; d--) {
  if (diaDaSemana(d) > 5) continue;
  // hoje: só se o expediente já começou; quem está no horário fica em serviço (turno aberto)
  if (d === 0 && local(0, 8) > HOJE) continue;
  for (const u of usuarios.filter((x) => x.perfil === "agente")) {
    const fimDoDia = local(d, u.email === "manutencao2@demo.local" ? 12 : 17);
    const fim = d === 0 && fimDoDia > HOJE ? null : fimDoDia;
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO turnos (usuario_id, inicio, fim, encerrado_por)
       VALUES ($1, $2, $3, CASE WHEN $3::timestamptz IS NULL THEN NULL ELSE 'proprio' END)
       RETURNING id`,
      [ids[u.email], local(d, 8), fim],
    );
    await db.query(
      "INSERT INTO turno_areas (turno_id, area_id) SELECT $1, area_id FROM usuario_areas WHERE usuario_id = $2",
      [rows[0]!.id, ids[u.email]],
    );
  }
}

// ---- Chamados ----
let seq = 0;
let total = 0;
async function chamado(c: {
  sala: string;
  area: string;
  pedido: string;
  descricao: string;
  recebido: Date;
  esperaMin: number | null;
  atendimentoMin?: number;
  cancelar?: boolean;
  prioridade?: "normal" | "alta";
  areasExtras?: string[];
  semRota?: boolean;
  transferidoDe?: string;
}) {
  const assumido =
    c.esperaMin === null || c.cancelar
      ? null
      : new Date(c.recebido.getTime() + c.esperaMin * 60_000);
  const concluido =
    assumido && c.atendimentoMin !== undefined
      ? new Date(assumido.getTime() + c.atendimentoMin * 60_000)
      : null;
  const cancelado = c.cancelar
    ? new Date(c.recebido.getTime() + (c.esperaMin ?? 10) * 60_000)
    : null;
  const status = cancelado
    ? "cancelado"
    : concluido
      ? "atendido"
      : assumido
        ? "a_caminho"
        : "aguardando";
  const meta = c.prioridade === "alta" || c.area === "seguranca" ? 300 : 600;
  const quem = assumido
    ? escolher(agentesDa(c.area).length ? agentesDa(c.area) : [ids["gestor@demo.local"]!])
    : null;
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO chamados (origem_id, sala_id, pedido, descricao, prioridade, area_principal_id, status,
                           tentativas, sem_rota, recebido_em, assumido_em, assumido_por, concluido_em,
                           cancelado_em, meta_resposta_seg, meta_atendimento_seg, atualizado_em)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NULL, now())
     RETURNING id`,
    [
      `demo-${++seq}`,
      salaId.get(c.sala),
      c.pedido,
      c.descricao,
      c.prioridade ?? "normal",
      areaId.get(c.area),
      status,
      aleatorio() < 0.05 ? 2 : 1,
      c.semRota ?? false,
      c.recebido,
      assumido,
      quem,
      concluido,
      cancelado,
      meta,
    ],
  );
  const id = rows[0]!.id;
  await db.query(
    "INSERT INTO chamado_areas (chamado_id, area_id) SELECT $1, id FROM areas WHERE codigo = ANY($2)",
    [id, [c.area, ...(c.areasExtras ?? [])]],
  );
  await db.query(
    "INSERT INTO chamado_eventos (chamado_id, tipo, detalhe, criado_em) VALUES ($1, 'criado', $2, $3)",
    [id, { tentativa: 1 }, c.recebido],
  );
  if (assumido)
    await db.query(
      "INSERT INTO chamado_eventos (chamado_id, tipo, usuario_id, criado_em) VALUES ($1, 'a_caminho', $2, $3)",
      [id, quem, assumido],
    );
  if (concluido)
    await db.query(
      "INSERT INTO chamado_eventos (chamado_id, tipo, usuario_id, criado_em) VALUES ($1, 'concluido', $2, $3)",
      [id, quem, concluido],
    );
  if (concluido && VITRINE && aleatorio() < 0.5) {
    const [obs, etiqueta] = escolher(OBSERVACOES[c.area] ?? OBSERVACOES.limpeza!);
    await db.query("UPDATE chamados SET observacao = $2, etiquetas = $3 WHERE id = $1", [
      id,
      obs,
      [etiqueta],
    ]);
  }
  if (cancelado)
    await db.query(
      "INSERT INTO chamado_eventos (chamado_id, tipo, criado_em) VALUES ($1, 'cancelado', $2)",
      [id, cancelado],
    );
  if (c.transferidoDe)
    await db.query(
      `INSERT INTO chamado_eventos (chamado_id, tipo, area_id, detalhe, criado_em)
       VALUES ($1, 'transferido', $2, $3, $4)`,
      [
        id,
        areaId.get(c.area),
        { de: [c.transferidoDe], para: c.area, mantidas: [] },
        new Date(c.recebido.getTime() + 2 * 60_000),
      ],
    );
  total++;
  return id;
}

for (let d = 28; d >= 0; d--) {
  const dia = diaDaSemana(d);
  const util = dia <= 5;
  for (let hora = 7; hora < 22; hora++) {
    // hoje, só o que já teve tempo de ser concluído (na vitrine, até meia hora atrás)
    if (d === 0 && VITRINE && local(0, hora) > new Date(HOJE.getTime() - 30 * 60_000)) break;
    if (d === 0 && !VITRINE && local(0, hora + 1) > new Date(HOJE.getTime() - 3_600_000)) break;
    for (const area of Object.keys(RITMO)) {
      const ritmo =
        (util ? RITMO[area]! : RITMO[area]! / 4) *
        (hora >= 8 && hora < 18 ? 1 : 0.2) *
        (VITRINE ? 2.5 : 1);
      // a Manutencao fica sobrecarregada as tercas e quintas a tarde, com uma pessoa so
      const pico = area === "manutencao" && (dia === 2 || dia === 4) && hora >= 14 && hora < 16;
      const n = pico
        ? VITRINE
          ? 6
          : 3
        : Math.floor(ritmo) + (aleatorio() < ritmo - Math.floor(ritmo) ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const p = escolher(PEDIDOS[area]!);
        // a Sala 03 pede limpeza muito mais que as outras
        const sala = area === "limpeza" && aleatorio() < 0.35 ? "sala-03" : escolher(salas).codigo;
        const espera = pico ? entre(14, 26) : aleatorio() < 0.1 ? entre(10, 22) : entre(1, 8);
        // a mesma ordem de sorteio de antes: o seed padrão continua igual
        const recebido = local(d, hora, Math.floor(entre(0, 59)));
        const atendimento = entre(4, 25);
        // na vitrine, hoje só entra o que já terminou
        if (recebido.getTime() + (espera + atendimento + 1) * 60_000 > HOJE.getTime()) continue;
        await chamado({
          sala,
          area,
          ...p,
          recebido,
          esperaMin: espera,
          atendimentoMin: atendimento,
          cancelar: espera > 12 && aleatorio() < 0.3,
        });
      }
    }
  }
  // uma emergencia por semana
  if (d % 7 === 3 && d > 0)
    await chamado({
      sala: escolher(salas).codigo,
      area: "seguranca",
      areasExtras: ["gestao"],
      pedido: "emergencia",
      descricao: "EMERGÊNCIA",
      prioridade: "alta",
      recebido: local(d, 15, 12),
      esperaMin: entre(1, 3),
      atendimentoMin: entre(8, 20),
    });
}
// o pedido "cafe" chega sem rota e sempre vai parar na Limpeza
for (const d of [20, 13, 6, 2])
  await chamado({
    sala: "sala-07",
    area: "limpeza",
    pedido: "cafe",
    descricao: "Café",
    recebido: local(d, 9, 40),
    esperaMin: 9,
    atendimentoMin: 6,
    semRota: true,
    transferidoDe: "triagem",
  });
// o ar-condicionado vai para a Seguranca, mas quem resolve e a Manutencao
for (const d of [24, 19, 16, 12, 9, 5])
  await chamado({
    sala: escolher(salas).codigo,
    area: "manutencao",
    pedido: "ar_mais_frio",
    descricao: "Ar-cond.: mais frio",
    recebido: local(d, 11, 5),
    esperaMin: 7,
    atendimentoMin: 15,
    transferidoDe: "seguranca",
  });

// ---- Botoeiras: a da Sala 10 cai e volta varias vezes na semana ----
for (const d of [6, 5, 4, 3, 2]) {
  const sala = salaId.get("sala-10");
  await db.query(
    `INSERT INTO botoeira_eventos (sala_id, tipo, retido, criado_em) VALUES
       ($1, 'offline', false, $2), ($1, 'online', false, $3)`,
    [sala, local(d, 10), local(d, 10, 40)],
  );
}

// ---- Agora: dois esperando e um a caminho ----
await chamado({
  sala: "sala-04",
  area: "limpeza",
  pedido: "limpeza",
  descricao: "Limpeza",
  recebido: new Date(Date.now() - 3 * 60_000),
  esperaMin: null,
});
await chamado({
  sala: "sala-08",
  area: "ti",
  pedido: "ti",
  descricao: "Suporte de TI",
  recebido: new Date(Date.now() - 12 * 60_000),
  esperaMin: null,
});
await chamado({
  sala: "sala-11",
  area: "manutencao",
  pedido: "manut_luz",
  descricao: "Manut.: iluminação",
  recebido: new Date(Date.now() - 9 * 60_000),
  esperaMin: 4,
});

if (VITRINE) await vitrine();

/** O resto da vitrine: a fila cheia agora e o rastro de uso que as telas de administração mostram. */
async function vitrine() {
  const agora = Date.now();
  const atras = (min: number) => new Date(agora - min * 60_000);
  // ---- Agora: mais gente esperando (duas acima da meta) e mais equipes a caminho ----
  const fila: [string, string, string, string, number, number | null][] = [
    ["sala-15", "limpeza", "limpeza", "Limpeza", 2, null],
    ["sala-09", "seguranca", "ar_mais_frio", "Ar-cond.: mais frio", 7, null],
    ["sala-17", "ti", "ti", "Suporte de TI", 4, null],
    ["sala-02", "manutencao", "manut_projetor", "Manut.: projetor/TV", 15, null],
    ["sala-12", "limpeza", "limpeza", "Limpeza", 1, null],
    ["sala-14", "limpeza", "limpeza", "Limpeza", 8, 2],
    ["sala-18", "ti", "ti", "Suporte de TI", 11, 3],
    ["sala-06", "seguranca", "apoio", "Apoio da segurança", 4, 1],
    ["sala-20", "manutencao", "manut_luz", "Manut.: iluminação", 16, 6],
  ];
  for (const [sala, area, pedido, descricao, ha, espera] of fila)
    await chamado({ sala, area, pedido, descricao, recebido: atras(ha), esperaMin: espera });

  // ---- Sessões por aparelho e último acesso ----
  await db.query("DELETE FROM sessoes WHERE agente_usuario = 'seed-vitrine'");
  const APARELHOS = ["Moto G54", "Galaxy A15", "Redmi Note 13", "Galaxy A35", "Moto E14"];
  let ip = 10;
  for (const u of usuarios.filter((x) => x.perfil !== "painel")) {
    const noCelular = u.perfil === "agente" || u.perfil === "lider";
    const sessoes: [string, string][] = [
      ...(noCelular ? [["android", escolher(APARELHOS)] as [string, string]] : []),
      ...(u.perfil !== "agente" ? [["web", "Navegador · notebook"] as [string, string]] : []),
    ];
    for (const [plataforma, rotulo] of sessoes)
      await db.query(
        `INSERT INTO sessoes (usuario_id, token_hash, expira_em, familia_id, iniciada_em, criado_em,
                              plataforma, rotulo, versao_app, ip, agente_usuario)
         VALUES ($1, md5(random()::text) || md5(random()::text), now() + interval '20 days',
                 gen_random_uuid(), $2, $3, $4, $5, '2.0.0', $6, 'seed-vitrine')`,
        [
          ids[u.email],
          atras(entre(60, 60 * 24 * 6)),
          atras(entre(1, 50)),
          plataforma,
          rotulo,
          `10.20.0.${ip++}`,
        ],
      );
    await db.query("UPDATE usuarios SET ultimo_acesso_em = $2 WHERE id = $1", [
      ids[u.email],
      atras(entre(1, noCelular ? 40 : 300)),
    ]);
  }

  // ---- Senhas erradas e acessos negados ----
  await db.query("DELETE FROM tentativas_login WHERE ip << '10.99.0.0/16'::inet");
  await db.query("DELETE FROM auditoria_acessos WHERE ip << '10.99.0.0/16'::inet");
  const tentativas: [string, string, number][] = [
    ["limpeza2@demo.local", "senha_errada", 30],
    ["limpeza2@demo.local", "senha_errada", 29],
    ["ti@demo.local", "senha_errada", 60 * 5],
    ["gestor@demo.local", "senha_errada", 60 * 26],
    ["joao.silva@hubgoias.com.br", "email_desconhecido", 60 * 3],
    ["recepcao@hubgoias.com.br", "email_desconhecido", 60 * 50],
    ["manutencao3@demo.local", "senha_errada", 60 * 72],
    ["manutencao3@demo.local", "senha_errada", 60 * 72 - 1],
    ["manutencao3@demo.local", "bloqueado", 60 * 72 - 2],
  ];
  for (const [email, resultado, ha] of tentativas)
    await db.query(
      `INSERT INTO tentativas_login (criado_em, email, usuario_id, ip, resultado)
       VALUES ($1, $2, (SELECT id FROM usuarios WHERE email = $2), $3, $4)`,
      [atras(ha), email, `10.99.1.${Math.floor(entre(2, 250))}`, resultado],
    );
  // agentes abrindo um chamado de outra área por um link antigo: o servidor responde 404
  const negados: [string, string, number][] = [
    ["limpeza2@demo.local", "ti", 45],
    ["ti@demo.local", "manutencao", 60 * 7],
    ["manutencao@demo.local", "seguranca", 60 * 30],
  ];
  for (const [email, area, ha] of negados)
    await db.query(
      `INSERT INTO auditoria_acessos (usuario_id, acao, recurso, recurso_id, ip, criado_em)
       SELECT $1, 'ver', 'chamado', c.id::text, $3, $4 FROM chamados c
        WHERE c.area_principal_id = (SELECT id FROM areas WHERE codigo = $2)
          AND c.origem_id LIKE 'demo-%' ORDER BY c.recebido_em DESC LIMIT 1`,
      [ids[email], area, `10.99.2.${Math.floor(entre(2, 250))}`, atras(ha)],
    );

  // ---- Envios de push da última semana e ocorrências do sistema ----
  await db.query(
    `INSERT INTO push_envios (criado_em, motivo, chamado_id, tokens, falhas, invalidos, latencia_ms)
     SELECT c.recebido_em + interval '1 second',
            CASE WHEN c.pedido = 'emergencia' THEN 'emergencia' ELSE 'chamado' END, c.id,
            1 + (abs(hashtext(c.id::text)) % 3),
            CASE WHEN abs(hashtext(c.id::text)) % 40 = 0 THEN 1 ELSE 0 END,
            CASE WHEN abs(hashtext(c.id::text)) % 90 = 0 THEN 1 ELSE 0 END,
            250 + abs(hashtext(c.origem_id)) % 900
       FROM chamados c
      WHERE c.origem_id LIKE 'demo-%' AND c.recebido_em > now() - interval '7 days'`,
  );
  await db.query("DELETE FROM eventos_sistema WHERE dados->>'seed' = 'vitrine'");
  for (const [tipo, ha] of [
    ["backend_iniciado", 60 * 24 * 3],
    ["broker_desconectado", 60 * 26],
    ["broker_conectado", 60 * 26 - 2],
  ] as const)
    await db.query("INSERT INTO eventos_sistema (tipo, criado_em, dados) VALUES ($1, $2, $3)", [
      tipo,
      atras(ha),
      { seed: "vitrine" },
    ]);
}

// ---- Achados sobre o historico novo ----
const achados = await new ServicoAchados(
  db,
  new ServicoConfiguracoes(db),
  config.FUSO_HORARIO,
).rodar("completo", new Date());

for (const u of usuarios)
  console.log(`  ${u.email.padEnd(30)} ${u.perfil.padEnd(14)} ${u.areas.join(", ")}`);
console.log(`\n${salas.length} salas, ${total} chamados em 4 semanas.`);
console.log(
  "Achados:",
  Object.entries(achados)
    .map(([tipo, r]) => `${tipo} ${r.abertos + r.atualizados}`)
    .join(", "),
);
console.log(
  `\nSenha de todos: ${senha}. O painel entra pelo código que o administrador gera no console.`,
);
await db.end();
