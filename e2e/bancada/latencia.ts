// Medição de latência em bancada: quanto tempo o servidor e o broker levam para levar o chamado da
// botoeira até o agente e devolver o "a caminho" à botoeira. O script faz o papel da botoeira
// (publica no broker o JSON do firmware) e o do agente (WebSocket e REST), num processo só: um
// relógio mede tudo, sem diferença entre relógios.
//
//   ida:   publicação em <raiz>/chamados -> chamado.novo no WebSocket do agente da Limpeza
//   volta: POST /chamados/:id/a-caminho  -> "a_caminho" em <raiz>/<sala>/resposta
//
// Não mede o Wi-Fi, o ESP32 real, o broker remoto nem o push (Expo, FCM e aparelho).
//
// Fases (FASES, separadas por vírgula; padrão "sequencial,carga", a medição principal):
//   sequencial        N chamados de uma sala, um de cada vez (os AQUECIMENTO primeiros saem da estatística)
//   carga             12 salas ao mesmo tempo, RODADAS_CARGA rodadas
//   brokerSequencial  só o broker: publicação -> assinatura de outro cliente, sem o servidor (o piso)
//   brokerCarga       idem, 12 salas ao mesmo tempo
//   reenvio           como a carga, mas cada chamado sai 3 vezes seguidas com QoS 0 e o mesmo id
//                     (tentativas 1, 2 e 3), como a botoeira que não ouviu a resposta
//   semIdEstavel      idem, mas cada tentativa com um id novo: o que aconteceria sem o id estável.
//                     Deixa chamados abertos: rode por último.
//
// Antes: pnpm infra:up && pnpm e2e:broker && pnpm build, e a API do teste no ar:
//   pnpm --filter @botoeira/e2e exec tsx servidor.ts          (recria botoeira_e2e_teste e sobe na 3100)
// Depois, em outro terminal:
//   pnpm --filter @botoeira/e2e bancada -- --saida ../resultados/latencia.json
// Variáveis: N (200), AQUECIMENTO (10), RODADAS_CARGA (10), E2E_PORTA (3100), E2E_MQTT_URL.
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import mqtt from "mqtt";
import pg from "pg";
import { URL_BANCO } from "../apoio/banco.js";
import { RAIZ } from "../apoio/botoeira.js";

const PORTA = Number(process.env.E2E_PORTA ?? 3100);
const URL_API = `http://127.0.0.1:${PORTA}`;
const URL_BROKER = process.env.E2E_MQTT_URL ?? "mqtt://127.0.0.1:18830";
const N = Number(process.env.N ?? 200);
const AQUECIMENTO = Number(process.env.AQUECIMENTO ?? 10);
const RODADAS_CARGA = Number(process.env.RODADAS_CARGA ?? 10);
const SALAS_CARGA = Array.from({ length: 12 }, (_, i) => `sala-${String(i + 1).padStart(2, "0")}`);
const ESPERA_MS = 15_000;
const FASES = (process.env.FASES ?? "sequencial,carga").split(",").map((f) => f.trim());
const AGENTE = { email: "limpeza@demo.local", senha: process.env.SENHA_DEMO ?? "Demo@2026" };

const iSaida = process.argv.indexOf("--saida");
const SAIDA = resolve(
  iSaida > 0 ? process.argv[iSaida + 1]! : `latencia-${new Date().toISOString().slice(0, 10)}.json`,
);

type Fase =
  "sequencial" | "carga" | "brokerSequencial" | "brokerCarga" | "reenvio" | "semIdEstavel";

interface Amostra {
  fase: Fase;
  rodada: number;
  sala: string;
  origemId: string;
  idaMs: number | null;
  voltaMs: number | null;
  erro?: string;
}

/** Espera uma condição que outro evento resolve, com prazo. */
function esperar<T>(registrar: (ok: (v: T) => void) => void, oQue: string): Promise<T> {
  return new Promise((ok, falha) => {
    const t = setTimeout(() => falha(new Error(`sem ${oQue} em ${ESPERA_MS} ms`)), ESPERA_MS);
    registrar((v) => {
      clearTimeout(t);
      ok(v);
    });
  });
}

