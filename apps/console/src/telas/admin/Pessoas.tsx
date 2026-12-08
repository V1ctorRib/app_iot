// Pessoas (ad-pessoas): os cadastros aguardando aprovação, a lista com filtros e ações em lote, e a
// ficha da pessoa ao lado. O líder vê só as aprovações das suas áreas; o resto é do administrador.
import { mensagemDeErro } from "@botoeira/cliente-api";
import {
  AreaDeTexto,
  Avatar,
  Banner,
  Botao,
  Campo,
  Card,
  Chip,
  Contador,
  Divisor,
  Entrada,
  Gaveta,
  Painel,
  Ponto,
  Selecao,
  Vazio,
} from "@botoeira/design-system";
import {
  endpoints,
  type AprovacaoDto,
  type LinkUsoUnicoDto,
  type Perfil,
  type SituacaoUsuario,
  type UsuarioAdminDto,
} from "@botoeira/contrato";
import { useState, type ReactNode } from "react";
import { useAcao, useConsulta } from "../../api";
import { useSessao } from "../../sessao";
import { ErroAcao, Estado, Topo } from "../../ui";
import { contagem, dataHora, duracao, ha, hora, PERFIS } from "../../util/formato";

const INVALIDA = ["/admin/usuarios", "/aprovacoes", "/admin/acessos", "/admin/auditoria"];

const COR_PERFIL: Partial<Record<Perfil, "azul" | "roxo" | "tinta">> = {
  lider: "azul",
  gestor: "roxo",
  administrador: "tinta",
};

export const SITUACAO: Record<
  SituacaoUsuario,
  { rotulo: string; cor: "verde" | "laranja" | "vermelho" | "cinza" | "azul" }
> = {
  ativo: { rotulo: "Ativa", cor: "verde" },
  pendente: { rotulo: "Aguardando aprovação", cor: "laranja" },
  convidado: { rotulo: "Convite enviado", cor: "azul" },
  bloqueado: { rotulo: "Bloqueada", cor: "vermelho" },
  desativado: { rotulo: "Desativada", cor: "cinza" },
  recusado: { rotulo: "Recusada", cor: "cinza" },
};

const PLATAFORMA: Record<string, string> = {
  android: "App Android",
  ios: "App iPhone",
  web: "Navegador",
  console: "Console",
  painel: "Painel de parede",
};
/** Só as tentativas que falharam ficam registradas. */
export const RESULTADO_TENTATIVA: Record<string, string> = {
  senha_errada: "Senha errada",
  email_desconhecido: "E-mail desconhecido",
  bloqueado: "Tentou com a conta bloqueada",
  inativo: "Conta desativada",
  limite_ip: "Muitas tentativas do mesmo endereço",
};

const plataforma = (p: string | null) => (p ? (PLATAFORMA[p] ?? p) : "Aparelho sem nome");

/** Escolha de áreas com caixas de marcar. */
function EscolherAreas({
  valor,
  aoMudar,
  permitidas,
}: {
  valor: string[];
  aoMudar: (ids: string[]) => void;
  permitidas?: string[];
}) {
  const areas = useConsulta(endpoints.listarAreas);
  const lista = (areas.data ?? []).filter((a) => !permitidas || permitidas.includes(a.id));
  return (
    <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
      <legend className="t-legenda mb-1.5">Áreas</legend>
      {lista.map((a) => (
        <label key={a.id} className="linha t-corpo-sm gap-1.5">
          <input
            type="checkbox"
            className="size-4 accent-ink"
            checked={valor.includes(a.id)}
            onChange={(e) =>
              aoMudar(e.target.checked ? [...valor, a.id] : valor.filter((x) => x !== a.id))
            }
          />
          {a.nome}
        </label>
      ))}
    </fieldset>
  );
}

