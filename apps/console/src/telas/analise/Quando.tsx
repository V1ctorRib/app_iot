// Quando e capacidade (an-gargalos): espera mediana por dia e hora, demanda contra pessoas em
// serviço e o pico de chamados abertos ao mesmo tempo.
import { Card, Colunas, MapaDeCalor, Painel, type NivelCelula } from "@botoeira/design-system";
import { endpoints, type QuandoDto } from "@botoeira/contrato";
import { useState } from "react";
import { useConsulta } from "../../api";
import { Estado, FiltroDeArea, Topo } from "../../ui";
import { duracao, numero } from "../../util/formato";
import {
  consultaDoPeriodo,
  descreverPeriodo,
  FaixaDeAchado,
  SeletorDePeriodo,
  usePeriodo,
} from "./comum";

const HORAS = Array.from({ length: 16 }, (_, i) => 7 + i);
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function nivel(esperaSeg: number | null, meta: number): NivelCelula {
  if (esperaSeg === null) return "vazio";
  if (esperaSeg <= meta) return "dentro";
  return esperaSeg <= 2 * meta ? "atencao" : "fora";
}

function Mapa({ d }: { d: QuandoDto }) {
  const meta = d.metaRespostaSeg ?? 600;
  const celulas = DIAS.map((_, i) =>
    HORAS.map((h) => {
      const c = d.mapaDeCalor.find((x) => x.diaSemana === i + 1 && x.hora === h);
      const espera = c?.esperaMedianaSeg ?? null;
      return {
        nivel: c ? nivel(espera, meta) : ("vazio" as const),
        texto: espera === null ? "—" : String(Math.round(espera / 60)),
        titulo: c ? `${c.chamados} chamados, espera mediana de ${duracao(espera)}` : "Sem chamados",
      };
    }),
  );
  return (
    <Painel className="rolagem" aria-label="Espera mediana por dia e hora">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Espera mediana por dia e hora (min)</span>
        <span className="linha t-legenda flex-wrap gap-3.5">
          <span className="linha gap-1.5">
            <span className="q bg-green-soft outline outline-green" />
            Dentro da meta ({duracao(meta)})
          </span>
          <span className="linha gap-1.5">
            <span className="q bg-orange-soft outline outline-orange" />
            Até 2× a meta
          </span>
          <span className="linha gap-1.5">
            <span className="q bg-red-soft outline outline-red" />
            Acima de 2×
          </span>
          <span className="linha gap-1.5">
            <span className="q bg-panel-strong" />
            Sem chamados
          </span>
        </span>
      </div>
      <Card className="min-w-[980px] gap-1">
        <MapaDeCalor
          linhas={DIAS}
          colunas={HORAS.map((h) => `${h}h`)}
          celulas={celulas}
          descricao="Espera mediana em minutos, por dia da semana e hora"
        />
      </Card>
    </Painel>
  );
}

function Demanda({ d }: { d: QuandoDto }) {
  const por = (h: number) => d.demandaVsEquipe.find((x) => x.hora === h);
  const chamados = HORAS.map((h) => por(h)?.chamados ?? 0);
  const pessoas = HORAS.map((h) => por(h)?.pessoas ?? 0);
  const carregada = (i: number) =>
    chamados[i]! > 0 && chamados[i]! / Math.max(pessoas[i]!, 0.5) > 2;
  const rotulos = HORAS.map((h) => `${h}h`);
  return (
    <section className="painel" aria-label="Demanda e pessoas em serviço">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Demanda × pessoas em serviço</span>
        <span className="t-legenda">Média por hora, dias úteis</span>
      </div>
      <Card className="gap-1.5">
        <span className="t-legenda">Chamados recebidos</span>
        <Colunas
          valores={chamados}
          altura={110}
          destaque={(_, i) => carregada(i)}
          descricao="Chamados recebidos por hora"
        />
        <span className="t-legenda mt-2">Pessoas em serviço</span>
        <Colunas
          valores={pessoas}
          altura={60}
          cor="tinta"
          rotulos={rotulos}
          descricao="Pessoas em serviço por hora"
        />
        <p className="t-corpo-sm mt-1.5 text-orange-ink">
          Em laranja, as horas com mais de 2 chamados por pessoa em serviço.
        </p>
      </Card>
    </section>
  );
}

function Simultaneos({ d }: { d: QuandoDto }) {
  const picos = HORAS.map((h) => d.simultaneos.find((x) => x.hora === h)?.pico ?? 0);
  const maior = Math.max(0, ...picos);
  const hora = HORAS[picos.indexOf(maior)];
  return (
    <section className="painel" aria-label="Chamados abertos ao mesmo tempo">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Chamados abertos ao mesmo tempo</span>
        <span className="t-legenda">Pico por hora</span>
      </div>
      <Card className="gap-1.5">
        <Colunas
          valores={picos}
          altura={196}
          destaque={(v) => v > 3}
          rotulos={HORAS.map((h) => `${h}h`)}
          descricao="Pico de chamados esperando ao mesmo tempo, por hora"
        />
        <div className="caixa t-corpo-sm mt-1.5">
          {maior
            ? `O maior pico foi de ${numero(maior)} ${maior === 1 ? "chamado esperando" : "chamados esperando ao mesmo tempo"}, às ${hora}h.`
            : "Nenhum chamado esperou no período."}
        </div>
      </Card>
    </section>
  );
}

export function Quando() {
  const [periodo, setPeriodo] = usePeriodo("30");
  const [area, setArea] = useState("");
  const consulta = useConsulta(endpoints.analiseQuando, {
    consulta: consultaDoPeriodo(periodo, area),
  });
  const achados = useConsulta(endpoints.analiseAchados, {
    consulta: area ? { areaIds: [area] } : {},
  });
  const capacidade =
    achados.data?.find((a) => a.tipo === "capacidade") ??
    achados.data?.find((a) => a.tipo === "ninguem_em_servico");
  return (
    <>
      <Topo
        titulo="Quando e capacidade"
        subtitulo={`${area ? "Uma área" : "Todas as áreas"} · ${descreverPeriodo(periodo)}`}
        acoes={
          <>
            <FiltroDeArea valor={area} aoMudar={setArea} />
            <SeletorDePeriodo valor={periodo} aoMudar={setPeriodo} />
          </>
        }
      />
      {capacidade && <FaixaDeAchado a={capacidade} />}
      <Estado consulta={consulta}>
        {(d) => (
          <>
            <Mapa d={d} />
            <div className="grid gap-5 xl:grid-cols-2">
              <Demanda d={d} />
              <Simultaneos d={d} />
            </div>
          </>
        )}
      </Estado>
    </>
  );
}
