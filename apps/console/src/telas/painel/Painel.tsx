// Painel de parede (tv-painel): a TV da central, em tema escuro, sem nenhum nome de pessoa (o
// servidor garante). Entra por um código de pareamento gerado em Pessoas, e se atualiza pelo
// tempo real (painel.atualizado), com uma leitura de garantia a cada 30 s.
import { mensagemDeErro } from "@botoeira/cliente-api";
import { Botao, Campo, Entrada, Icone, Ponto, Tracos } from "@botoeira/design-system";
import { endpoints, type ChamadoDoPainelDto, type PainelEstadoDto } from "@botoeira/contrato";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { cliente, useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { ProvedorTempoReal, useConexao } from "../../tempoReal";
import { duracao, hora, pct, segundosDesde } from "../../util/formato";
import { useRelogio } from "../operacao/comum";

function Tela({ children, centro }: { children: ReactNode; centro?: boolean }) {
  return (
    <div
      data-tema="escuro"
      className={`raiz flex flex-col gap-7 px-12 py-10 ${centro ? "min-h-screen items-center justify-center" : "h-screen overflow-hidden"}`}
    >
      {children}
    </div>
  );
}

function Parear() {
  const { recarregar } = useSessao();
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await cliente.adotar(
        await cliente.chamar(endpoints.entrarPainel, { corpo: { codigo: codigo.trim() } }),
      );
      await recarregar();
    } catch (err) {
      setErro(mensagemDeErro(err));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <Tela centro>
      <form className="card w-full max-w-md gap-5 p-8" onSubmit={(e) => void enviar(e)}>
        <div className="flex flex-col gap-1">
          <h1 className="t-pagina">Painel de parede</h1>
          <p className="t-corpo-sm suave">
            Digite o código que o administrador gerou em Pessoas, na ficha do painel.
          </p>
        </div>
        <Campo rotulo="Código">
          <Entrada
            required
            autoFocus
            autoComplete="off"
            className="n h-14 text-center text-statement tracking-[0.3em] uppercase"
            minLength={6}
            maxLength={12}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
          />
        </Campo>
        {erro && (
          <p className="t-corpo-sm texto-vermelho" role="alert">
            {erro}
          </p>
        )}
        <Botao type="submit" variante="primario" grande disabled={enviando}>
          {enviando ? "Pareando…" : "Parear esta tela"}
        </Botao>
        <p className="t-legenda">
          O código vale uma vez. Depois, a TV fica conectada sozinha por meses.{" "}
          <Link to="/entrar">Entrar com e-mail</Link>
        </p>
      </form>
    </Tela>
  );
}

function Aguardando({ c, agora }: { c: ChamadoDoPainelDto; agora: number }) {
  const espera = segundosDesde(c.recebidoEm, agora);
  const meta = c.metaRespostaSeg ?? 600;
  const passou = espera > meta;
  return (
    <div className={`card gap-3.5 px-5.5 py-5 ${passou ? "border-orange" : ""}`}>
      <div className="topo">
        <span className="text-[44px] leading-12 font-semibold tracking-tight">{c.sala.nome}</span>
        <span
          className={`n text-[44px] leading-12 font-semibold ${passou ? "text-orange-ink" : ""}`}
        >
          {duracao(espera)}
        </span>
      </div>
      <div className="topo">
        <span className="text-statement">{c.descricao}</span>
        <span className="t-corpo suave">{c.areas.join(", ")}</span>
      </div>
      <Tracos
        valor={espera / (2 * meta)}
        marca={0.5}
        altura={14}
        rotulo={`Esperando há ${duracao(espera)}, meta de ${duracao(meta)}`}
      />
    </div>
  );
}

function ACaminho({ c, agora }: { c: ChamadoDoPainelDto; agora: number }) {
  return (
    <div className="card gap-2.5 px-5.5 py-5">
      <div className="topo">
        <span className="text-[44px] leading-12 font-semibold tracking-tight">{c.sala.nome}</span>
        <span className="n text-statement suave">
          {duracao(segundosDesde(c.assumidoEm ?? c.recebidoEm, agora))}
        </span>
      </div>
      <span className="text-statement">{c.descricao}</span>
      <span className="t-corpo suave">{c.areas.join(", ")}</span>
    </div>
  );
}

function Coluna({
  titulo,
  cor,
  total,
  children,
}: {
  titulo: string;
  cor: "azul" | "laranja";
  total: number;
  children: ReactNode;
}) {
  return (
    <section className="painel min-h-0 gap-3.5 overflow-hidden" aria-label={titulo}>
      <div className="topo px-2 py-1">
        <span className="linha gap-3 text-statement font-semibold">
          <Ponto cor={cor} className="size-3.5" />
          {titulo}
        </span>
        <span className="n text-[44px] leading-12 font-semibold">{total}</span>
      </div>
      {children}
    </section>
  );
}