/** O link de uso único (convite ou nova senha), para o administrador copiar e mandar. */
function LinkGerado({ link, titulo }: { link: LinkUsoUnicoDto; titulo: string }) {
  const url = new URL(link.caminho, window.location.origin).toString();
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="card gap-2 border-transparent bg-blue-soft">
      <span className="t-corpo-sm font-medium">{titulo}</span>
      <Entrada readOnly value={url} aria-label={titulo} onFocus={(e) => e.target.select()} />
      <div className="topo">
        <span className="t-legenda">Vale até {dataHora(link.expiraEm)}. Só funciona uma vez.</span>
        <Botao
          className="h-7"
          onClick={() =>
            void navigator.clipboard?.writeText(url).then(
              () => setCopiado(true),
              () => undefined,
            )
          }
        >
          {copiado ? "Copiado" : "Copiar"}
        </Botao>
      </div>
    </div>
  );
}

// ---- Aprovações ----

function Recusar({ a, aoFechar }: { a: AprovacaoDto; aoFechar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const acao = useAcao(endpoints.recusarCadastro, INVALIDA);
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={`Recusar ${a.usuario.nome}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate({ params: { id: a.usuario.id }, corpo: { motivo } }, { onSuccess: aoFechar });
        }}
      >
        <p className="t-corpo-sm suave">
          A pessoa não entra. O cadastro fica no histórico com o motivo.
        </p>
        <Campo rotulo="Motivo">
          <AreaDeTexto
            required
            minLength={3}
            rows={3}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </Campo>
        <ErroAcao erro={acao.error} />
        <Botao type="submit" variante="perigo" disabled={acao.isPending}>
          Recusar cadastro
        </Botao>
      </form>
    </Gaveta>
  );
}

function AprovarComAjustes({ a, aoFechar }: { a: AprovacaoDto; aoFechar: () => void }) {
  const { eu, pode } = useSessao();
  const [areaIds, setAreaIds] = useState(a.areaSolicitada ? [a.areaSolicitada.id] : []);
  const [perfil, setPerfil] = useState<"agente" | "lider">("agente");
  const acao = useAcao(endpoints.aprovarCadastro, INVALIDA);
  const escopo = eu && !eu.escopo.todas ? eu.escopo.areaIds : undefined;
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={`Aprovar ${a.usuario.nome}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate(
            { params: { id: a.usuario.id }, corpo: { areaIds, perfil } },
            { onSuccess: aoFechar },
          );
        }}
      >
        <EscolherAreas valor={areaIds} aoMudar={setAreaIds} permitidas={escopo} />
        {pode("usuarios.gerir") && (
          <Campo rotulo="Perfil">
            <Selecao
              value={perfil}
              onChange={(e) => setPerfil(e.target.value as "agente" | "lider")}
            >
              <option value="agente">Agente</option>
              <option value="lider">Líder de área</option>
            </Selecao>
          </Campo>
        )}
        <ErroAcao erro={acao.error} />
        <Botao type="submit" variante="primario" disabled={acao.isPending || areaIds.length === 0}>
          Aprovar
        </Botao>
      </form>
    </Gaveta>
  );
}

function Aprovacoes() {
  const consulta = useConsulta(endpoints.listarAprovacoes);
  const aprovar = useAcao(endpoints.aprovarCadastro, INVALIDA);
  const [recusando, setRecusando] = useState<AprovacaoDto | null>(null);
  const [ajustando, setAjustando] = useState<AprovacaoDto | null>(null);
  const lista = consulta.data ?? [];
  if (!lista.length) return null;
  return (
    <Painel aria-label="Aguardando aprovação">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm linha gap-2">
          Aguardando aprovação <Contador tinta>{lista.length}</Contador>
        </span>
        <span className="t-legenda">Autocadastro pelo app, com o e-mail do domínio</span>
      </div>
      {lista.map((a) => (
        <div
          key={a.usuario.id}
          className="card flex-row flex-wrap items-center gap-3.5 px-3.5 py-3"
        >
          <Avatar nome={a.usuario.nome} />
          <div className="flex min-w-56 flex-1 flex-col">
            <span className="t-corpo-sm font-medium">{a.usuario.nome}</span>
            <span className="t-legenda">{a.usuario.email}</span>
          </div>
          <span className="t-corpo-sm suave">
            Pediu {a.areaSolicitada ? <Chip>{a.areaSolicitada.nome}</Chip> : "sem área"}
          </span>
          <span className="t-legenda w-28">{ha(a.solicitadoEm)}</span>
          <div className="acoes">
            <Botao onClick={() => setRecusando(a)}>Recusar</Botao>
            <Botao onClick={() => setAjustando(a)}>Ajustar</Botao>
            <Botao
              variante="primario"
              disabled={!a.areaSolicitada || aprovar.isPending}
              onClick={() => aprovar.mutate({ params: { id: a.usuario.id }, corpo: {} })}
            >
              Aprovar como agente
            </Botao>
          </div>
        </div>
      ))}
      <ErroAcao erro={aprovar.error} />
      {recusando && <Recusar a={recusando} aoFechar={() => setRecusando(null)} />}
      {ajustando && <AprovarComAjustes a={ajustando} aoFechar={() => setAjustando(null)} />}
    </Painel>
  );
}

