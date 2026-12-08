// Visão geral (an-visao): os achados principais, os indicadores do período contra o anterior, os
// chamados por dia, a meta por área e a tabela por área.
import { Botao, Card, Chip, Painel, Ponto, Tabela, Tracos } from "@botoeira/design-system";
import { endpoints, type VisaoGeralDto } from "@botoeira/contrato";
import { useState } from "react";
import { Link } from "react-router";
import { useConsulta } from "../../api";
import { Estado, FiltroDeArea, Topo } from "../../ui";
import { duracao, numero, pct } from "../../util/formato";
import {
  baixarTabela,
  consultaDoPeriodo,
  CORES_AREA,
  descreverPeriodo,
  PONTO_AREA,
  SeletorDePeriodo,
  TIPO_ACHADO,
  usePeriodo,
  variacao,
} from "./comum";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const rotuloDia = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}`;
};

function Achados({ areaId }: { areaId: string }) {
  const achados = useConsulta(endpoints.analiseAchados, {
    consulta: { limite: 3, ...(areaId ? { areaIds: [areaId] } : {}) },
  });
  if (!achados.data?.length) return null;
  return (
    <section
      className="grid gap-3 lg:grid-cols-3"
      aria-label="Achados automáticos"
      data-tutorial="analise-achados"
    >
      {achados.data.slice(0, 3).map((a) => {
        const t = TIPO_ACHADO[a.tipo];
        return (
          <Link
            key={a.id}
            className="card gap-2 no-underline"
            to={a.sala && a.tipo === "botoeira_instavel" ? `/salas/${a.sala.id}` : t.tela}
          >
            <div className="topo">
              <Chip cor={t.cor}>{t.rotulo}</Chip>
              <span className="t-legenda">Achado automático</span>
            </div>
            <p className="t-titulo-sm">{a.texto}</p>
            {a.sugestao && <p className="t-corpo-sm suave">{a.sugestao}</p>}
          </Link>
        );
      })}
    </section>
  );
}

function Indicadores({ d }: { d: VisaoGeralDto }) {
  const i = d.indicadores;
  const pontos = (v: number) => `${numero(v, 1)} ${v === 1 ? "ponto" : "pontos"}`;
  const cartoes = [
    {
      rotulo: "Dentro da meta",
      valor: pct(i.dentroDaMetaPct.valor),
      sub: "das respostas",
      v: variacao(i.dentroDaMetaPct, pontos),
    },
    {
      rotulo: "Resposta",
      valor: duracao(i.respostaMedianaSeg.valor),
      sub: `pior caso ${duracao(i.respostaP90Seg.valor)}`,
      v: variacao(i.respostaMedianaSeg, duracao, true),
    },
    {
      rotulo: "Atendimento",
      valor: duracao(i.atendimentoMedianoSeg.valor),
      sub: `pior caso ${duracao(i.atendimentoP90Seg.valor)}`,
      v: variacao(i.atendimentoMedianoSeg, duracao, true),
    },
    {
      rotulo: "Chamados",
      valor: numero(i.chamados.valor),
      sub: `média de ${numero(i.mediaPorDia.valor, 1)} por dia`,
      v: { texto: variacao(i.chamados, (v) => numero(v)).texto },
    },
    {
      rotulo: "Desistência",
      valor: pct(i.desistenciaPct.valor),
      sub: `${numero(i.cancelados.valor)} cancelados pela sala`,
      v: variacao(i.desistenciaPct, pontos, true),
    },
    {
      rotulo: "Emergências",
      valor: numero(i.emergencias.valor),
      sub: i.emergencias.valor
        ? `resposta máxima de ${duracao(i.emergenciaRespostaMaxSeg.valor)}`
        : "nenhuma no período",
      v: { texto: variacao(i.emergencias, (v) => numero(v)).texto },
    },
  ];
  return (
    <Painel>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
        {cartoes.map((c) => (
          <Card key={c.rotulo} className="gap-2.5">
            <span className="t-corpo-sm suave">{c.rotulo}</span>
            <div className="caixa">
              <div className="flex flex-col gap-0.5">
                <span className="n-lg">{c.valor}</span>
                <span className="t-legenda">{c.sub}</span>
              </div>
            </div>
            <span className={`t-legenda${"cor" in c.v && c.v.cor ? ` texto-${c.v.cor}` : ""}`}>
              {c.v.texto}
            </span>
          </Card>
        ))}
      </div>
    </Painel>
  );
}

function PorDia({ d }: { d: VisaoGeralDto }) {
  const areas = d.porArea.map((a) => a.area);
  const cor = (areaId: string) =>
    Math.max(
      0,
      areas.findIndex((a) => a.id === areaId),
    ) % CORES_AREA.length;
  const max = Math.max(1, ...d.porDia.map((x) => x.total));
  const dias = d.porDia.slice(-31);
  return (
    <section className="painel xl:col-span-7" aria-label="Chamados por dia">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Chamados por dia</span>
        <span className="linha t-legenda flex-wrap gap-3">
          {areas.map((a, i) => (
            <span key={a.id} className="linha gap-1.5">
              <Ponto cor={PONTO_AREA[i % PONTO_AREA.length]!} />
              {a.nome}
            </span>
          ))}
        </span>
      </div>
      <Card className="gap-2">
        <div
          className="grid h-56 items-end gap-1.5"
          style={{ gridTemplateColumns: `repeat(${dias.length}, minmax(0, 1fr))` }}
        >
          {dias.map((x) => (
            <div
              key={x.dia}
              className="flex h-full flex-col-reverse gap-0.5"
              role="img"
              aria-label={`${rotuloDia(x.dia)}: ${x.total} chamados`}
            >
              {x.porArea.map((p) => (
                <i
                  key={p.areaId}
                  className={`block rounded-xs ${CORES_AREA[cor(p.areaId)]}`}
                  style={{ height: `${(p.total / max) * 88}%` }}
                />
              ))}
              {dias.length <= 14 && (
                <span className="t-legenda n text-center text-ink">{x.total}</span>
              )}
            </div>
          ))}
        </div>
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${dias.length}, minmax(0, 1fr))` }}
        >
          {dias.map((x, i) => (
            <span key={x.dia} className="t-legenda text-center">
              {dias.length <= 14 || i % 5 === 0 ? rotuloDia(x.dia) : ""}
            </span>
          ))}
        </div>
      </Card>
    </section>
  );
}