function Estado({ d }: { d: PainelEstadoDto }) {
  const agora = useRelogio(5_000);
  const conexao = useConexao();
  const emergencias = [...d.aguardando, ...d.aCaminho].filter((c) => c.prioridade === "alta");
  const aguardando = d.aguardando.filter((c) => c.prioridade !== "alta");
  const aCaminho = d.aCaminho.filter((c) => c.prioridade !== "alta");
  const caidas = d.botoeiras.total - d.botoeiras.online;
  return (
    <>
      <div className="topo">
        <div className="linha gap-4">
          <span className="tile size-12">
            <Icone nome="tv" />
          </span>
          <div className="flex flex-col">
            <span className="text-statement font-semibold">Chamados agora</span>
            <span className="t-corpo suave">
              {conexao === "conectado"
                ? "Ao vivo"
                : "Reconectando… os números podem estar atrasados"}
            </span>
          </div>
        </div>
        <div className="linha gap-8">
          <span className="t-corpo linha gap-2.5 suave">
            <Ponto cor={caidas ? "laranja" : "verde"} />
            {d.botoeiras.online} de {d.botoeiras.total} botoeiras online
          </span>
          <span className="n mono text-[44px] leading-12">
            {hora(new Date(agora).toISOString())}
          </span>
        </div>
      </div>

      {emergencias.map((c) => (
        <div
          key={c.id}
          role="alert"
          className="card flex-row items-center gap-7 border-red bg-red-soft px-7 py-6 text-red-ink"
        >
          <span className="tile size-16 bg-red text-on-ink">
            <Icone nome="alerta" />
          </span>
          <div className="flex flex-1 flex-col gap-1">
            <span className="text-[44px] leading-12 font-semibold">
              {c.descricao} na {c.sala.nome}
            </span>
            <span className="text-statement opacity-90">
              {c.status === "a_caminho" ? "Alguém já está a caminho" : "Ninguém assumiu ainda"}
              {[c.sala.andar, c.sala.bloco && `bloco ${c.sala.bloco}`].filter(Boolean).length
                ? ` · ${[c.sala.andar, c.sala.bloco && `bloco ${c.sala.bloco}`].filter(Boolean).join(", ")}`
                : ""}
            </span>
          </div>
          <div className="flex flex-col items-end">
            <span className="n text-[44px] leading-12 font-semibold">
              {duracao(segundosDesde(c.recebidoEm, agora))}
            </span>
            <span className="text-statement opacity-90">desde o pedido</span>
          </div>
        </div>
      ))}

      <div className="grid min-h-0 flex-1 grid-cols-[1.15fr_1fr_0.8fr] gap-6">
        <Coluna titulo="Aguardando" cor="azul" total={aguardando.length}>
          {aguardando.length ? (
            aguardando.slice(0, 5).map((c) => <Aguardando key={c.id} c={c} agora={agora} />)
          ) : (
            <p className="t-corpo suave px-2">Ninguém esperando.</p>
          )}
          {aguardando.length > 5 && (
            <p className="t-corpo suave px-2">e mais {aguardando.length - 5}</p>
          )}
        </Coluna>
        <Coluna titulo="A caminho" cor="laranja" total={aCaminho.length}>
          {aCaminho.slice(0, 5).map((c) => (
            <ACaminho key={c.id} c={c} agora={agora} />
          ))}
          {aCaminho.length > 5 && (
            <p className="t-corpo suave px-2">e mais {aCaminho.length - 5}</p>
          )}
        </Coluna>
        <section className="painel gap-3.5" aria-label="Hoje">
          <span className="px-2 py-1 text-statement font-semibold">Hoje</span>
          <div className="card gap-1.5 px-5.5 py-5">
            <span className="t-corpo suave">Atendidos</span>
            <span className="n text-[44px] leading-12 font-semibold">{d.hoje.atendidos}</span>
          </div>
          <div className="card gap-1.5 px-5.5 py-5">
            <span className="t-corpo suave">Dentro da meta</span>
            <span
              className={`n text-[44px] leading-12 font-semibold ${
                d.hoje.dentroDaMetaPct !== null && d.hoje.dentroDaMetaPct < 80
                  ? "text-orange-ink"
                  : "text-green-ink"
              }`}
            >
              {pct(d.hoje.dentroDaMetaPct)}
            </span>
          </div>
          <div className="card gap-3.5 px-5.5 py-5">
            <span className="t-corpo suave">Em serviço agora</span>
            {d.emServico.map((e) => (
              <div key={e.area} className="topo text-statement">
                <span>{e.area}</span>
                <span className={`n${e.pessoas <= 1 ? " text-orange-ink" : ""}`}>{e.pessoas}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

function Conteudo() {
  const consulta = useConsulta(endpoints.painelEstado, undefined, { refetchInterval: 30_000 });
  if (consulta.error)
    return (
      <Tela centro>
        <p className="text-statement">Sem conexão com o servidor. Tentando de novo…</p>
        <p className="t-corpo suave">{mensagemDeErro(consulta.error)}</p>
      </Tela>
    );
  if (!consulta.data)
    return (
      <Tela centro>
        <p className="text-statement suave">Carregando…</p>
      </Tela>
    );
  return (
    <Tela>
      <Estado d={consulta.data} />
    </Tela>
  );
}

export function Painel() {
  const { eu, pode, sair } = useSessao();
  if (eu === undefined)
    return (
      <Tela centro>
        <p className="text-statement suave">Carregando…</p>
      </Tela>
    );
  if (!eu) return <Parear />;
  if (!pode("painel.ver"))
    return (
      <Tela centro>
        <p className="text-statement">Este usuário não abre o painel de parede.</p>
        <Botao onClick={() => void sair()}>Sair</Botao>
      </Tela>
    );
  return (
    <ProvedorTempoReal key={eu.id}>
      <Conteudo />
    </ProvedorTempoReal>
  );
}
