// Fila (ag-fila): os chamados da área em tempo real. Emergência no topo, os abertos com a barra da
// meta e "A caminho" na mão; Meus e Hoje no mesmo lugar. Líder e gestor veem o escopo deles todo.
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Platform, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { abrirConsole, mensagemDeErro } from "../../../api/cliente";
import {
  useAcaoChamado,
  useAvisosAbertos,
  useChamados,
  useDefinirTurno,
  useMeusChamados,
  useTurno,
} from "../../../api/consultas";
import {
  CartaoAberto,
  FaixaEmergencia,
  LinhaACaminho,
  LinhaConcluido,
} from "../../../componentes/chamados";
import { inicioDoDia, listaHumana, saudacao } from "../../../logica/chamados";
import { useAgora } from "../../../logica/relogio";
import { testarAviso } from "../../../notificacoes/teste";
import { preferenciasLidas, usePreferencias } from "../../../sessao/preferencias";
import { useSessao } from "../../../sessao/SessaoContext";
import { BotaoAjuda, useAlvo, useTutorialAtivo } from "../../../tutorial/Tutorial";
import {
  Avatar,
  Banner,
  Chip,
  Painel,
  Pagina,
  Segmentos,
  T,
  Topo,
  Vazio,
} from "../../../ui/componentes";
import { useTema } from "../../../ui/tema";

type Aba = "abertos" | "meus" | "hoje";

