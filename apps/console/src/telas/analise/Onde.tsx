// Onde e por quê (an-onde): salas e pedidos, roteamento, desistência pela espera, a carga da equipe
// (só para quem pode ver pessoas) e a confiabilidade das botoeiras.
import {
  Avatar,
  Botao,
  Card,
  Chip,
  Divisor,
  Icone,
  Ponto,
  Tabela,
  Tracos,
  Vazio,
} from "@botoeira/design-system";
import { endpoints } from "@botoeira/contrato";
import { useState } from "react";
import { Link } from "react-router";
import { useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { Estado, FiltroDeArea, Topo } from "../../ui";
import { duracao, numero, pct } from "../../util/formato";
import {
  baixarTabela,
  consultaDoPeriodo,
  descreverPeriodo,
  SeletorDePeriodo,
  usePeriodo,
} from "./comum";

type Consulta = ReturnType<typeof consultaDoPeriodo>;

function Cabeca({ titulo, nota }: { titulo: string; nota?: React.ReactNode }) {
  return (
    <div className="topo px-1.5 py-0.5">
      <span className="t-titulo-sm">{titulo}</span>
      {nota && <span className="t-legenda">{nota}</span>}
    </div>
  );
}

function SalasEPedidos({ consulta }: { consulta: Consulta }) {
  const onde = useConsulta(endpoints.analiseOnde, { consulta });
  return (
    <Estado consulta={onde}>
      {(d) => {
        const salas = d.salas.slice(0, 8);
        const pedidos = d.pedidos.slice(0, 8);
        const maxSala = Math.max(1, ...salas.map((s) => s.chamados));
        const maxPedido = Math.max(1, ...pedidos.map((p) => p.chamados));
        return (
          <div className="grid items-stretch gap-5 xl:grid-cols-2">
            <section className="painel" aria-label="Salas que mais chamam">
              <Cabeca
                titulo="Salas que mais chamam"
                nota="Reincidência: o mesmo pedido em menos de 24 h"
              />
              <Card className="gap-3">
                {salas.length === 0 && (
                  <p className="t-corpo-sm suave">Nenhum chamado no período.</p>
                )}
                {salas.map((s, i) => (
                  <Link
                    key={s.sala.id}
                    to={`/salas/${s.sala.id}`}
                    className="grid grid-cols-[90px_1fr_36px_120px] items-center gap-3 no-underline"
                  >
                    <span className="t-corpo-sm font-medium">{s.sala.nome}</span>
                    <Tracos
                      valor={s.chamados / maxSala}
                      altura={12}
                      cor={i === 0 && s.reincidencias >= 3 ? "laranja" : "on"}
                    />
                    <span className="t-corpo-sm n text-right">{s.chamados}</span>
                    <span className={`t-legenda${s.reincidencias >= 3 ? " texto-laranja" : ""}`}>
                      {s.reincidencias
                        ? `${s.reincidencias} ${s.reincidencias === 1 ? "reincidência" : "reincidências"}`
                        : "Nenhuma"}
                    </span>
                  </Link>
                ))}
              </Card>
            </section>
            <section className="painel" aria-label="Pedidos mais feitos">
              <Cabeca titulo="Pedidos mais feitos" nota="Com a espera mediana de cada um" />
              <Card className="gap-3">
                {pedidos.map((p) => (
                  <div
                    key={p.pedido}
                    className="grid grid-cols-[170px_1fr_36px_70px] items-center gap-3"
                  >
                    <span className="t-corpo-sm">{p.descricao}</span>
                    <Tracos valor={p.chamados / maxPedido} altura={12} />
                    <span className="t-corpo-sm n text-right">{p.chamados}</span>
                    <span
                      className={`t-legenda n text-right${p.esperaMedianaSeg !== null && p.esperaMedianaSeg > 600 ? " texto-laranja" : ""}`}
                    >
                      {duracao(p.esperaMedianaSeg)}
                    </span>
                  </div>
                ))}
              </Card>
            </section>
          </div>
        );
      }}
    </Estado>
  );
}

function Roteamento({ consulta }: { consulta: Consulta }) {
  const { pode } = useSessao();
  const r = useConsulta(endpoints.analiseRoteamento, { consulta });
  return (
    <section className="painel" aria-label="Roteamento">
      <Estado consulta={r}>
        {(d) => {
          const total = d.transferencias.reduce((n, t) => n + t.total, 0);
          return (
            <>
              <Cabeca
                titulo="Roteamento"
                nota={`${numero(total)} ${total === 1 ? "transferência" : "transferências"} no período`}
              />
              <Card className="gap-2.5">
                {d.transferencias.length === 0 && (
                  <p className="t-corpo-sm suave">Nenhuma transferência.</p>
                )}
                {d.transferencias.slice(0, 6).map((t) => (
                  <div
                    key={`${t.de.id}-${t.para.id}`}
                    className="grid grid-cols-[1fr_24px_1fr_40px] items-center gap-2"
                  >
                    <Chip className="justify-self-start">{t.de.nome}</Chip>
                    <Icone nome="seta" />
                    <Chip cor="roxo" className="justify-self-start">
                      {t.para.nome}
                    </Chip>
                    <span className="t-corpo-sm n text-right">{t.total}</span>
                  </div>
                ))}
                <Divisor />
                <span className="t-legenda">Pedidos que chegaram sem rota</span>
                {d.semRota.length === 0 && (
                  <p className="t-corpo-sm suave">Todos os pedidos tinham rota.</p>
                )}
                {d.semRota.map((s) => (
                  <div key={s.pedido} className="pilula flex-wrap bg-panel-strong">
                    <span className="mono t-corpo-sm flex-1">{s.pedido}</span>
                    <span className="t-legenda">
                      {s.total} {s.total === 1 ? "vez" : "vezes"}
                      {s.destino ? ` · terminou mais na ${s.destino.nome}` : ""}
                    </span>
                    {pode("rotas.gerir") && (
                      <Link
                        className="btn"
                        to={`/rotas?pedido=${encodeURIComponent(s.pedido)}${s.destino ? `&area=${s.destino.codigo}` : ""}`}
                      >
                        Criar rota
                      </Link>
                    )}
                  </div>
                ))}
              </Card>
            </>
          );
        }}
      </Estado>
    </section>
  );
}

const FAIXAS: Record<string, string> = {
  "0-2": "0–2 min",
  "2-5": "2–5 min",
  "5-10": "5–10 min",
  "10-20": "10–20 min",
  "20+": "20+ min",
};

function Desistencia({ consulta }: { consulta: Consulta }) {
  const r = useConsulta(endpoints.analiseDesistencia, { consulta });
  return (
    <section className="painel" aria-label="Desistência pela espera">
      <Cabeca titulo="Desistência pela espera" nota="Chamados cancelados pela sala" />
      <Estado consulta={r}>
        {(d) => {
          const max = Math.max(1, ...d.faixas.map((f) => f.pct ?? 0));
          const pior = [...d.faixas].reverse().find((f) => (f.pct ?? 0) >= 20 && f.chamados >= 5);
          return (
            <Card className="gap-2.5">
              <div className="grid h-44 grid-cols-5 items-end gap-3.5">
                {d.faixas.map((f) => (
                  <div
                    key={f.faixa}
                    className="flex h-full flex-col justify-end gap-1.5"
                    role="img"
                    aria-label={`${FAIXAS[f.faixa]}: ${pct(f.pct)} desistem`}
                  >
                    <span className="t-corpo-sm n text-center">{pct(f.pct)}</span>
                    <i
                      className={`block rounded-xs ${(f.pct ?? 0) >= 20 ? "bg-red" : (f.pct ?? 0) >= 5 ? "bg-orange" : "bg-line-strong"}`}
                      style={{ height: `${Math.max(3, ((f.pct ?? 0) / max) * 76)}%` }}
                    />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-3.5">
                {d.faixas.map((f) => (
                  <span key={f.faixa} className="t-legenda text-center">
                    {FAIXAS[f.faixa]}
                  </span>
                ))}
              </div>
              <div className="caixa t-corpo-sm mt-1">
                {pior
                  ? `Com espera de ${FAIXAS[pior.faixa]}, ${pct(pior.pct)} das salas desistem (${pior.cancelados} de ${pior.chamados}).`
                  : "Poucas salas desistem pela espera no período."}
              </div>
            </Card>
          );
        }}
      </Estado>
    </section>
  );
}

function CargaDaEquipe({ consulta }: { consulta: Consulta }) {
  const r = useConsulta(endpoints.analiseEquipe, { consulta });
  return (
    <section className="painel rolagem xl:col-span-7" aria-label="Carga da equipe">
      <Cabeca titulo="Carga da equipe" nota="Para equilibrar a carga, não para comparar pessoas" />
      <Estado consulta={r}>
        {(d) => (
          <Tabela
            larguraMinima={640}
            linhas={d.pessoas}
            chave={(p) => p.pessoa.id}
            vazio={<Vazio titulo="Ninguém registrou turno no período" />}
            colunas={[
              {
                titulo: "Pessoa",
                largura: "1.4fr",
                celula: (p) => (
                  <span className="linha gap-2 font-medium">
                    <Avatar nome={p.pessoa.nome} />
                    {p.pessoa.nome}
                  </span>
                ),
              },
              {
                titulo: "Área",
                celula: (p) => <span className="suave">{p.areas.join(", ")}</span>,
              },
              {
                titulo: "Em serviço",
                largura: "0.8fr",
                celula: (p) => <span className="n">{duracao(p.emServicoSeg)}</span>,
              },
              {
                titulo: "Chamados",
                largura: "0.8fr",
                celula: (p) => <span className="n">{p.chamados}</span>,
              },
              {
                titulo: "Por hora",
                largura: "0.8fr",
                celula: (p) => (
                  <span className={`n${(p.porHora ?? 0) >= 0.8 ? " texto-laranja" : ""}`}>
                    {numero(p.porHora, 2)}
                  </span>
                ),
              },
              {
                titulo: "Atendimento",
                largura: "0.8fr",
                celula: (p) => <span className="n">{duracao(p.atendimentoMedianoSeg)}</span>,
              },
            ]}
          />
        )}
      </Estado>
      <p className="t-legenda px-1.5">
        O líder vê só a própria área. Nomes não saem na exportação.
      </p>
    </section>
  );
}

function Confiabilidade({ consulta, largura }: { consulta: Consulta; largura: string }) {
  const { pode } = useSessao();
  const r = useConsulta(endpoints.analiseConfiabilidade, { consulta });
  return (
    <section className={`painel ${largura}`} aria-label="Confiabilidade">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Confiabilidade</span>
        {pode("sistema.ver") && (
          <Link className="t-legenda" to="/saude">
            Ver saúde do sistema
          </Link>
        )}
      </div>
      <Estado consulta={r}>
        {(d) => (
          <Card className="gap-3">
            <div className="grid grid-cols-2 gap-2.5">
              {[
                [duracao(d.offlineTotalSeg), "botoeiras offline, somando todas"],
                [numero(d.reconexoes), "reconexões de botoeira"],
                [numero(d.reenvios), "reenvios até o servidor responder"],
                [pct(d.pushFalhasPct), "avisos no celular que falharam"],
              ].map(([v, r]) => (
                <div key={r} className="caixa">
                  <div className="flex flex-col gap-0.5">
                    <span className="n-lg">{v}</span>
                    <span className="t-legenda">{r}</span>
                  </div>
                </div>
              ))}
            </div>
            <span className="t-legenda">Botoeiras com mais tempo offline</span>
            {d.botoeiras.filter((b) => b.offlineSeg > 0).length === 0 && (
              <p className="t-corpo-sm suave">Nenhuma ficou offline no período.</p>
            )}
            {d.botoeiras
              .filter((b) => b.offlineSeg > 0)
              .slice(0, 5)
              .map((b) => (
                <Link
                  key={b.sala.id}
                  to={`/salas/${b.sala.id}`}
                  className="linha t-corpo-sm no-underline"
                >
                  <Ponto cor="tinta" />
                  <span className="flex-1">{b.sala.nome}</span>
                  <span className="t-legenda">
                    {b.quedas} {b.quedas === 1 ? "queda" : "quedas"}
                  </span>
                  <span className="n w-16 text-right">{duracao(b.offlineSeg)}</span>
                </Link>
              ))}
          </Card>
        )}
      </Estado>
    </section>
  );
}

export function Onde() {
  const { pode } = useSessao();
  const [periodo, setPeriodo] = usePeriodo();
  const [area, setArea] = useState("");
  const consulta = consultaDoPeriodo(periodo, area);
  const onde = useConsulta(endpoints.analiseOnde, { consulta });
  const vePessoas = pode("analise.ver_pessoas");
  return (
    <>
      <Topo
        titulo="Onde e por quê"
        subtitulo={`${area ? "Uma área" : "Todas as áreas"} · ${descreverPeriodo(periodo)}`}
        acoes={
          <>
            <FiltroDeArea valor={area} aoMudar={setArea} />
            <SeletorDePeriodo valor={periodo} aoMudar={setPeriodo} />
            {onde.data && (
              <Botao
                onClick={() =>
                  baixarTabela(`onde-${periodo.de}-${periodo.ate}.csv`, [
                    ["tipo", "nome", "chamados", "reincidencias_ou_espera_mediana_seg"],
                    ...onde.data.salas.map((s) => [
                      "sala",
                      s.sala.nome,
                      s.chamados,
                      s.reincidencias,
                    ]),
                    ...onde.data.pedidos.map((p) => [
                      "pedido",
                      p.descricao,
                      p.chamados,
                      p.esperaMedianaSeg,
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
      <SalasEPedidos consulta={consulta} />
      <div className="grid items-stretch gap-5 xl:grid-cols-2">
        <Roteamento consulta={consulta} />
        <Desistencia consulta={consulta} />
      </div>
      <div className="grid items-stretch gap-5 xl:grid-cols-12">
        {vePessoas && <CargaDaEquipe consulta={consulta} />}
        <Confiabilidade
          consulta={consulta}
          largura={vePessoas ? "xl:col-span-5" : "xl:col-span-12"}
        />
      </div>
    </>
  );
}
