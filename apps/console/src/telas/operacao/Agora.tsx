// Agora (op-agora): emergências no topo, os contadores e o quadro em três colunas.
import {
  Banner,
  CardMetrica,
  Contador,
  Icone,
  Painel,
  Ponto,
  Vazio,
} from "@botoeira/design-system";
import { endpoints, type ChamadoDto, type OperacaoAgoraDto } from "@botoeira/contrato";
import { useState } from "react";
import { Link } from "react-router";
import { useConsulta } from "../../api";
import { useEu } from "../../sessao";
import { Estado, FiltroDeArea, Topo, consultaDeArea } from "../../ui";
import { duracao, ha, nomeSala, pct } from "../../util/formato";
import { CartaoChamado, useRelogio } from "./comum";

function Emergencia({ c, equipe }: { c: ChamadoDto; equipe: OperacaoAgoraDto["equipe"] }) {
  const pessoas = equipe
    .filter((e) => c.areas.some((a) => a.id === e.area.id))
    .reduce((n, e) => n + e.emServico.length, 0);
  const quem = c.assumidoPor ? `${c.assumidoPor.nome} está a caminho` : "ninguém assumiu";
  return (
    <Banner
      cor="vermelho"
      icone={<Icone nome="alerta" />}
      titulo={`Emergência na ${nomeSala(c.sala)}`}
      texto={`${ha(c.recebidoEm)} · ${quem} · ${pessoas} ${pessoas === 1 ? "pessoa" : "pessoas"} em serviço receberam o alarme`}
      acoes={
        <Link className="btn" to={`/salas/${c.sala.id}`}>
          Ver a sala
        </Link>
      }
    />
  );
}

function Contadores({ d }: { d: OperacaoAgoraDto }) {
  const c = d.contadores;
  const diferenca = c.concluidosHoje - c.concluidosOntem;
  const curta = d.equipe
    .filter((e) => e.emServico.length + e.foraDeServico > 0)
    .sort((a, b) => a.emServico.length - b.emServico.length)[0];
  return (
    <Painel data-tutorial="agora-contadores">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <CardMetrica
          rotulo="Aguardando"
          valor={c.aguardando}
          nota={c.acimaDaMeta ? `${c.acimaDaMeta} acima da meta` : "Todos dentro da meta"}
          corNota={c.acimaDaMeta ? "laranja" : undefined}
        />
        <CardMetrica
          rotulo="A caminho"
          valor={c.aCaminho}
          nota={
            c.maisLongoACaminhoSeg !== null ? `Mais longo: ${duracao(c.maisLongoACaminhoSeg)}` : "—"
          }
        />
        <CardMetrica
          rotulo="Concluídos hoje"
          valor={c.concluidosHoje}
          nota={`${diferenca > 0 ? "+" : ""}${diferenca} vs ontem até agora`}
        />
        <CardMetrica
          rotulo="Resposta hoje (mediana)"
          valor={duracao(c.respostaMedianaHojeSeg)}
          nota={
            c.dentroDaMetaHojePct === null
              ? "Sem chamados hoje"
              : `${pct(c.dentroDaMetaHojePct)} dentro da meta`
          }
          corNota={
            c.dentroDaMetaHojePct === null
              ? undefined
              : c.dentroDaMetaHojePct >= 80
                ? "verde"
                : "laranja"
          }
        />
        <CardMetrica
          rotulo="Em serviço"
          valor={c.emServico}
          nota={
            curta && curta.emServico.length <= 1
              ? curta.emServico.length
                ? `${curta.area.nome} com 1 pessoa`
                : `Ninguém na ${curta.area.nome}`
              : "Todas as áreas com gente"
          }
          corNota={curta && curta.emServico.length <= 1 ? "laranja" : undefined}
        />
      </div>
    </Painel>
  );
}

function Coluna({
  titulo,
  cor,
  total,
  ordem,
  chamados,
  agora,
  vazio,
}: {
  titulo: string;
  cor: "azul" | "laranja" | "verde";
  total: number;
  ordem: string;
  chamados: ChamadoDto[];
  agora: number;
  vazio: string;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex min-h-[420px] flex-col gap-2.5 rounded-2xl bg-panel-strong p-3"
    >
      <div className="topo px-1 py-0.5">
        <span className="linha gap-2">
          <Ponto cor={cor} />
          <span className="t-titulo-sm">{titulo}</span>
          <Contador className="bg-surface">{total}</Contador>
        </span>
        <span className="t-legenda">{ordem}</span>
      </div>
      {chamados.length === 0 && <Vazio titulo={vazio} />}
      {chamados.map((c) => (
        <CartaoChamado key={c.id} c={c} agora={agora} />
      ))}
    </section>
  );
}

export function Agora() {
  const eu = useEu();
  const [area, setArea] = useState("");
  const agora = useRelogio();
  const consulta = useConsulta(endpoints.operacaoAgora, { consulta: consultaDeArea(area) });
  return (
    <>
      <Topo
        titulo="Agora"
        subtitulo={`${eu.escopo.todas ? "Todas as áreas" : eu.areas.map((a) => a.nome).join(", ")} · atualizado em tempo real`}
        acoes={
          <>
            <FiltroDeArea valor={area} aoMudar={setArea} />
            <a className="btn" href={`${import.meta.env.BASE_URL}painel`} target="_blank">
              Modo TV
            </a>
          </>
        }
      />
      <Estado consulta={consulta}>
        {(d) => (
          <>
            {d.emergencias.map((c) => (
              <Emergencia key={c.id} c={c} equipe={d.equipe} />
            ))}
            <Contadores d={d} />
            <div className="grid items-start gap-4 lg:grid-cols-3" data-tutorial="agora-colunas">
              <Coluna
                titulo="Aguardando"
                cor="azul"
                total={d.contadores.aguardando}
                ordem="Mais antigo primeiro"
                chamados={d.aguardando}
                agora={agora}
                vazio="Ninguém esperando"
              />
              <Coluna
                titulo="A caminho"
                cor="laranja"
                total={d.contadores.aCaminho}
                ordem="Há mais tempo primeiro"
                chamados={d.aCaminho}
                agora={agora}
                vazio="Ninguém a caminho"
              />
              <Coluna
                titulo="Concluídos hoje"
                cor="verde"
                total={d.contadores.concluidosHoje}
                ordem="Mais recentes"
                chamados={d.concluidosHoje}
                agora={agora}
                vazio="Nenhum concluído ainda"
              />
            </div>
          </>
        )}
      </Estado>
    </>
  );
}
