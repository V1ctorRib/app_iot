// RF12: painel de botoeiras (gestor e administrador): online/offline, ultimo sinal e estado.
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { mensagemDeErro } from "../../../api/cliente";
import { useBotoeiras } from "../../../api/consultas";
import { dataHora, decorrido, useAgora } from "../../../componentes/formatos";
import {
  Cartao,
  Estatistica,
  Icone,
  Medalhao,
  Mensagem,
  Selo,
  Titulo,
  Vazio,
  estilos,
} from "../../../componentes/ui";
import { cores, espaco, useLayout, type NomeIcone } from "../../../tema";

const ESTADO: Record<string, { texto: string; icone: NomeIcone; cor: string }> = {
  ocioso: { texto: "No menu, livre", icone: "menu", cor: cores.suave },
  aguardando: { texto: "Aguardando equipe", icone: "hourglass", cor: cores.aviso },
  a_caminho: { texto: "Equipe a caminho", icone: "walk", cor: cores.info },
  atendido: { texto: "Atendido", icone: "checkmark-circle", cor: cores.sucesso },
};

export default function Botoeiras() {
  const { data, isLoading, isRefetching, refetch, error } = useBotoeiras();
  const { colunas } = useLayout();
  const agora = useAgora(30_000);
  const online = (data ?? []).filter((b) => b.status === "online").length;
  const offline = (data ?? []).filter((b) => b.status === "offline" && b.sala.ativa).length;

  return (
    <FlatList
      key={`col-${colunas}`}
      style={estilos.tela}
      contentContainerStyle={estilos.conteudo}
      numColumns={colunas}
      columnWrapperStyle={colunas > 1 ? { gap: espaco.m } : undefined}
      data={data ?? []}
      keyExtractor={(b) => b.sala.id}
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
          <Titulo subtitulo="Situação de cada botoeira instalada nas salas">Botoeiras</Titulo>
          <View style={[estilos.linha, { gap: espaco.m, alignItems: "stretch" }]}>
            <Estatistica
              rotulo="Online"
              valor={online}
              icone="wifi"
              cor={cores.sucesso}
              fundo={cores.sucessoFundo}
            />
            <Estatistica
              rotulo="Offline"
              valor={offline}
              icone="cloud-offline"
              cor={cores.perigo}
              fundo={cores.perigoFundo}
              destaque={offline > 0}
            />
            <Estatistica
              rotulo="Salas"
              valor={data?.length ?? "–"}
              icone="business"
              cor={cores.primaria}
              fundo={cores.primariaClara}
            />
          </View>
          <Mensagem texto={error ? mensagemDeErro(error) : null} />
        </View>
      }
      ListEmptyComponent={
        isLoading ? undefined : (
          <Vazio icone="hardware-chip-outline" texto="Nenhuma sala cadastrada" />
        )
      }
      renderItem={({ item: b }) => {
        const on = b.status === "online";
        const off = b.status === "offline";
        const cor = on ? cores.sucesso : off ? cores.perigo : cores.suave;
        const fundo = on ? cores.sucessoFundo : off ? cores.perigoFundo : cores.neutroFundo;
        const est = b.estado ? ESTADO[b.estado] : undefined;
        return (
          <View style={{ flex: 1 / colunas, minWidth: 0 }}>
            <Cartao
              estilo={[
                off && b.sala.ativa && { borderColor: cores.perigo, borderWidth: 2 },
                !b.sala.ativa && { opacity: 0.6 },
              ]}
            >
              <View style={s.topo}>
                <Medalhao icone="hardware-chip" cor={cor} fundo={fundo} />
                <View style={{ flex: 1 }}>
                  <Text style={estilos.textoForte}>{b.sala.nome}</Text>
                  <Text style={estilos.textoSuave}>
                    {b.sala.codigo}
                    {b.sala.ativa ? "" : " • sala desativada"}
                  </Text>
                </View>
                <Selo
                  texto={on ? "Online" : b.status === "offline" ? "Offline" : "Sem dados"}
                  icone={on ? "ellipse" : "ellipse-outline"}
                  cor={cor}
                  fundo={fundo}
                />
              </View>
              <View style={s.linha}>
                <Icone
                  nome={est?.icone ?? "help-circle-outline"}
                  tamanho={18}
                  cor={est?.cor ?? cores.suave}
                />
                <Text style={estilos.textoNormal}>{est?.texto ?? "Estado desconhecido"}</Text>
              </View>
              <View style={s.linha}>
                <Icone nome="pulse" tamanho={18} cor={cores.suave} />
                <Text style={estilos.textoSuave}>
                  Último sinal:{" "}
                  {b.ultimoSinalEm
                    ? `${dataHora(b.ultimoSinalEm)} (há ${decorrido(b.ultimoSinalEm, agora)})`
                    : "nunca"}
                </Text>
              </View>
            </Cartao>
          </View>
        );
      }}
    />
  );
}

const s = StyleSheet.create({
  topo: { flexDirection: "row", alignItems: "center", gap: espaco.m, marginBottom: espaco.s },
  linha: { flexDirection: "row", alignItems: "center", gap: espaco.s },
});
