// Tela inicial: painel com indicadores e a fila de chamados da area do usuario (secao 7).
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";
import { mensagemDeErro } from "../../../api/cliente";
import { useChamados } from "../../../api/consultas";
import { CartaoChamado } from "../../../componentes/CartaoChamado";
import { inicioDoDia, saudacao, useAgora } from "../../../componentes/formatos";
import {
  Estatistica,
  Mensagem,
  Segmentos,
  Selo,
  Titulo,
  Vazio,
  estilos,
} from "../../../componentes/ui";
import { useSessao } from "../../../sessao/SessaoContext";
import { cores, espaco, useLayout, visualArea } from "../../../tema";

type Aba = "abertos" | "atendimento" | "concluidos";

const VAZIO: Record<Aba, { texto: string; sub: string }> = {
  abertos: { texto: "Nenhum chamado aguardando", sub: "Tudo em ordem por aqui." },
  atendimento: { texto: "Ninguém em atendimento agora", sub: "Chamados assumidos aparecem aqui." },
  concluidos: {
    texto: "Nenhum chamado concluído hoje",
    sub: "Os atendimentos do dia aparecem aqui.",
  },
};

export default function Fila() {
  const { usuario } = useSessao();
  const { colunas, largo } = useLayout();
  const [aba, setAba] = useState<Aba>("abertos");
  const hoje = useMemo(() => inicioDoDia(), []);
  const abertos = useChamados({ status: ["aguardando"], ordem: "fila" });
  const atendimento = useChamados({ status: ["a_caminho"], ordem: "fila" });
  const concluidos = useChamados({ status: ["atendido"], de: hoje, ordem: "recentes" });
  const atual = { abertos, atendimento, concluidos }[aba];
  const emergencias = (abertos.data ?? []).filter((c) => c.prioridade === "alta").length;
  const agora = useAgora();
  const router = useRouter();
  const erro = abertos.error ?? atendimento.error ?? concluidos.error;

  const cabecalho = (
    <View style={{ gap: espaco.l, marginBottom: espaco.s }}>
      <View style={{ gap: espaco.s }}>
        <Titulo subtitulo="Chamados das botoeiras da sua área, em tempo real">
          {saudacao()}, {usuario?.nome.split(" ")[0]}
        </Titulo>
        <View style={estilos.linha}>
          {usuario?.perfil !== "agente" ? (
            <Selo
              texto="Todas as áreas"
              icone="globe-outline"
              cor={cores.primaria}
              fundo={cores.primariaClara}
            />
          ) : (
            usuario.areas.map((a) => {
              const v = visualArea(a.codigo);
              return <Selo key={a.id} texto={a.nome} icone={v.icone} cor={v.cor} fundo={v.fundo} />;
            })
          )}
        </View>
      </View>

      <View style={[estilos.linha, { gap: espaco.m, alignItems: "stretch" }]}>
        <Estatistica
          rotulo="Aguardando"
          valor={abertos.data?.length ?? "–"}
          icone="hourglass"
          cor={cores.aviso}
          fundo={cores.avisoFundo}
          ativo={aba === "abertos"}
          onPress={() => setAba("abertos")}
        />
        <Estatistica
          rotulo="Em atendimento"
          valor={atendimento.data?.length ?? "–"}
          icone="walk"
          cor={cores.info}
          fundo={cores.infoFundo}
          ativo={aba === "atendimento"}
          onPress={() => setAba("atendimento")}
        />
        <Estatistica
          rotulo="Concluídos hoje"
          valor={concluidos.data?.length ?? "–"}
          icone="checkmark-done"
          cor={cores.sucesso}
          fundo={cores.sucessoFundo}
          ativo={aba === "concluidos"}
          onPress={() => setAba("concluidos")}
        />
        <Estatistica
          rotulo="Emergências"
          valor={emergencias}
          icone="warning"
          cor={cores.emergencia}
          fundo={cores.perigoFundo}
          destaque={emergencias > 0}
          onPress={() => setAba("abertos")}
        />
      </View>

      {!largo && (
        <Segmentos<Aba>
          valor={aba}
          aoMudar={setAba}
          opcoes={[
            { valor: "abertos", rotulo: "Abertos", contagem: abertos.data?.length },
            { valor: "atendimento", rotulo: "Atendendo", contagem: atendimento.data?.length },
            { valor: "concluidos", rotulo: "Concluídos" },
          ]}
        />
      )}
      {largo && (
        <Text style={estilos.secao}>
          {
            {
              abertos: "Aguardando atendimento",
              atendimento: "Em atendimento",
              concluidos: "Concluídos hoje",
            }[aba]
          }
        </Text>
      )}
      <Mensagem texto={erro ? mensagemDeErro(erro) : null} />
    </View>
  );

  return (
    <FlatList
      key={`colunas-${colunas}`}
      style={estilos.tela}
      data={atual.data ?? []}
      numColumns={colunas}
      keyExtractor={(c) => c.id}
      contentContainerStyle={estilos.conteudo}
      columnWrapperStyle={colunas > 1 ? { gap: espaco.m } : undefined}
      refreshControl={
        <RefreshControl
          refreshing={atual.isRefetching}
          onRefresh={() => {
            void atual.refetch();
          }}
          tintColor={cores.primaria}
        />
      }
      ListHeaderComponent={cabecalho}
      ListEmptyComponent={
        atual.isLoading ? undefined : <Vazio texto={VAZIO[aba].texto} subtitulo={VAZIO[aba].sub} />
      }
      renderItem={({ item }) => (
        <View style={{ flex: 1 / colunas, minWidth: 0 }}>
          <CartaoChamado
            c={item}
            agora={agora}
            aoTocar={() => router.push(`/chamado/${item.id}`)}
          />
        </View>
      )}
    />
  );
}
