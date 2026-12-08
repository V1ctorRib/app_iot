// Saúde do sistema (ad-saude): as partes (botoeiras, broker, banco, tempo real, push), as
// ocorrências recentes, as tarefas agendadas e a lista das botoeiras. Atualiza a cada 10 s.
// O sinal do Wi-Fi e a versão do firmware não entram: o contrato MQTT não manda esses dados.
import { Card, Chip, Painel, Ponto, Tabela, type Cor } from "@botoeira/design-system";
import { endpoints, type SaudeSistemaDto } from "@botoeira/contrato";
import { Link } from "react-router";
import { useConsulta } from "../../api";
import { Estado, Topo } from "../../ui";
import { contagem, dataHora, duracao, ha, numero, pct, segundosDesde } from "../../util/formato";

const OCORRENCIA: Record<string, { texto: string; cor: Cor }> = {
  backend_iniciado: { texto: "O servidor foi iniciado", cor: "cinza" },
  broker_conectado: { texto: "A conexão com as botoeiras (broker) voltou", cor: "verde" },
  broker_desconectado: { texto: "O servidor perdeu a conexão com o broker", cor: "vermelho" },
  tarefa_falhou: { texto: "Uma tarefa agendada falhou", cor: "laranja" },
};

const TAREFA: Record<string, string> = {
  "monitor.botoeiras": "Monitor das botoeiras",
  "chamados.escalonar": "Escalonamento",
  "turnos.expirar": "Fechar turnos vencidos",
  "achados.hora": "Achados (de hora em hora)",
  "achados.completo": "Achados (completo, de madrugada)",
  retencao: "Apagar dados antigos",
};

const ESTADO_BOTOEIRA: Record<string, { rotulo: string; cor: Cor }> = {
  livre: { rotulo: "Livre", cor: "cinza" },
  aguardando: { rotulo: "Aguardando", cor: "azul" },
  a_caminho: { rotulo: "A caminho", cor: "laranja" },
  emergencia: { rotulo: "Acompanhando emergência", cor: "vermelho" },
};

const bytes = (b: number) =>
  b >= 1e9
    ? `${numero(b / 1e9, 1)} GB`
    : b >= 1e6
      ? `${numero(b / 1e6, 0)} MB`
      : `${numero(b / 1e3, 0)} kB`;