// ---- Convidar ----

function Convidar({ aoFechar }: { aoFechar: () => void }) {
  const [f, setF] = useState({
    nome: "",
    email: "",
    perfil: "agente" as Perfil,
    areaIds: [] as string[],
  });
  const acao = useAcao(endpoints.adminCriarUsuario, INVALIDA);
  const painel = f.perfil === "painel";
  const criado = acao.data;
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo="Convidar pessoa">
      {criado ? (
        <div className="flex flex-col gap-4">
          <p className="t-corpo-sm">
            {criado.usuario.nome} foi cadastrado como {PERFIS[criado.usuario.perfil]}.
          </p>
          {criado.convite ? (
            <LinkGerado link={criado.convite} titulo="Link do convite" />
          ) : (
            <CodigoDoPainel id={criado.usuario.id} />
          )}
          <Botao onClick={aoFechar}>Fechar</Botao>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            acao.mutate({ corpo: f });
          }}
        >
          <p className="t-corpo-sm suave">
            A pessoa recebe um link para criar a própria senha. Você não digita senha de ninguém.
          </p>
          <Campo rotulo={painel ? "Nome do painel (ex.: TV da recepção)" : "Nome"}>
            <Entrada
              required
              minLength={2}
              value={f.nome}
              onChange={(e) => setF({ ...f, nome: e.target.value })}
            />
          </Campo>
          <Campo rotulo="E-mail" ajuda={painel ? "Só para identificar o painel." : undefined}>
            <Entrada
              required
              type="email"
              value={f.email}
              onChange={(e) => setF({ ...f, email: e.target.value })}
            />
          </Campo>
          <Campo rotulo="Perfil">
            <Selecao
              value={f.perfil}
              onChange={(e) => setF({ ...f, perfil: e.target.value as Perfil })}
            >
              {(["agente", "lider", "gestor", "administrador", "painel"] as const).map((p) => (
                <option key={p} value={p}>
                  {PERFIS[p]}
                </option>
              ))}
            </Selecao>
          </Campo>
          {(f.perfil === "agente" || f.perfil === "lider" || painel) && (
            <EscolherAreas valor={f.areaIds} aoMudar={(areaIds) => setF({ ...f, areaIds })} />
          )}
          {painel && (
            <p className="t-legenda">
              O painel entra por código, sem senha. Sem áreas marcadas, mostra todas.
            </p>
          )}
          <ErroAcao erro={acao.error} />
          <Botao type="submit" variante="primario" disabled={acao.isPending}>
            {painel ? "Cadastrar painel" : "Gerar convite"}
          </Botao>
        </form>
      )}
    </Gaveta>
  );
}

function CodigoDoPainel({ id }: { id: string }) {
  const acao = useAcao(endpoints.adminCodigoPainel, ["/admin/auditoria"]);
  if (acao.data)
    return (
      <div className="card items-center gap-1 border-transparent bg-blue-soft">
        <span className="t-legenda">Digite este código na tela do painel</span>
        <span className="n-lg tracking-[0.3em]" aria-label="Código do painel">
          {acao.data.codigo}
        </span>
        <span className="t-legenda">Vale até {hora(acao.data.expiraEm)}.</span>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <Botao onClick={() => acao.mutate({ params: { id } })} disabled={acao.isPending}>
        Gerar código para parear a TV
      </Botao>
      <ErroAcao erro={acao.error} />
    </div>
  );
}

// ---- Ações em lote ----

