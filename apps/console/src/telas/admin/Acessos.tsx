// Acessos (ad-acessos): as sessões abertas, as senhas erradas e os acessos negados (quem pediu o
// que não é da sua área). Os números do topo valem para o período escolhido.
import {
  Botao,
  Card,
  Painel,
  Ponto,
  Segmentos,
  Tabela,
  Vazio,
  type Cor,
} from "@botoeira/design-system";
import { endpoints, type AcessoNegadoDto, type SessaoDeUsuarioDto } from "@botoeira/contrato";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { cliente, invalidarPrefixos, useAcao, useConsulta } from "../../api";
import { ErroAcao, Estado, Topo } from "../../ui";
import { contagem, dataHora, ha, hora, numero, segundosDesde } from "../../util/formato";
import { RESULTADO_TENTATIVA } from "./Pessoas";

type Janela = "1" | "7" | "30";
const JANELAS = [
  { valor: "1" as const, rotulo: "Últimas 24 h" },
  { valor: "7" as const, rotulo: "7 dias" },
  { valor: "30" as const, rotulo: "30 dias" },
];

const PLATAFORMA: Record<string, string> = {
  android: "App Android",
  ios: "App iPhone",
  web: "Navegador",
  console: "Console",
  painel: "Painel de parede",
};
const onde = (s: SessaoDeUsuarioDto) =>
  [s.plataforma ? (PLATAFORMA[s.plataforma] ?? s.plataforma) : "Aparelho", s.rotulo]
    .filter(Boolean)
    .join(" · ");

const DIA = 86_400;
function corDaSessao(s: SessaoDeUsuarioDto): Cor {
  const parada = segundosDesde(s.ultimoUsoEm);
  if (parada < 3600) return "verde";
  return parada > 30 * DIA ? "laranja" : "cinza";
}

const VERBO: Record<string, string> = {
  ver: "Abriu",
  assumir: "Tentou assumir",
  concluir: "Tentou concluir",
  transferir: "Tentou transferir",
  cancelar: "Tentou cancelar",
  resolver: "Tentou resolver",
  aprovar: "Tentou aprovar",
  recusar: "Tentou recusar",
  filtrar: "Filtrou por",
};
const RECURSO: Record<string, string> = {
  chamado: "um chamado de outra área",
  aviso: "um aviso de outra área",
  achado: "um achado de outra área",
  area: "uma área fora da sua",
  sala: "uma sala de outra área",
  aprovacao: "um cadastro de outra área",
  configuracao: "uma configuração de outra área",
};
const descrever = (n: AcessoNegadoDto) =>
  `${VERBO[n.acao] ?? n.acao} ${RECURSO[n.recurso] ?? n.recurso}`;