function MetaPorArea({ d }: { d: VisaoGeralDto }) {
  return (
    <section className="painel xl:col-span-5" aria-label="Respondidos dentro da meta">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Respondidos dentro da meta</span>
        <span className="t-legenda">Meta por área</span>
      </div>
      <Card className="gap-3.5">
        {d.porArea.map((a) => (
          <div key={a.area.id} className="flex flex-col gap-1.5">
            <div className="topo t-corpo-sm">
              <span>
                {a.area.nome} <span className="t-legenda">· meta {duracao(a.metaRespostaSeg)}</span>
              </span>
              <span className="n">{pct(a.dentroDaMetaPct)}</span>
            </div>
            <Tracos
              valor={(a.dentroDaMetaPct ?? 0) / 100}
              total={40}
              altura={14}
              cor={a.dentroDaMetaPct !== null && a.dentroDaMetaPct < 80 ? "laranja" : "verde"}
              rotulo={`${a.area.nome}: ${pct(a.dentroDaMetaPct)} dentro da meta`}
            />
          </div>
        ))}
      </Card>
    </section>
  );
}

export function VisaoGeral() {
  const [periodo, setPeriodo] = usePeriodo();
  const [area, setArea] = useState("");
  const consulta = useConsulta(endpoints.analiseVisaoGeral, {
    consulta: consultaDoPeriodo(periodo, area),
  });
  return (
    <>
      <Topo
        titulo="Visão geral"
        subtitulo={`${descreverPeriodo(periodo)} · comparado com o período anterior de mesmo tamanho`}
        acoes={
          <>
            <FiltroDeArea valor={area} aoMudar={setArea} />
            <SeletorDePeriodo valor={periodo} aoMudar={setPeriodo} />
            {consulta.data && (
              <Botao
                onClick={() =>
                  baixarTabela(`visao-geral-${periodo.de}-${periodo.ate}.csv`, [
                    [
                      "area",
                      "chamados",
                      "meta_seg",
                      "dentro_da_meta_pct",
                      "resposta_mediana_seg",
                      "resposta_p90_seg",
                      "atendimento_mediano_seg",
                      "desistencia_pct",
                      "transferidos",
                    ],
                    ...consulta.data.porArea.map((a) => [
                      a.area.nome,
                      a.chamados,
                      a.metaRespostaSeg,
                      a.dentroDaMetaPct,
                      a.respostaMedianaSeg,
                      a.respostaP90Seg,
                      a.atendimentoMedianoSeg,
                      a.desistenciaPct,
                      a.transferidos,
                    ]),
                  ])
                }
              >
                Exportar
              </Botao>
            )}
          </>
        }
      />
      <Achados areaId={area} />
      <Estado consulta={consulta}>
        {(d) => (
          <>
            <Indicadores d={d} />
            <div className="grid items-stretch gap-5 xl:grid-cols-12">
              <PorDia d={d} />
              <MetaPorArea d={d} />
            </div>
            <Painel aria-label="Por área">
              <div className="topo px-1.5 py-0.5">
                <span className="t-titulo-sm">Por área</span>
                <span className="t-legenda">
                  Mediana: metade dos chamados até esse tempo · Pior caso: 9 em cada 10
                </span>
              </div>
              <Tabela
                larguraMinima={900}
                linhas={d.porArea}
                chave={(a) => a.area.id}
                colunas={[
                  {
                    titulo: "Área",
                    largura: "1.4fr",
                    celula: (a) => <span className="font-medium">{a.area.nome}</span>,
                  },
                  { titulo: "Chamados", celula: (a) => <span className="n">{a.chamados}</span> },
                  {
                    titulo: "Resposta mediana",
                    celula: (a) => <span className="n">{duracao(a.respostaMedianaSeg)}</span>,
                  },
                  {
                    titulo: "Resposta pior caso",
                    celula: (a) => (
                      <span
                        className={`n${a.respostaP90Seg !== null && a.respostaP90Seg > 2 * a.metaRespostaSeg ? " texto-laranja" : ""}`}
                      >
                        {duracao(a.respostaP90Seg)}
                      </span>
                    ),
                  },
                  {
                    titulo: "Atendimento mediano",
                    celula: (a) => <span className="n">{duracao(a.atendimentoMedianoSeg)}</span>,
                  },
                  {
                    titulo: "Desistência",
                    celula: (a) => <span className="n">{pct(a.desistenciaPct)}</span>,
                  },
                  {
                    titulo: "Transferidos",
                    celula: (a) => <span className="n">{a.transferidos}</span>,
                  },
                ]}
              />
            </Painel>
          </>
        )}
      </Estado>
    </>
  );
}