type AcaoLote = "desativar" | "reativar" | "definir_areas" | "encerrar_sessoes";
const ROTULO_LOTE: Record<AcaoLote, string> = {
  definir_areas: "Mudar área",
  encerrar_sessoes: "Encerrar sessões",
  desativar: "Desativar",
  reativar: "Reativar",
};

function Lote({
  ids,
  acaoLote,
  aoFechar,
}: {
  ids: string[];
  acaoLote: AcaoLote;
  aoFechar: (feito: boolean) => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [areaIds, setAreaIds] = useState<string[]>([]);
  const acao = useAcao(endpoints.adminLoteUsuarios, INVALIDA);
  const r = acao.data;
  return (
    <Gaveta
      aberta
      aoFechar={() => aoFechar(!!r)}
      titulo={`${ROTULO_LOTE[acaoLote]}: ${contagem(ids.length, "pessoa", "pessoas")}`}
    >
      {r ? (
        <div className="flex flex-col gap-3">
          <p className="t-corpo-sm">
            {contagem(r.alterados, "pessoa alterada", "pessoas alteradas")}.
          </p>
          {r.ignorados.length > 0 && (
            <Banner
              cor="laranja"
              titulo={`${contagem(r.ignorados.length, "pessoa ficou", "pessoas ficaram")} de fora`}
              texto={r.ignorados.map((i) => i.motivo).join(" · ")}
            />
          )}
          <p className="t-legenda">
            Tudo foi para a auditoria no mesmo lote, e pode ser desfeito lá.
          </p>
          <Botao onClick={() => aoFechar(true)}>Fechar</Botao>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            acao.mutate({
              corpo: {
                ids,
                acao: acaoLote,
                motivo,
                ...(acaoLote === "definir_areas" ? { areaIds } : {}),
              },
            });
          }}
        >
          {acaoLote === "definir_areas" && (
            <>
              <EscolherAreas valor={areaIds} aoMudar={setAreaIds} />
              <p className="t-legenda">As áreas marcadas substituem as que cada pessoa tem hoje.</p>
            </>
          )}
          {acaoLote === "desativar" && (
            <p className="t-corpo-sm suave">
              As sessões são encerradas e os turnos fechados. O histórico continua com os nomes.
            </p>
          )}
          <Campo rotulo="Motivo (vai para a auditoria)">
            <AreaDeTexto
              required
              minLength={3}
              rows={2}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </Campo>
          <ErroAcao erro={acao.error} />
          <Botao
            type="submit"
            variante={acaoLote === "desativar" ? "perigo" : "primario"}
            disabled={acao.isPending || (acaoLote === "definir_areas" && !areaIds.length)}
          >
            {ROTULO_LOTE[acaoLote]}
          </Botao>
        </form>
      )}
    </Gaveta>
  );
}

// ---- Ficha ----

function Linha({ ponto, texto, nota }: { ponto?: boolean; texto: ReactNode; nota: ReactNode }) {
  return (
    <div className="linha t-corpo-sm">
      <Ponto cor={ponto ? "verde" : "cinza"} />
      <span className="flex-1">{texto}</span>
      <span className="t-legenda">{nota}</span>
    </div>
  );
}

