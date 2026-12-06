// O que as telas de análise dividem: o período (Hoje, 7 dias, 30 dias ou escolhido), as cores
// das áreas, os achados e a lista de chamados de um achado.
import { Botao, Chip, Entrada, Gaveta, Tabela, Vazio } from "@botoeira/design-system";
import { endpoints, type AchadoDto, type Indicador, type TipoAchado } from "@botoeira/contrato";
import { useState } from "react";
import { Link } from "react-router";
import { useConsulta } from "../../api";
import { Estado } from "../../ui";
import { data, dataHora, diaLocal, STATUS } from "../../util/formato";

export type Atalho = "hoje" | "7" | "30" | "escolher";
export interface Periodo {
  atalho: Atalho;
  de: string;
  ate: string;
}

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function periodoDe(atalho: Exclude<Atalho, "escolher">): Periodo {
  const hoje = new Date();
  const de = inicioDoDia(hoje);
  if (atalho !== "hoje") de.setDate(de.getDate() - Number(atalho) + 1);
  return { atalho, de: diaLocal(de), ate: diaLocal(hoje) };
}

/** A consulta da API: do começo do primeiro dia ao fim do último (no fuso de quem usa). */
export function consultaDoPeriodo(p: Periodo, areaId = "") {
  const [a, m, d] = p.ate.split("-").map(Number);
  return {
    de: new Date(`${p.de}T00:00:00`),
    ate: new Date(a!, m! - 1, d! + 1),
    ...(areaId ? { areaIds: [areaId] } : {}),
  };
}

export function descreverPeriodo(p: Periodo) {
  if (p.atalho === "hoje") return "hoje";
  if (p.atalho !== "escolher") return `últimos ${p.atalho} dias`;
  return `${data(`${p.de}T12:00:00`)} a ${data(`${p.ate}T12:00:00`)}`;
}

export function usePeriodo(inicial: Exclude<Atalho, "escolher"> = "7") {
  return useState<Periodo>(() => periodoDe(inicial));
}

export function SeletorDePeriodo({
  valor,
  aoMudar,
}: {
  valor: Periodo;
  aoMudar: (p: Periodo) => void;
}) {
  const opcoes: { v: Atalho; r: string }[] = [
    { v: "hoje", r: "Hoje" },
    { v: "7", r: "7 dias" },
    { v: "30", r: "30 dias" },
    { v: "escolher", r: "Escolher" },
  ];
  return (
    <div className="linha flex-wrap gap-2">
      <div className="segmentos" role="radiogroup" aria-label="Período">
        {opcoes.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={valor.atalho === o.v}
            className={`btn segmento${valor.atalho === o.v ? " ativo" : ""}`}
            onClick={() =>
              aoMudar(o.v === "escolher" ? { ...valor, atalho: "escolher" } : periodoDe(o.v))
            }
          >
            {o.r}
          </button>
        ))}
      </div>
      {valor.atalho === "escolher" && (
        <>
          <Entrada
            type="date"
            aria-label="De"
            value={valor.de}
            max={valor.ate}
            onChange={(e) => e.target.value && aoMudar({ ...valor, de: e.target.value })}
          />
          <Entrada
            type="date"
            aria-label="Até"
            value={valor.ate}
            min={valor.de}
            max={diaLocal(new Date())}
            onChange={(e) => e.target.value && aoMudar({ ...valor, ate: e.target.value })}
          />
        </>
      )}
    </div>
  );
}

/** Cores das áreas nos gráficos empilhados (sempre com a legenda ao lado). */
export const CORES_AREA = [
  "bg-blue",
  "bg-pink",
  "bg-purple",
  "bg-line-strong",
  "bg-green",
  "bg-orange",
];
export const PONTO_AREA = ["azul", "rosa", "roxo", "cinza", "verde", "laranja"] as const;