export default function Fila() {
  const { eu, usuario, pode, erroEu, recarregarEu } = useSessao();
  const { c } = useTema();
  const router = useRouter();
  const topo = useSafeAreaInsets().top;
  const agora = useAgora();
  const [aba, setAba] = useState<Aba>("abertos");
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const hoje = useMemo(() => inicioDoDia(), []);

  const atende = pode("chamados.atender");
  const todasAreas = eu?.escopo.todas ?? false;
  const abertos = useChamados({ status: ["aguardando", "a_caminho"], ordem: "fila" });
  const feitos = useChamados({ status: ["atendido"], de: hoje, ordem: "recentes" });
  const meus = useMeusChamados(atende);
  const turno = useTurno(pode("turnos.registrar"));
  const definirTurno = useDefinirTurno();
  const avisos = useAvisosAbertos(pode("avisos.receber"));
  const { aCaminho } = useAcaoChamado();
  const prefs = usePreferencias();
  const tutorialAtivo = useTutorialAtivo();
  const [testeAlarme, setTesteAlarme] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const alvoServico = useAlvo("fila-servico");
  const alvoAbas = useAlvo("fila-abas");
  const alvoConsole = useAlvo("fila-console");
  // quem pulou o teste do alarme no tutorial vê a faixa até testar (vale por aparelho)
  const alarmePendente =
    Platform.OS !== "web" &&
    atende &&
    preferenciasLidas() &&
    !prefs.alarmeTestado &&
    !tutorialAtivo &&
    !!eu &&
    eu.tutoriais.some((t) => t.id === "app");

  const lista = abertos.data ?? [];
  const emergencias = lista.filter((x) => x.prioridade === "alta" && x.status === "aguardando");
  const normais = lista.filter((x) => !(x.prioridade === "alta" && x.status === "aguardando"));
  const atual = aba === "abertos" ? abertos : aba === "meus" ? meus : feitos;
  const erro =
    erroAcao ??
    (abertos.error || feitos.error || erroEu
      ? mensagemDeErro(abertos.error ?? feitos.error ?? erroEu)
      : null);
  const abrir = (id: string) => router.push(`/chamado/${id}`);

  async function assumir(id: string) {
    setErroAcao(null);
    try {
      await aCaminho.mutateAsync(id);
      abrir(id);
    } catch (e) {
      setErroAcao(mensagemDeErro(e));
    }
  }

  const areas = todasAreas
    ? "Todas as áreas"
    : listaHumana((eu?.areas ?? usuario?.areas ?? []).map((a) => a.nome));
  const emServico = turno.data?.emServico;

  const cabecalho = (
    <View style={{ paddingTop: 20 + topo, paddingHorizontal: 16, paddingBottom: 12, gap: 14 }}>
      <Topo>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
          <Avatar nome={usuario?.nome ?? "?"} />
          <View style={{ flex: 1 }}>
            <T v="titleSm" accessibilityRole="header">
              {saudacao()}, {usuario?.nome.split(" ")[0]}
            </T>
            <T v="caption" cor="inkMuted" numberOfLines={1}>
              {areas}
            </T>
          </View>
        </View>
        <BotaoAjuda capitulo="fila" titulo="a fila" />
        {turno.data && (
          <Pressable
            ref={alvoServico}
            collapsable={false}
            onPress={() => router.push("/perfil")}
            accessibilityRole="button"
            accessibilityLabel={`${emServico ? "Em serviço" : "Fora de serviço"}. Abre o perfil`}
          >
            <Chip
              texto={emServico ? "Em serviço" : "Fora de serviço"}
              cor={emServico ? "verde" : "cinza"}
              ponto
              estilo={{ paddingHorizontal: 10, paddingVertical: 6 }}
            />
          </Pressable>
        )}
      </Topo>
      <View ref={alvoAbas} collapsable={false}>
        <Segmentos<Aba>
          rotulo="Que chamados mostrar"
          valor={aba}
          aoMudar={setAba}
          opcoes={[
            { valor: "abertos", rotulo: "Abertos", contagem: lista.length },
            ...(atende
              ? [
                  {
                    valor: "meus" as const,
                    rotulo: "Meus",
                    contagem: meus.data?.emAndamento.length ?? 0,
                  },
                ]
              : []),
            { valor: "hoje", rotulo: "Hoje", contagem: feitos.data?.length ?? 0 },
          ]}
        />
      </View>
    </View>
  );

  return (
    <Pagina
      cabecalho={cabecalho}
      atualizar={
        <RefreshControl
          refreshing={atual.isRefetching}
          onRefresh={() => {
            void atual.refetch();
            void recarregarEu();
          }}
          tintColor={c.ink}
        />
      }
    >
      <Banner tipo="erro" texto={erro} />
      {turno.data && !emServico && (
        <Banner
          tipo="aviso"
          titulo="Você está fora de serviço"
          texto="Os chamados continuam aqui, mas o celular só avisa da emergência, e só se ninguém da área estiver em serviço."
          acao={{
            titulo: definirTurno.isPending ? "Entrando…" : "Entrar em serviço",
            aoTocar: () => definirTurno.mutate(true),
          }}
        />
      )}
      {alarmePendente && (
        <Banner
          tipo="aviso"
          titulo="Teste o alarme deste celular"
          texto="Confira se a emergência toca de verdade aqui. Leva cinco segundos."
          acao={{
            titulo: "Testar agora",
            aoTocar: () => void testarAviso(true).then(setTesteAlarme),
          }}
        />
      )}
      <Banner tipo={testeAlarme?.ok ? "sucesso" : "aviso"} texto={testeAlarme?.mensagem} />
      {Platform.OS === "web" && atende && (
        <Banner texto="Instale o app para receber emergências com o celular bloqueado." />
      )}
      {pode("operacao.ver") && (
        <View ref={alvoConsole} collapsable={false}>
          <Banner
            titulo={avisos.data?.length ? `${avisos.data.length} avisos abertos` : undefined}
            texto="A operação completa, os avisos e a análise ficam no console."
            acao={{ titulo: "Abrir o console", aoTocar: abrirConsole }}
          />
        </View>
      )}

      {emergencias.map((x) => (
        <FaixaEmergencia key={x.id} c={x} agora={agora} aoTocar={() => abrir(x.id)} />
      ))}

      {aba === "abertos" &&
        (normais.length ? (
          <Painel>
            {normais.map((x) =>
              x.status === "aguardando" ? (
                <CartaoAberto
                  key={x.id}
                  c={x}
                  agora={agora}
                  mostrarArea={todasAreas || (eu?.areas.length ?? 0) > 1}
                  aoTocar={() => abrir(x.id)}
                  aCaminho={atende ? () => void assumir(x.id) : undefined}
                  enviando={aCaminho.isPending && aCaminho.variables === x.id}
                />
              ) : (
                <LinhaACaminho
                  key={x.id}
                  c={x}
                  agora={agora}
                  souEu={x.assumidoPor?.id === usuario?.id}
                  aoTocar={() => abrir(x.id)}
                />
              ),
            )}
          </Painel>
        ) : (
          !abertos.isLoading &&
          !emergencias.length && (
            <Vazio titulo="Nenhum chamado aberto" texto="Tudo em ordem por aqui." />
          )
        ))}

      {aba === "meus" &&
        (meus.data?.emAndamento.length ? (
          <Painel>
            {meus.data.emAndamento.map((x) => (
              <LinhaACaminho key={x.id} c={x} agora={agora} souEu aoTocar={() => abrir(x.id)} />
            ))}
          </Painel>
        ) : (
          !meus.isLoading && (
            <Vazio
              titulo="Você não tem chamado em andamento"
              texto={'Toque em "A caminho" num chamado aberto para assumir.'}
            />
          )
        ))}

      {aba === "hoje" &&
        (feitos.data?.length ? (
          <Painel>
            {feitos.data.map((x) => (
              <LinhaConcluido key={x.id} c={x} aoTocar={() => abrir(x.id)} />
            ))}
          </Painel>
        ) : (
          !feitos.isLoading && (
            <Vazio
              titulo="Nenhum chamado concluído hoje"
              texto="Os atendimentos do dia aparecem aqui."
            />
          )
        ))}
    </Pagina>
  );
}