function Sessoes({ lista }: { lista: SessaoDeUsuarioDto[] }) {
  const qc = useQueryClient();
  const encerrar = useAcao(endpoints.adminEncerrarSessao, ["/admin/acessos", "/admin/usuarios"]);
  const [limpando, setLimpando] = useState<{ feitas: number; erro?: unknown } | null>(null);
  const paradas = lista.filter((s) => segundosDesde(s.ultimoUsoEm) > 30 * DIA && !s.atual);
  async function encerrarParadas() {
    let feitas = 0;
    setLimpando({ feitas });
    try {
      for (const s of paradas) {
        await cliente.chamar(endpoints.adminEncerrarSessao, { params: { id: s.id } });
        setLimpando({ feitas: ++feitas });
      }
      setLimpando(null);
    } catch (erro) {
      setLimpando({ feitas, erro });
    } finally {
      await invalidarPrefixos(qc, ["/admin/acessos", "/admin/usuarios"]);
    }
  }
  return (
    <section
      className="painel xl:col-span-7"
      aria-label="Sessões abertas"
      data-tutorial="acessos-sessoes"
    >
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Sessões abertas</span>
        {paradas.length > 0 && (
          <Botao className="h-7" disabled={!!limpando} onClick={() => void encerrarParadas()}>
            {limpando
              ? `Encerrando ${limpando.feitas} de ${paradas.length}…`
              : `Encerrar as paradas há 30 dias (${paradas.length})`}
          </Botao>
        )}
      </div>
      <ErroAcao erro={limpando?.erro ?? encerrar.error} />
      <Tabela
        larguraMinima={620}
        linhas={lista}
        chave={(s) => s.id}
        vazio={<Vazio titulo="Nenhuma sessão aberta" />}
        colunas={[
          {
            titulo: "Pessoa",
            largura: "1.4fr",
            celula: (s) => (
              <span className="linha gap-2 font-medium">
                <Ponto cor={corDaSessao(s)} />
                {s.usuario.nome}
              </span>
            ),
          },
          {
            titulo: "Onde",
            largura: "1.2fr",
            celula: (s) => <span className="suave">{onde(s)}</span>,
          },
          {
            titulo: "Desde",
            celula: (s) => <span className="suave">{dataHora(s.iniciadaEm)}</span>,
          },
          {
            titulo: "Última vez",
            largura: "0.9fr",
            celula: (s) => <span className="suave">{ha(s.ultimoUsoEm)}</span>,
          },
          {
            titulo: "",
            largura: "90px",
            celula: (s) =>
              s.atual ? (
                <span className="t-legenda">Esta</span>
              ) : (
                <Botao
                  variante="suave"
                  className="h-6.5"
                  aria-label={`Encerrar a sessão de ${s.usuario.nome}`}
                  disabled={encerrar.isPending}
                  onClick={() => encerrar.mutate({ params: { id: s.id } })}
                >
                  Encerrar
                </Botao>
              ),
          },
        ]}
      />
      <p className="t-legenda px-1.5">
        Verde: usada na última hora. Laranja: parada há mais de 30 dias. Encerrar desconecta o
        aparelho na hora.
      </p>
    </section>
  );
}