/** Texto da variação. `menorMelhor`: a espera cair é bom. */
export function variacao(
  i: Indicador,
  formatar: (v: number) => string,
  menorMelhor = false,
): { texto: string; cor?: "verde" | "laranja" } {
  if (i.delta === null || i.anterior === null)
    return { texto: "Sem período anterior para comparar" };
  if (i.delta === 0) return { texto: "Igual ao período anterior" };
  const bom = menorMelhor ? i.delta < 0 : i.delta > 0;
  return {
    texto: `${i.delta > 0 ? "+" : "−"}${formatar(Math.abs(i.delta))} vs período anterior`,
    cor: bom ? "verde" : "laranja",
  };
}

export const TIPO_ACHADO: Record<
  TipoAchado,
  { rotulo: string; cor: "laranja" | "azul" | "roxo" | "vermelho" | "verde"; tela: string }
> = {
  capacidade: { rotulo: "Capacidade", cor: "laranja", tela: "/analise/quando" },
  ninguem_em_servico: { rotulo: "Ninguém em serviço", cor: "laranja", tela: "/analise/quando" },
  reincidencia: { rotulo: "Reincidência", cor: "azul", tela: "/analise/onde" },
  rota_faltando: { rotulo: "Roteamento", cor: "roxo", tela: "/analise/onde" },
  transferencia: { rotulo: "Roteamento", cor: "roxo", tela: "/analise/onde" },
  desistencia: { rotulo: "Desistência", cor: "vermelho", tela: "/analise/onde" },
  botoeira_instavel: { rotulo: "Botoeira", cor: "verde", tela: "/analise/onde" },
};

/** Os chamados por trás de um achado, numa gaveta. */
export function ChamadosDoAchado({ a, aoFechar }: { a: AchadoDto; aoFechar: () => void }) {
  const ids = a.chamadoIds.slice(0, 200);
  const consulta = useConsulta(endpoints.listarChamados, { consulta: { ids, limite: 500 } });
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={`${ids.length} chamados do achado`}>
      <p className="t-corpo-sm suave">{a.texto}</p>
      <Estado consulta={consulta}>
        {(lista) => (
          <Tabela
            larguraMinima={0}
            linhas={lista}
            chave={(c) => c.id}
            vazio={<Vazio titulo="Esses chamados já saíram do histórico" />}
            colunas={[
              { titulo: "Recebido", largura: "100px", celula: (c) => dataHora(c.recebidoEm) },
              {
                titulo: "Sala",
                largura: "80px",
                celula: (c) => <Link to={`/salas/${c.sala.id}`}>{c.sala.nome}</Link>,
              },
              { titulo: "Pedido", celula: (c) => c.descricao },
              { titulo: "Situação", largura: "90px", celula: (c) => STATUS[c.status] },
            ]}
          />
        )}
      </Estado>
    </Gaveta>
  );
}

/** Faixa de achado no topo de uma tela de análise. */
export function FaixaDeAchado({ a }: { a: AchadoDto }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="card flex-row flex-wrap items-center border-transparent bg-orange-soft">
      <Chip className="bg-surface">Achado</Chip>
      <div className="min-w-80 flex-1">
        <p className="t-titulo-sm">{a.texto}</p>
        {a.sugestao && <p className="t-corpo-sm text-orange-ink">{a.sugestao}</p>}
      </div>
      {a.chamadoIds.length > 0 && (
        <Botao onClick={() => setAberto(true)}>Ver os {a.chamadoIds.length} chamados</Botao>
      )}
      {aberto && <ChamadosDoAchado a={a} aoFechar={() => setAberto(false)} />}
    </div>
  );
}

/** Baixa um CSV montado na tela. */
export function baixarTabela(nome: string, linhas: (string | number | null | undefined)[][]) {
  const campo = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const blob = new Blob([linhas.map((l) => l.map(campo).join(",")).join("\n")], {
    type: "text/csv",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  a.click();
  URL.revokeObjectURL(a.href);
}