function Partes({ s }: { s: SaudeSistemaDto }) {
  const entregues = s.push.envios24h
    ? ((s.push.envios24h - s.push.falhas24h) / s.push.envios24h) * 100
    : null;
  const partes: { nome: string; valor: string; sub: string; cor: Cor }[] = [
    {
      nome: "Botoeiras",
      valor: `${s.botoeiras.online} / ${s.botoeiras.total}`,
      sub: s.botoeiras.offline ? `${s.botoeiras.offline} sem sinal` : "todas com sinal",
      cor: s.botoeiras.offline ? "laranja" : "verde",
    },
    {
      nome: "Conexão com as botoeiras",
      valor: s.broker.conectado ? "Online" : "Fora do ar",
      sub: s.broker.quedas24h
        ? `${contagem(s.broker.quedas24h, "queda", "quedas")} em 24 h`
        : `sem quedas em 24 h`,
      cor: s.broker.conectado ? (s.broker.quedas24h ? "laranja" : "verde") : "vermelho",
    },
    {
      nome: "Banco de dados",
      valor: s.banco.ok ? "Online" : "Com problema",
      sub: `${s.banco.latenciaMs} ms · ${bytes(s.banco.tamanhoBytes)}`,
      cor: s.banco.ok ? (s.banco.latenciaMs > 200 ? "laranja" : "verde") : "vermelho",
    },
    {
      nome: "Tempo real",
      valor: numero(s.tempoReal.conexoes),
      sub: `telas conectadas, de ${contagem(s.tempoReal.pessoas, "pessoa", "pessoas")}`,
      cor: "verde",
    },
    {
      nome: "Aviso no celular",
      valor: entregues === null ? "—" : pct(entregues),
      sub: s.push.envios24h
        ? `entregues de ${numero(s.push.envios24h)} em 24 h`
        : "nenhum envio em 24 h",
      cor: entregues !== null && entregues < 95 ? "laranja" : "verde",
    },
  ];
  return (
    <Painel>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5">
        {partes.map((p) => (
          <Card key={p.nome} className="gap-2.5">
            <div className="topo">
              <span className="t-corpo-sm suave">{p.nome}</span>
              <Ponto cor={p.cor} />
            </div>
            <div className="caixa">
              <div className="flex flex-col gap-0.5">
                <span className="n-lg">{p.valor}</span>
                <span className="t-legenda">{p.sub}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </Painel>
  );
}

function Ocorrencias({ s }: { s: SaudeSistemaDto }) {
  const itens = [
    ...s.botoeiras.offlineAgora.map((b) => ({
      chave: `off-${b.sala.id}`,
      cor: "laranja" as Cor,
      texto: `Botoeira da ${b.sala.nome} sem sinal`,
      detalhe: b.ultimoSinalEm ? `Último sinal ${ha(b.ultimoSinalEm)}` : "Nunca deu sinal",
      em: b.ultimoSinalEm,
    })),
    ...(s.push.ultimoErro
      ? [
          {
            chave: "push",
            cor: "laranja" as Cor,
            texto: "Um aviso no celular falhou",
            detalhe: `${s.push.ultimoErro.erro}${s.push.invalidos24h ? ` · ${contagem(s.push.invalidos24h, "aparelho removido", "aparelhos removidos")} (app desinstalado)` : ""}`,
            em: s.push.ultimoErro.em,
          },
        ]
      : []),
    ...s.incidentes.map((i, n) => {
      const o = OCORRENCIA[i.tipo] ?? { texto: i.tipo.replace(/_/g, " "), cor: "cinza" as Cor };
      const d = i.dados ?? {};
      const tarefa = typeof d.tarefa === "string" ? (TAREFA[d.tarefa] ?? d.tarefa) : null;
      return {
        chave: `inc-${n}`,
        cor: o.cor,
        texto: o.texto,
        detalhe: [tarefa, typeof d.erro === "string" ? d.erro : null].filter(Boolean).join(" · "),
        em: i.criadoEm,
      };
    }),
  ];
  return (
    <section className="painel xl:col-span-5" aria-label="Ocorrências">
      <span className="t-titulo-sm px-1.5 py-0.5">Ocorrências</span>
      <Card className="gap-3">
        {itens.length === 0 && <span className="t-corpo-sm suave">Nada fora do normal.</span>}
        {itens.slice(0, 12).map((o) => (
          <div key={o.chave} className="linha t-corpo-sm items-start">
            <Ponto cor={o.cor} className="mt-1.5" />
            <span className="flex flex-1 flex-col gap-0.5">
              <span>{o.texto}</span>
              {o.detalhe && <span className="t-legenda">{o.detalhe}</span>}
            </span>
            <span className="t-legenda">{dataHora(o.em)}</span>
          </div>
        ))}
      </Card>
    </section>
  );
}

function Tarefas({ s }: { s: SaudeSistemaDto }) {
  return (
    <section className="painel xl:col-span-7" aria-label="Tarefas agendadas">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Tarefas agendadas</span>
        <span className="t-legenda">
          Aviso no celular:{" "}
          {s.push.latenciaMedianaMs === null
            ? "—"
            : `${numero(s.push.latenciaMedianaMs / 1000, 1)} s`}{" "}
          do chamado até o envio (mediana, 24 h)
        </span>
      </div>
      <Tabela
        larguraMinima={560}
        linhas={s.tarefas}
        chave={(t) => t.tarefa}
        colunas={[
          {
            titulo: "Tarefa",
            largura: "1.6fr",
            celula: (t) => (
              <span className="linha gap-2">
                <Ponto cor={t.ok === false ? "vermelho" : t.ok ? "verde" : "cinza"} />
                {TAREFA[t.tarefa] ?? t.tarefa}
              </span>
            ),
          },
          {
            titulo: "Última vez",
            celula: (t) => <span className="suave">{ha(t.iniciadaEm)}</span>,
          },
          {
            titulo: "Duração",
            largura: "0.7fr",
            celula: (t) => (
              <span className="n suave">
                {t.duracaoMs === null
                  ? "rodando"
                  : t.duracaoMs < 1000
                    ? `${t.duracaoMs} ms`
                    : duracao(t.duracaoMs / 1000)}
              </span>
            ),
          },
          {
            titulo: "Resultado",
            largura: "1.4fr",
            celula: (t) =>
              t.ok === false ? (
                <span className="texto-vermelho">{t.erro ?? "Falhou"}</span>
              ) : (
                <span className="suave">{t.ok ? "Certo" : "Em andamento"}</span>
              ),
          },
        ]}
      />
    </section>
  );
}

function Botoeiras() {
  const consulta = useConsulta(endpoints.listarBotoeiras, undefined, { refetchInterval: 10_000 });
  return (
    <Estado consulta={consulta}>
      {(lista) => (
        <Painel aria-label="Botoeiras">
          <div className="topo px-1.5 py-0.5">
            <span className="t-titulo-sm">Botoeiras</span>
            <span className="t-legenda">
              {lista.filter((b) => b.status === "online").length} de {lista.length} online
            </span>
          </div>
          <Tabela
            larguraMinima={760}
            linhas={[...lista].sort(
              (a, b) => Number(a.status === "online") - Number(b.status === "online"),
            )}
            chave={(b) => b.sala.id}
            colunas={[
              {
                titulo: "Sala",
                celula: (b) => (
                  <Link className="font-medium" to={`/salas/${b.sala.id}`}>
                    {b.sala.nome}
                  </Link>
                ),
              },
              {
                titulo: "Botoeira",
                largura: "0.9fr",
                celula: (b) => <span className="mono suave">{b.sala.codigo}</span>,
              },
              {
                titulo: "Situação",
                largura: "1.2fr",
                celula: (b) => {
                  const e =
                    b.status !== "online"
                      ? { rotulo: "Sem sinal", cor: "tinta" as Cor }
                      : (ESTADO_BOTOEIRA[b.estado ?? "livre"] ?? {
                          rotulo: b.estado ?? "Online",
                          cor: "cinza" as Cor,
                        });
                  return (
                    <span className="linha gap-1.5">
                      <Ponto cor={e.cor} />
                      {e.rotulo}
                    </span>
                  );
                },
              },
              {
                titulo: "Último sinal",
                celula: (b) => (
                  <span className="suave">{b.ultimoSinalEm ? ha(b.ultimoSinalEm) : "Nunca"}</span>
                ),
              },
              {
                titulo: "Online sem cair há",
                celula: (b) => (
                  <span className="n suave">
                    {b.onlineDesde ? duracao(segundosDesde(b.onlineDesde)) : "—"}
                  </span>
                ),
              },
              {
                titulo: "Cadastro",
                largura: "0.8fr",
                celula: (b) =>
                  b.sala.cadastrada ? (
                    <span className="suave">Cadastrada</span>
                  ) : (
                    <Chip cor="laranja">Sem sala</Chip>
                  ),
              },
            ]}
          />
        </Painel>
      )}
    </Estado>
  );
}

export function Saude() {
  const consulta = useConsulta(endpoints.saudeSistema, undefined, { refetchInterval: 10_000 });
  const s = consulta.data;
  const atencao = s
    ? [
        s.botoeiras.offline > 0,
        !s.broker.conectado,
        !s.banco.ok,
        s.tarefas.some((t) => t.ok === false),
        s.push.falhas24h > 0,
      ].filter(Boolean).length
    : 0;
  return (
    <>
      <Topo
        titulo="Saúde do sistema"
        subtitulo={
          s ? `Atualizado a cada 10 s · última leitura ${dataHora(s.geradoEm)}` : undefined
        }
        acoes={
          s &&
          (atencao ? (
            <Chip cor="laranja" className="linha gap-1.5">
              <Ponto cor="laranja" />
              {contagem(atencao, "ponto de atenção", "pontos de atenção")}
            </Chip>
          ) : (
            <Chip cor="verde" className="linha gap-1.5">
              <Ponto cor="verde" />
              Tudo certo
            </Chip>
          ))
        }
      />
      <Estado consulta={consulta}>
        {(d) => (
          <>
            <Partes s={d} />
            <div className="grid items-start gap-5 xl:grid-cols-12">
              <Tarefas s={d} />
              <Ocorrencias s={d} />
            </div>
          </>
        )}
      </Estado>
      <Botoeiras />
    </>
  );
}