function EditarPessoa({ u, aoFechar }: { u: UsuarioAdminDto; aoFechar: () => void }) {
  const [f, setF] = useState({
    nome: u.nome,
    perfil: u.perfil,
    areaIds: u.areas.map((a) => a.id),
    motivo: "",
  });
  const acao = useAcao(endpoints.adminAlterarUsuario, INVALIDA);
  return (
    <Gaveta aberta aoFechar={aoFechar} titulo={`Editar ${u.nome}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          acao.mutate(
            {
              params: { id: u.id },
              corpo: { ...f, motivo: f.motivo || undefined },
            },
            { onSuccess: aoFechar },
          );
        }}
      >
        <Campo rotulo="Nome">
          <Entrada
            required
            minLength={2}
            value={f.nome}
            onChange={(e) => setF({ ...f, nome: e.target.value })}
          />
        </Campo>
        <Campo rotulo="Perfil">
          <Selecao
            value={f.perfil}
            onChange={(e) => setF({ ...f, perfil: e.target.value as Perfil })}
          >
            {(["agente", "lider", "gestor", "administrador", "painel"] as const).map((p) => (
              <option key={p} value={p}>
                {PERFIS[p]}
              </option>
            ))}
          </Selecao>
        </Campo>
        <EscolherAreas valor={f.areaIds} aoMudar={(areaIds) => setF({ ...f, areaIds })} />
        <p className="t-legenda">
          Mudar perfil ou área reconecta a pessoa com as permissões novas. Um turno aberto em área
          retirada é fechado.
        </p>
        <Campo rotulo="Motivo (vai para a auditoria)">
          <Entrada value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} />
        </Campo>
        <ErroAcao erro={acao.error} />
        <Botao type="submit" variante="primario" disabled={acao.isPending}>
          Salvar
        </Botao>
      </form>
    </Gaveta>
  );
}

function Ficha({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const consulta = useConsulta(endpoints.adminFichaUsuario, { params: { id } });
  const desbloquear = useAcao(endpoints.adminDesbloquearUsuario, INVALIDA);
  const encerrar = useAcao(endpoints.adminEncerrarSessoesUsuario, INVALIDA);
  const desativar = useAcao(endpoints.adminDesativarUsuario, INVALIDA);
  const reativar = useAcao(endpoints.adminReativarUsuario, INVALIDA);
  const redefinir = useAcao(endpoints.adminGerarRedefinicao, ["/admin/auditoria"]);
  const convite = useAcao(endpoints.adminGerarConvite, ["/admin/auditoria"]);
  const [editando, setEditando] = useState(false);
  const erro =
    desbloquear.error ?? encerrar.error ?? desativar.error ?? reativar.error ?? redefinir.error;
  return (
    <aside className="painel xl:col-span-4" aria-label="Ficha">
      <div className="topo px-1.5 py-0.5">
        <span className="t-titulo-sm">Ficha</span>
        <Botao variante="suave" soIcone aria-label="Fechar a ficha" onClick={aoFechar}>
          ×
        </Botao>
      </div>
      <Estado consulta={consulta}>
        {({ usuario: u, ...d }) => (
          <Card className="gap-3.5">
            <div className="linha gap-3">
              <Avatar nome={u.nome} className="size-11 text-body-sm" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="t-titulo-sm">{u.nome}</span>
                <span className="t-legenda truncate">{u.email}</span>
              </div>
              <Botao className="h-7" onClick={() => setEditando(true)}>
                Editar
              </Botao>
            </div>
            {u.bloqueadoAte && (
              <div className="card gap-1.5 border-transparent bg-red-soft px-3 py-2.5">
                <span className="t-corpo-sm font-medium text-red-ink">
                  Bloqueada por senha errada
                </span>
                <span className="t-legenda text-red-ink">
                  Libera sozinha às {hora(u.bloqueadoAte)}
                </span>
                <Botao
                  className="h-7 self-start"
                  disabled={desbloquear.isPending}
                  onClick={() => desbloquear.mutate({ params: { id }, corpo: {} })}
                >
                  Desbloquear agora
                </Botao>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <span className="t-legenda">Perfil</span>
                <span>
                  <Chip cor={COR_PERFIL[u.perfil]}>{PERFIS[u.perfil]}</Chip>
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="t-legenda">Situação</span>
                <span className="linha t-corpo-sm gap-1.5">
                  <Ponto cor={SITUACAO[u.situacao].cor} />
                  {SITUACAO[u.situacao].rotulo}
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <span className="t-legenda">Áreas</span>
              <div className="linha flex-wrap gap-1.5">
                {u.areas.length ? (
                  u.areas.map((a) => <Chip key={a.id}>{a.nome}</Chip>)
                ) : (
                  <span className="t-corpo-sm suave">
                    {u.perfil === "gestor" || u.perfil === "administrador" ? "Todas" : "Nenhuma"}
                  </span>
                )}
              </div>
            </div>
            <Divisor />
            <span className="t-legenda">Aparelhos com aviso no celular</span>
            {d.dispositivos.length ? (
              d.dispositivos.map((x, i) => (
                <Linha key={i} ponto texto={plataforma(x.plataforma)} nota={ha(x.ultimoUso)} />
              ))
            ) : (
              <span className="t-corpo-sm suave">Nenhum</span>
            )}
            <span className="t-legenda">Sessões abertas</span>
            {d.sessoes.length ? (
              d.sessoes.map((s) => (
                <Linha
                  key={s.id}
                  texto={[plataforma(s.plataforma), s.rotulo].filter(Boolean).join(" · ")}
                  nota={ha(s.ultimoUsoEm)}
                />
              ))
            ) : (
              <span className="t-corpo-sm suave">Nenhuma</span>
            )}
            <Divisor />
            <div className="topo t-legenda">
              <span>Chamados atendidos em 30 dias</span>
              <span className="n text-ink">{d.chamados30d.atendidos}</span>
            </div>
            {d.chamados30d.atendidos > 0 && (
              <div className="topo t-legenda">
                <span>Resposta média · atendimento médio</span>
                <span className="n text-ink">
                  {duracao(d.chamados30d.mediaRespostaSeg)} ·{" "}
                  {duracao(d.chamados30d.mediaAtendimentoSeg)}
                </span>
              </div>
            )}
            {u.perfil === "painel" ? (
              <CodigoDoPainel id={id} />
            ) : (
              <>
                {redefinir.data && (
                  <LinkGerado link={redefinir.data} titulo="Link para criar a senha nova" />
                )}
                {convite.data && <LinkGerado link={convite.data} titulo="Link do convite" />}
              </>
            )}
            <div className="acoes flex-wrap">
              {u.situacao === "convidado" ? (
                <Botao onClick={() => convite.mutate({ params: { id } })}>Novo convite</Botao>
              ) : (
                u.perfil !== "painel" &&
                u.ativo && (
                  <Botao
                    disabled={redefinir.isPending}
                    onClick={() => redefinir.mutate({ params: { id } })}
                  >
                    Redefinir senha
                  </Botao>
                )
              )}
              {d.sessoes.length > 0 && (
                <Botao
                  disabled={encerrar.isPending}
                  onClick={() => encerrar.mutate({ params: { id }, corpo: {} })}
                >
                  Encerrar sessões
                </Botao>
              )}
              {u.ativo ? (
                <Botao
                  variante="perigo"
                  disabled={desativar.isPending}
                  onClick={() => desativar.mutate({ params: { id }, corpo: {} })}
                >
                  Desativar
                </Botao>
              ) : (
                <Botao
                  disabled={reativar.isPending}
                  onClick={() => reativar.mutate({ params: { id }, corpo: {} })}
                >
                  Reativar
                </Botao>
              )}
            </div>
            {erro && <p className="t-corpo-sm texto-vermelho">{mensagemDeErro(erro)}</p>}
            <span className="t-legenda">
              Desativar não apaga o histórico. Os chamados atendidos continuam com o nome.
            </span>
            {d.tentativas.length > 0 && (
              <>
                <Divisor />
                <span className="t-legenda">Últimas tentativas que falharam</span>
                {d.tentativas.slice(0, 5).map((t, i) => (
                  <div key={i} className="linha t-corpo-sm">
                    <Ponto cor="vermelho" />
                    <span className="flex-1">
                      {RESULTADO_TENTATIVA[t.resultado] ?? t.resultado}
                    </span>
                    <span className="t-legenda">{dataHora(t.criadoEm)}</span>
                  </div>
                ))}
              </>
            )}
            {d.historico.length > 0 && (
              <>
                <Divisor />
                <span className="t-legenda">Mudanças no cadastro</span>
                {d.historico.slice(0, 6).map((h) => (
                  <div key={h.id} className="flex flex-col">
                    <span className="t-corpo-sm">
                      {h.acao.replace(/^usuario\./, "").replace(/_/g, " ")}
                    </span>
                    <span className="t-legenda">
                      {dataHora(h.criadoEm)} · {h.ator?.nome ?? "Sistema"}
                      {h.motivo ? ` · ${h.motivo}` : ""}
                    </span>
                  </div>
                ))}
              </>
            )}
            {editando && <EditarPessoa u={u} aoFechar={() => setEditando(false)} />}
          </Card>
        )}
      </Estado>
    </aside>
  );
}

// ---- Lista ----

function Lista() {
  const [filtro, setFiltro] = useState({
    q: "",
    perfil: "",
    areaId: "",
    situacao: "ativo",
  });
  const [limite, setLimite] = useState(50);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [lote, setLote] = useState<AcaoLote | null>(null);
  const [convidando, setConvidando] = useState(false);
  const areas = useConsulta(endpoints.listarAreas);
  const todos = useConsulta(endpoints.adminListarUsuarios, { consulta: {} });
  const consulta = useConsulta(endpoints.adminListarUsuarios, {
    consulta: {
      ...(filtro.q.trim() ? { q: filtro.q.trim() } : {}),
      ...(filtro.perfil ? { perfil: filtro.perfil as Perfil } : {}),
      ...(filtro.areaId ? { areaId: filtro.areaId } : {}),
      ...(filtro.situacao ? { situacao: filtro.situacao as SituacaoUsuario } : {}),
      limite: Math.min(limite, 500),
    },
  });
  const t = todos.data ?? [];
  const ativas = t.filter((u) => u.situacao === "ativo").length;
  const pendentes = t.filter((u) => u.situacao === "pendente").length;
  const marcar = (id: string, sim: boolean) =>
    setMarcados((m) => (sim ? [...m, id] : m.filter((x) => x !== id)));
  const grade = "24px 1.8fr 0.9fr 1.3fr 1fr 0.9fr";
  return (
    <>
      <Topo
        titulo="Pessoas"
        subtitulo={
          todos.data
            ? `${contagem(t.length, "pessoa", "pessoas")} · ${contagem(ativas, "ativa", "ativas")}${pendentes ? ` · ${pendentes} aguardando aprovação` : ""}`
            : undefined
        }
        acoes={
          <Botao variante="primario" onClick={() => setConvidando(true)}>
            Convidar pessoa
          </Botao>
        }
      />
      <Aprovacoes />
      <div className="grid items-start gap-5 xl:grid-cols-12">
        <div
          className={`flex flex-col gap-3 ${aberta ? "xl:col-span-8" : "xl:col-span-12"}`}
          data-tutorial="pessoas-lista"
        >
          <div className="grid gap-2.5 md:grid-cols-[2fr_repeat(3,minmax(0,1fr))]">
            <Campo rotulo="Buscar">
              <Entrada
                type="search"
                placeholder="Nome ou e-mail"
                value={filtro.q}
                onChange={(e) => setFiltro({ ...filtro, q: e.target.value })}
              />
            </Campo>
            <Campo rotulo="Perfil">
              <Selecao
                value={filtro.perfil}
                onChange={(e) => setFiltro({ ...filtro, perfil: e.target.value })}
              >
                <option value="">Todos</option>
                {Object.entries(PERFIS).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <Campo rotulo="Área">
              <Selecao
                value={filtro.areaId}
                onChange={(e) => setFiltro({ ...filtro, areaId: e.target.value })}
              >
                <option value="">Todas</option>
                {(areas.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </Selecao>
            </Campo>
            <Campo rotulo="Situação">
              <Selecao
                value={filtro.situacao}
                onChange={(e) => setFiltro({ ...filtro, situacao: e.target.value })}
              >
                <option value="">Todas</option>
                {Object.entries(SITUACAO).map(([v, s]) => (
                  <option key={v} value={v}>
                    {s.rotulo}
                  </option>
                ))}
              </Selecao>
            </Campo>
          </div>

          {marcados.length > 0 && (
            <div className="pilula flex-wrap gap-2.5 bg-ink text-surface" role="toolbar">
              <span className="t-corpo-sm flex-1">
                {contagem(marcados.length, "pessoa selecionada", "pessoas selecionadas")}
              </span>
              {(Object.keys(ROTULO_LOTE) as AcaoLote[]).map((a) => (
                <Botao key={a} className="h-7" onClick={() => setLote(a)}>
                  {ROTULO_LOTE[a]}
                </Botao>
              ))}
              <Botao className="h-7" variante="suave" onClick={() => setMarcados([])}>
                Limpar
              </Botao>
            </div>
          )}

          <Estado consulta={consulta}>
            {(lista) => (
              <>
                <div className="painel rolagem">
                  <div className="tabela min-w-[760px]" role="table">
                    <div
                      className="cab tabela-linha"
                      role="row"
                      style={{ gridTemplateColumns: grade }}
                    >
                      <span role="columnheader">
                        <input
                          type="checkbox"
                          className="size-4 accent-ink"
                          aria-label="Marcar todas"
                          checked={lista.length > 0 && lista.every((u) => marcados.includes(u.id))}
                          onChange={(e) =>
                            setMarcados(e.target.checked ? lista.map((u) => u.id) : [])
                          }
                        />
                      </span>
                      <span role="columnheader">Pessoa</span>
                      <span role="columnheader">Perfil</span>
                      <span role="columnheader">Áreas</span>
                      <span role="columnheader">Situação</span>
                      <span role="columnheader">Último acesso</span>
                    </div>
                    {lista.length === 0 && (
                      <Vazio titulo="Ninguém com esses filtros" texto="Tente mudar a situação." />
                    )}
                    {lista.map((u) => (
                      <div
                        key={u.id}
                        role="row"
                        className={`pilula tabela-linha clicavel${aberta === u.id ? " border-line-strong bg-panel-strong" : ""}`}
                        style={{ gridTemplateColumns: grade }}
                        tabIndex={0}
                        onClick={() => setAberta(u.id)}
                        onKeyDown={(e) => e.key === "Enter" && setAberta(u.id)}
                      >
                        <span role="cell" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className="size-4 accent-ink"
                            aria-label={`Marcar ${u.nome}`}
                            checked={marcados.includes(u.id)}
                            onChange={(e) => marcar(u.id, e.target.checked)}
                          />
                        </span>
                        <span role="cell" className="linha min-w-0 gap-2.5">
                          <Avatar nome={u.nome} />
                          <span className="flex min-w-0 flex-col">
                            <span className="t-corpo-sm font-medium">{u.nome}</span>
                            <span className="t-legenda truncate">{u.email}</span>
                          </span>
                        </span>
                        <span role="cell">
                          <Chip cor={COR_PERFIL[u.perfil]}>{PERFIS[u.perfil]}</Chip>
                        </span>
                        <span role="cell" className="t-corpo-sm suave">
                          {u.areas.length
                            ? u.areas.map((a) => a.nome).join(", ")
                            : u.perfil === "gestor" || u.perfil === "administrador"
                              ? "Todas"
                              : "—"}
                        </span>
                        <span role="cell" className="linha t-corpo-sm gap-1.5">
                          <Ponto cor={SITUACAO[u.situacao].cor} />
                          {SITUACAO[u.situacao].rotulo}
                        </span>
                        <span role="cell" className="t-corpo-sm suave">
                          {u.ultimoAcessoEm ? ha(u.ultimoAcessoEm) : "Nunca"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                {lista.length >= limite && (
                  <div className="topo t-legenda">
                    <span>Mostrando {lista.length}</span>
                    <Botao onClick={() => setLimite((l) => l + 100)}>Carregar mais</Botao>
                  </div>
                )}
              </>
            )}
          </Estado>
        </div>
        {aberta && <Ficha key={aberta} id={aberta} aoFechar={() => setAberta(null)} />}
      </div>
      {convidando && <Convidar aoFechar={() => setConvidando(false)} />}
      {lote && (
        <Lote
          ids={marcados}
          acaoLote={lote}
          aoFechar={(feito) => {
            setLote(null);
            if (feito) setMarcados([]);
          }}
        />
      )}
    </>
  );
}

export function Pessoas() {
  const { pode } = useSessao();
  if (pode("usuarios.gerir")) return <Lista />;
  // o líder: só os cadastros das suas áreas
  return (
    <>
      <Topo titulo="Pessoas" subtitulo="Cadastros aguardando a sua aprovação" />
      <SoAprovacoes />
    </>
  );
}

function SoAprovacoes() {
  const consulta = useConsulta(endpoints.listarAprovacoes);
  return (
    <Estado consulta={consulta}>
      {(lista) =>
        lista.length ? (
          <Aprovacoes />
        ) : (
          <Vazio
            titulo="Nenhum cadastro aguardando"
            texto="Quando alguém da sua área se cadastrar pelo app, aparece aqui."
          />
        )
      }
    </Estado>
  );
}