async function api<T>(
  metodo: string,
  caminho: string,
  token?: string,
  corpo?: unknown,
): Promise<T> {
  const r = await fetch(`${URL_API}${caminho}`, {
    method: metodo,
    headers: {
      ...(corpo === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

// ---- agente: login e WebSocket ----
const { tokenAcesso } = await api<{ tokenAcesso: string }>("POST", "/auth/login", undefined, {
  email: AGENTE.email,
  senha: AGENTE.senha,
});

/** origemId -> quem espera o chamado.novo; e quantas vezes cada um chegou (duplicação). */
const esperandoNovo = new Map<string, (v: { t: number; chamadoId: string }) => void>();
const vezesNovo = new Map<string, number>();
const ws = new WebSocket(`ws://127.0.0.1:${PORTA}/ws?token=${encodeURIComponent(tokenAcesso)}`);
await esperar<void>((ok) => {
  ws.addEventListener("message", function primeiro(ev) {
    if (JSON.parse(String(ev.data)).tipo === "conectado") {
      ws.removeEventListener("message", primeiro);
      ok();
    }
  });
}, "conexão do WebSocket");
ws.addEventListener("message", (ev) => {
  const t = performance.now();
  const msg = JSON.parse(String(ev.data)) as {
    tipo: string;
    dados: { id: string; origemId?: string };
  };
  if (msg.tipo !== "chamado.novo" || !msg.dados.origemId) return;
  const o = msg.dados.origemId;
  vezesNovo.set(o, (vezesNovo.get(o) ?? 0) + 1);
  esperandoNovo.get(o)?.({ t, chamadoId: msg.dados.id });
  esperandoNovo.delete(o);
});

// ---- botoeira: broker ----
/** sala -> quem espera a próxima resposta dela ("a_caminho" ou "concluido"). */
const esperandoResposta = new Map<string, { texto: string; ok: (t: number) => void }>();
const cliente = await mqtt.connectAsync(URL_BROKER, { connectTimeout: 10_000 });
await cliente.subscribeAsync(`${RAIZ}/+/resposta`, { qos: 1 });
cliente.on("message", (topico, corpo) => {
  const t = performance.now();
  const sala = topico.slice(RAIZ.length + 1).split("/")[0]!;
  const e = esperandoResposta.get(sala);
  if (e && e.texto === corpo.toString()) {
    esperandoResposta.delete(sala);
    e.ok(t);
  }
});
for (const sala of SALAS_CARGA)
  await cliente.publishAsync(`${RAIZ}/${sala}/status`, "online", { qos: 1, retain: true });

// ---- só o broker: um segundo cliente assina o eco, fora da raiz que o servidor assina ----
const esperandoEco = new Map<string, (t: number) => void>();
const eco = await mqtt.connectAsync(URL_BROKER, { connectTimeout: 10_000 });
await eco.subscribeAsync("bancada-eco/+", { qos: 1 });
eco.on("message", (_topico, corpo) => {
  const t = performance.now();
  const id = (JSON.parse(corpo.toString()) as { id: string }).id;
  esperandoEco.get(id)?.(t);
  esperandoEco.delete(id);
});

const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const corpoChamado = (id: string, sala: string, tentativa = 1) => ({
  tipo: "chamado",
  id,
  sala,
  nome: sala.replace("sala-", "Sala "),
  pedido: "limpeza",
  descricao: "Limpeza da sala",
  prioridade: "normal",
  hora: new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" }),
  tentativa,
});

const resposta = (sala: string, texto: string) =>
  esperar<number>((ok) => esperandoResposta.set(sala, { texto, ok }), `"${texto}" na ${sala}`);

/** Um chamado inteiro: publica, espera o agente ver, "A caminho", espera a botoeira, conclui. */
async function ciclo(
  fase: Amostra["fase"],
  rodada: number,
  sala: string,
  i: number,
): Promise<Amostra> {
  const origemId = `${sala}-bancada-${fase}-${rodada}-${i}-${Date.now()}`;
  const a: Amostra = { fase, rodada, sala, origemId, idaMs: null, voltaMs: null };
  try {
    const novo = esperar<{ t: number; chamadoId: string }>(
      (ok) => esperandoNovo.set(origemId, ok),
      `chamado.novo de ${origemId}`,
    );
    const corpo = corpoChamado(origemId, sala);
    const t0 = performance.now();
    await cliente.publishAsync(`${RAIZ}/chamados`, JSON.stringify(corpo), { qos: 1 });
    const { t: t1, chamadoId } = await novo;
    a.idaMs = t1 - t0;

    const aCaminho = resposta(sala, "a_caminho");
    const t2 = performance.now();
    await api("POST", `/chamados/${chamadoId}/a-caminho`, tokenAcesso);
    a.voltaMs = (await aCaminho) - t2;

    const concluido = resposta(sala, "concluido");
    await api("POST", `/chamados/${chamadoId}/concluir`, tokenAcesso, {});
    await concluido;
  } catch (e) {
    a.erro = (e as Error).message;
  }
  return a;
}

/** Só o broker: publica o mesmo JSON fora da raiz do servidor e espera o outro cliente receber. */
async function cicloBroker(fase: Fase, rodada: number, sala: string, i: number): Promise<Amostra> {
  const origemId = `${sala}-bancada-${fase}-${rodada}-${i}-${Date.now()}`;
  const a: Amostra = { fase, rodada, sala, origemId, idaMs: null, voltaMs: null };
  try {
    const chegou = esperar<number>((ok) => esperandoEco.set(origemId, ok), `eco de ${origemId}`);
    const t0 = performance.now();
    await cliente.publishAsync(
      `bancada-eco/${sala}`,
      JSON.stringify(corpoChamado(origemId, sala)),
      {
        qos: 1,
      },
    );
    a.idaMs = (await chegou) - t0;
  } catch (e) {
    a.erro = (e as Error).message;
  }
  return a;
}

/**
 * Reenvio injetado: a mesma publicação 3 vezes seguidas com QoS 0, como a botoeira publica. Com o id
 * estável, o servidor deve abrir um único chamado (tentativas 1 a 3); sem ele, cada tentativa vira
 * um chamado. Só a ida é medida (da primeira publicação ao chamado.novo).
 */
async function cicloReenvio(fase: Fase, rodada: number, sala: string, i: number): Promise<Amostra> {
  const origemId = `${sala}-bancada-${fase}-${rodada}-${i}-${Date.now()}`;
  const estavel = fase === "reenvio";
  const a: Amostra = { fase, rodada, sala, origemId, idaMs: null, voltaMs: null };
  try {
    const novo = esperar<{ t: number; chamadoId: string }>(
      (ok) => esperandoNovo.set(estavel ? origemId : `${origemId}-t1`, ok),
      `chamado.novo de ${origemId}`,
    );
    const t0 = performance.now();
    for (const k of [1, 2, 3]) {
      const id = estavel ? origemId : `${origemId}-t${k}`;
      await cliente.publishAsync(`${RAIZ}/chamados`, JSON.stringify(corpoChamado(id, sala, k)), {
        qos: 0,
      });
    }
    const { t: t1, chamadoId } = await novo;
    a.idaMs = t1 - t0;
    if (estavel) {
      await dormir(500); // deixa as tentativas 2 e 3 chegarem antes de encerrar
      const aCaminho = resposta(sala, "a_caminho");
      await api("POST", `/chamados/${chamadoId}/a-caminho`, tokenAcesso);
      await aCaminho;
      const concluido = resposta(sala, "concluido");
      await api("POST", `/chamados/${chamadoId}/concluir`, tokenAcesso, {});
      await concluido;
    }
  } catch (e) {
    a.erro = (e as Error).message;
  }
  return a;
}

// ---- rodadas ----
const amostras: Amostra[] = [];
const emCarga = async (fase: Fase, f: typeof ciclo) => {
  console.log(`${fase}: ${RODADAS_CARGA} rodadas de ${SALAS_CARGA.length} salas ao mesmo tempo`);
  for (let r = 0; r < RODADAS_CARGA; r++)
    amostras.push(...(await Promise.all(SALAS_CARGA.map((s, i) => f(fase, r, s, i)))));
};
for (const fase of FASES) {
  if (fase === "sequencial" || fase === "brokerSequencial") {
    console.log(`${fase}: ${N} chamados na sala-01 (${AQUECIMENTO} de aquecimento)`);
    const f = fase === "sequencial" ? ciclo : cicloBroker;
    for (let i = 0; i < N; i++) amostras.push(await f(fase, 0, "sala-01", i));
  } else if (fase === "carga") await emCarga("carga", ciclo);
  else if (fase === "brokerCarga") await emCarga("brokerCarga", cicloBroker);
  else if (fase === "reenvio" || fase === "semIdEstavel") await emCarga(fase, cicloReenvio);
  else throw new Error(`fase desconhecida: ${fase}`);
}
await dormir(1000); // últimas mensagens em trânsito antes de contar

// ---- correção: cada chamado uma vez no WebSocket e no banco ----
const db = new pg.Client({ connectionString: URL_BANCO });
await db.connect();
const { rows } = await db.query<{ origem_id: string; n: number; tentativas: number }>(
  `SELECT origem_id, count(*)::int AS n, max(tentativas)::int AS tentativas
     FROM chamados WHERE origem_id LIKE '%-bancada-%' GROUP BY origem_id`,
);
await db.end();
const noBanco = new Map(rows.map((r) => [r.origem_id, r.n]));
const tentativasNoBanco = new Map(rows.map((r) => [r.origem_id, r.tentativas]));
/** Chamados e chamado.novo de um pedido: com id estável, o próprio id; sem ele, os "<id>-tK". */
const doPedido = (m: Map<string, number>, id: string) =>
  [...m].filter(([k]) => k === id || k.startsWith(`${id}-t`)).reduce((s, [, n]) => s + n, 0);
const comServidor = (a: Amostra) => a.fase !== "brokerSequencial" && a.fase !== "brokerCarga";
const principal = amostras.filter((a) => a.fase === "sequencial" || a.fase === "carga");
const correcao = {
  publicados: principal.length,
  comErro: principal.filter((a) => a.erro).length,
  foraDoBancoOuDuplicados: principal.filter((a) => noBanco.get(a.origemId) !== 1).length,
  duplicadosNoWebSocket: principal.filter((a) => (vezesNovo.get(a.origemId) ?? 0) > 1).length,
};
/** Por fase: quantos pedidos, e quantos viraram mais (ou menos) de um chamado e de um aviso. */
const correcaoPorFase = Object.fromEntries(
  FASES.map((fase) => {
    const doFase = amostras.filter((a) => a.fase === fase);
    const base = { pedidos: doFase.length, comErro: doFase.filter((a) => a.erro).length };
    if (!doFase.every(comServidor)) return [fase, base];
    const chamados = doFase.map((a) => doPedido(noBanco, a.origemId));
    return [
      fase,
      {
        ...base,
        mensagensPublicadas:
          doFase.length * (fase === "reenvio" || fase === "semIdEstavel" ? 3 : 1),
        chamadosNoBanco: chamados.reduce((s, n) => s + n, 0),
        pedidosComUmChamado: chamados.filter((n) => n === 1).length,
        avisosNoWebSocket: doFase.reduce((s, a) => s + doPedido(vezesNovo, a.origemId), 0),
        tentativasNoBanco:
          fase === "reenvio"
            ? Object.fromEntries(
                [1, 2, 3].map((k) => [
                  k,
                  doFase.filter((a) => tentativasNoBanco.get(a.origemId) === k).length,
                ]),
              )
            : undefined,
      },
    ];
  }),
);

// ---- estatística (p95 pelo posto mais próximo) ----
function resumo(v: number[]) {
  const s = [...v].sort((x, y) => x - y);
  const q = (p: number) => s[Math.max(0, Math.ceil(p * s.length) - 1)]!;
  const r = (x: number) => Math.round(x * 100) / 100;
  return s.length ? { n: s.length, mediana: r(q(0.5)), p95: r(q(0.95)), max: r(s.at(-1)!) } : null;
}
const valores = (fase: Fase, campo: "idaMs" | "voltaMs", pular = 0) =>
  amostras
    .filter((a) => a.fase === fase)
    .slice(pular)
    .map((a) => a[campo])
    .filter((x): x is number => x !== null);
const estatistica = Object.fromEntries(
  (FASES as Fase[]).map((fase) => {
    const pular = fase === "sequencial" || fase === "brokerSequencial" ? AQUECIMENTO : 0;
    return [
      fase,
      {
        ida: resumo(valores(fase, "idaMs", pular)),
        volta: resumo(valores(fase, "voltaMs", pular)),
      },
    ];
  }),
);

const git = (c: string) => {
  try {
    return execSync(`git ${c}`, { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
};
const resultado = {
  quando: new Date().toISOString(),
  protocolo: { FASES, N, AQUECIMENTO, RODADAS_CARGA, salasCarga: SALAS_CARGA.length, raiz: RAIZ },
  maquina: {
    cpu: os.cpus()[0]?.model,
    nucleos: os.cpus().length,
    memoriaGb: Math.round(os.totalmem() / 2 ** 30),
    so: `${os.type()} ${os.release()} ${os.arch()}`,
    node: process.version,
  },
  commit: git("rev-parse --short HEAD"),
  alteracoesLocais: git("status --porcelain")?.length ? true : false,
  correcao,
  correcaoPorFase,
  estatistica,
  amostras,
};
mkdirSync(dirname(SAIDA), { recursive: true });
writeFileSync(SAIDA, JSON.stringify(resultado, null, 2));
console.log(JSON.stringify({ correcao, correcaoPorFase, estatistica }, null, 2));
console.log(`-> ${SAIDA}`);

ws.close();
await cliente.endAsync();
await eco.endAsync();