export function Acessos() {
  const [janela, setJanela] = useState<Janela>("1");
  const de = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - Number(janela));
    return d;
  }, [janela]);
  const sessoes = useConsulta(endpoints.adminListarSessoes);
  const porPessoa = useConsulta(endpoints.adminTentativasLogin, {
    consulta: { agrupar: "usuario", de },
  });
  const porIp = useConsulta(endpoints.adminTentativasLogin, { consulta: { agrupar: "ip", de } });
  const negados = useConsulta(endpoints.adminAcessosNegados, { consulta: { de, limite: 200 } });

  const s = sessoes.data ?? [];
  const conectadas = s.filter((x) => segundosDesde(x.ultimoUsoEm) < 3600);
  const noApp = conectadas.filter((x) => x.plataforma === "android" || x.plataforma === "ios");
  const pessoas = new Set(s.map((x) => x.usuario.id)).size;
  const tentativas = porPessoa.data ?? [];
  const bloqueios = tentativas.filter((t) => (t.porResultado.bloqueado ?? 0) > 0).length;
  const n = negados.data ?? [];
  const porQuem = new Map<string, number>();
  n.forEach((x) => x.usuario && porQuem.set(x.usuario.id, (porQuem.get(x.usuario.id) ?? 0) + 1));
  const maisDeUmaVez = Math.max(0, ...porQuem.values());
  const enderecos = (porIp.data ?? []).filter((t) => t.total >= 10 && !t.usuario);

  const kpis = [
    {
      rotulo: "Conectadas na última hora",
      valor: numero(new Set(conectadas.map((x) => x.usuario.id)).size),
      sub: `${noApp.length} no app, ${conectadas.length - noApp.length} no navegador ou na TV`,
    },
    {
      rotulo: "Sessões abertas",
      valor: numero(s.length),
      sub: `de ${contagem(pessoas, "pessoa", "pessoas")}`,
    },
    {
      rotulo: "Erraram a senha",
      valor: numero(tentativas.length),
      sub: bloqueios
        ? `${contagem(bloqueios, "chegou", "chegaram")} ao bloqueio`
        : "nenhum bloqueio",
      alerta: bloqueios > 0,
    },
    {
      rotulo: "Acessos negados",
      valor: numero(n.length),
      sub: maisDeUmaVez > 1 ? `${maisDeUmaVez} da mesma pessoa` : "nenhuma repetição",
      alerta: n.length > 0,
    },
  ];

  return (
    <>
      <Topo
        titulo="Acessos"
        subtitulo="Quem está conectado, o que foi negado e quem errou a senha"
        acoes={<Segmentos rotulo="Período" opcoes={JANELAS} valor={janela} aoMudar={setJanela} />}
      />
      <Painel>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {kpis.map((k) => (
            <Card key={k.rotulo} className="gap-2.5">
              <span className="t-corpo-sm suave">{k.rotulo}</span>
              <div className="caixa">
                <div className="flex flex-col gap-0.5">
                  <span className={`n-lg${k.alerta ? " text-orange-ink" : ""}`}>{k.valor}</span>
                  <span className="t-legenda">{k.sub}</span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </Painel>

      <div className="grid items-start gap-5 xl:grid-cols-12">
        <Estado consulta={sessoes}>{(lista) => <Sessoes lista={lista} />}</Estado>

        <div className="flex flex-col gap-5 xl:col-span-5">
          <section className="painel" aria-label="Senhas erradas">
            <div className="topo px-1.5 py-0.5">
              <span className="t-titulo-sm">Senhas erradas</span>
              <span className="t-legenda">Bloqueio de 15 min após 5 erros</span>
            </div>
            <Card className="gap-2.5">
              <Estado consulta={porPessoa}>
                {(lista) =>
                  lista.length ? (
                    lista.slice(0, 12).map((t) => {
                      const bloqueou = (t.porResultado.bloqueado ?? 0) > 0;
                      const detalhe = Object.entries(t.porResultado)
                        .map(([r, q]) => `${q} · ${RESULTADO_TENTATIVA[r] ?? r}`)
                        .join(", ");
                      return (
                        <div key={t.chave} className="linha t-corpo-sm flex-wrap">
                          <Ponto cor={bloqueou || t.total >= 5 ? "vermelho" : "cinza"} />
                          <span className="min-w-40 flex-1">
                            {t.usuario?.nome ?? t.email ?? "E-mail desconhecido"}
                          </span>
                          <span className="t-legenda">{detalhe}</span>
                          <span className="t-legenda w-12 text-right">{hora(t.ultimaEm)}</span>
                        </div>
                      );
                    })
                  ) : (
                    <span className="t-corpo-sm suave">Ninguém errou a senha no período.</span>
                  )
                }
              </Estado>
              {enderecos.map((t) => (
                <div key={t.chave} className="caixa t-corpo-sm">
                  {t.total} erros do endereço {t.ip ?? "desconhecido"}, para e-mails diferentes.
                  {(t.porResultado.limite_ip ?? 0) > 0 && " O endereço foi limitado."}
                </div>
              ))}
            </Card>
          </section>

          <section className="painel" aria-label="Acessos negados">
            <div className="topo px-1.5 py-0.5">
              <span className="t-titulo-sm">Acessos negados</span>
              <span className="t-legenda">Pediu o que não é da área</span>
            </div>
            <Card className="gap-2.5">
              <Estado consulta={negados}>
                {(lista) =>
                  lista.length ? (
                    lista.slice(0, 20).map((x) => (
                      <div key={x.id} className="flex flex-col gap-0.5">
                        <div className="topo t-corpo-sm">
                          <span className="font-medium">{x.usuario?.nome ?? "Sem sessão"}</span>
                          <span className="t-legenda">{dataHora(x.criadoEm)}</span>
                        </div>
                        <span className="t-legenda">
                          {descrever(x)}
                          {x.ip ? ` · ${x.ip}` : ""}
                        </span>
                      </div>
                    ))
                  ) : (
                    <span className="t-corpo-sm suave">Nenhum acesso negado no período.</span>
                  )
                }
              </Estado>
              <p className="t-legenda">
                Uma tentativa isolada costuma ser um link antigo. Várias seguidas da mesma pessoa
                merecem uma conversa.
              </p>
            </Card>
          </section>
        </div>
      </div>
    </>
  );
}
