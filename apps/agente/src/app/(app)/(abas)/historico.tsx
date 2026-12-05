// RF11: historico com filtros por data, sala, area e status, e tempos de resposta/atendimento.
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { mensagemDeErro } from "../../../api/cliente";
import { useAreas, useChamados } from "../../../api/consultas";
import type { StatusChamado } from "../../../api/tipos";
import { CartaoChamado } from "../../../componentes/CartaoChamado";
import { decorrido, inicioDoDia, useAgora } from "../../../componentes/formatos";
import { RelatorioTempos } from "../../../componentes/RelatorioTempos";
import {
  Campo,
  Cartao,
  Estatistica,
  Mensagem,
  Segmentos,
  Titulo,
  Vazio,
  estilos,
} from "../../../componentes/ui";
import { useSessao, veTodasAsAreas } from "../../../sessao/SessaoContext";
import { cores, espaco, useLayout } from "../../../tema";

type Periodo = "hoje" | "7d" | "30d";
type Situacao = "todos" | "atendido" | "cancelado" | "abertos";

const STATUS_POR_SITUACAO: Record<Situacao, StatusChamado[] | undefined> = {
  todos: undefined,
  atendido: ["atendido"],
  cancelado: ["cancelado"],
  abertos: ["aguardando", "a_caminho"],
};

function inicioPeriodo(p: Periodo) {
  if (p === "hoje") return inicioDoDia();
  const d = new Date();
  d.setDate(d.getDate() - (p === "7d" ? 7 : 30));
  return inicioDoDia(d);
}

export default function Historico() {
  const { usuario } = useSessao();
  const { largo, colunas } = useLayout();
  const [periodo, setPeriodo] = useState<Periodo>("7d");
  const [situacao, setSituacao] = useState<Situacao>("todos");
  const [sala, setSala] = useState("");
  const [area, setArea] = useState("");
  const areas = useAreas();
  const filtro = useMemo(
    () => ({
      de: inicioPeriodo(periodo),
      status: STATUS_POR_SITUACAO[situacao],
      sala: sala.trim() || undefined,
      area: area || undefined,
      ordem: "recentes" as const,
    }),
    [periodo, situacao, sala, area],
  );
  const { data, isLoading, isRefetching, refetch, error } = useChamados(filtro, {
    refetchInterval: 60_000,
  });
  const agora = useAgora(60_000);
  const router = useRouter();

  return (
    <FlatList
      key={`col-${colunas}`}
      style={estilos.tela}
      data={data ?? []}
      keyExtractor={(c) => c.id}
      numColumns={colunas}
      columnWrapperStyle={colunas > 1 ? { gap: espaco.m } : undefined}
      contentContainerStyle={estilos.conteudo}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => {
            void refetch();
          }}
          tintColor={cores.primaria}
        />
      }
      ListHeaderComponent={
        <View style={{ gap: espaco.l, marginBottom: espaco.s }}>
          <Titulo
            subtitulo={
              veTodasAsAreas(usuario) ? "Chamados de todas as áreas" : "Chamados da sua área"
            }
          >
            Histórico
          </Titulo>
          <Cartao>
            <Text style={estilos.secao}>Filtros</Text>
            <View style={{ flexDirection: largo ? "row" : "column", gap: espaco.m }}>
              <View style={{ flex: 1 }}>
                <Segmentos<Periodo>
                  valor={periodo}
                  aoMudar={setPeriodo}
                  opcoes={[
                    { valor: "hoje", rotulo: "Hoje" },
                    { valor: "7d", rotulo: "7 dias" },
                    { valor: "30d", rotulo: "30 dias" },
                  ]}
                />
              </View>
              <View style={{ flex: 2 }}>
                <Segmentos<Situacao>
                  valor={situacao}
                  aoMudar={setSituacao}
                  opcoes={[
                    { valor: "todos", rotulo: "Todos" },
                    { valor: "atendido", rotulo: "Atendidos" },
                    { valor: "cancelado", rotulo: "Cancelados" },
                    { valor: "abertos", rotulo: "Abertos" },
                  ]}
                />
              </View>
            </View>
            {veTodasAsAreas(usuario) && (
              <Segmentos<string>
                valor={area}
                aoMudar={setArea}
                opcoes={[
                  { valor: "", rotulo: "Todas" },
                  ...(areas.data ?? []).map((a) => ({ valor: a.codigo, rotulo: a.nome })),
                ]}
              />
            )}
            <Campo
              rotulo="Sala"
              icone="search"
              value={sala}
              onChangeText={setSala}
              autoCapitalize="none"
              placeholder="Código da sala, ex.: sala-03"
            />
          </Cartao>
          <Mensagem texto={error ? mensagemDeErro(error) : null} />
          {data && data.length > 0 && <Resumo dados={data} />}
          {veTodasAsAreas(usuario) && <RelatorioTempos de={filtro.de} />}
          {data && data.length > 0 && <Text style={estilos.secao}>{data.length} chamado(s)</Text>}
        </View>
      }
      ListEmptyComponent={
        isLoading ? undefined : (
          <Vazio
            icone="file-tray-outline"
            texto="Nenhum chamado no período"
            subtitulo="Ajuste os filtros acima."
          />
        )
      }
      renderItem={({ item }) => (
        <View style={{ flex: 1 / colunas, minWidth: 0, gap: 4 }}>
          <CartaoChamado
            c={item}
            agora={agora}
            aoTocar={() => router.push(`/chamado/${item.id}`)}
          />
          {(item.assumidoEm || item.concluidoEm) && (
            <Text style={[estilos.textoSuave, { paddingHorizontal: espaco.s }]}>
              {item.assumidoEm
                ? `Resposta: ${decorrido(item.recebidoEm, agora, item.assumidoEm)}`
                : ""}
              {item.concluidoEm
                ? `  •  Atendimento: ${decorrido(item.recebidoEm, agora, item.concluidoEm)}`
                : ""}
            </Text>
          )}
        </View>
      )}
    />
  );
}

function Resumo({
  dados,
}: {
  dados: { recebidoEm: string; assumidoEm: string | null; concluidoEm: string | null }[];
}) {
  const media = (xs: number[]) =>
    xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  const resp = media(
    dados
      .filter((d) => d.assumidoEm)
      .map((d) => new Date(d.assumidoEm!).getTime() - new Date(d.recebidoEm).getTime()),
  );
  const atend = media(
    dados
      .filter((d) => d.concluidoEm)
      .map((d) => new Date(d.concluidoEm!).getTime() - new Date(d.recebidoEm).getTime()),
  );
  const fmt = (ms: number | null) => (ms === null ? "-" : decorrido(new Date(0).toISOString(), ms));
  return (
    <View style={[estilos.linha, { gap: espaco.m, alignItems: "stretch" }]}>
      <Estatistica
        rotulo="Chamados no período"
        valor={dados.length}
        icone="layers"
        cor={cores.primaria}
        fundo={cores.primariaClara}
      />
      <Estatistica
        rotulo="Resposta média"
        valor={fmt(resp)}
        icone="flash"
        cor={cores.info}
        fundo={cores.infoFundo}
      />
      <Estatistica
        rotulo="Atendimento médio"
        valor={fmt(atend)}
        icone="checkmark-done"
        cor={cores.sucesso}
        fundo={cores.sucessoFundo}
      />
    </View>
  );
}
