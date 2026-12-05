// Questionario do primeiro acesso: nome e area em que a pessoa trabalha no Hub.
// A partir dai ela so recebe os chamados dessa area. Depois, so o administrador muda a area.
import { useQuery } from "@tanstack/react-query";
import { Redirect } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, mensagemDeErro } from "../api/cliente";
import { Botao, Campo, Icone, Medalhao, Mensagem, estilos } from "../componentes/ui";
import { useSessao } from "../sessao/SessaoContext";
import { cores, espaco, fonte, raio, sombra, sombraForte, visualArea } from "../tema";
import { endpoints } from "@botoeira/contrato";

const DESCRICAO: Record<string, string> = {
  seguranca: "Apoio, ar-condicionado e emergências",
  manutencao: "Iluminação, projetor, tomadas, portas",
  limpeza: "Limpeza das salas",
  ti: "Internet e equipamentos de TI",
  gestao: "Acompanha emergências e a operação",
};

export default function BoasVindas() {
  const { usuario, precisaQuestionario, concluirPrimeiroAcesso, sair } = useSessao();
  const [nome, setNome] = useState(usuario?.nome ?? "");
  const [areaId, setAreaId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const areas = useQuery({
    queryKey: ["areas"],
    queryFn: () => api.chamar(endpoints.listarAreas),
    enabled: !!usuario,
  });

  if (!usuario) return <Redirect href="/login" />;
  if (!precisaQuestionario) return <Redirect href="/fila" />;

  const opcoes = (areas.data ?? []).filter((a) => a.codigo !== "triagem");

  async function concluir() {
    setErro(null);
    if (nome.trim().length < 2) return setErro("Informe seu nome.");
    if (!areaId) return setErro("Escolha a área em que você trabalha.");
    setEnviando(true);
    try {
      await concluirPrimeiroAcesso(nome.trim(), areaId);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <SafeAreaView style={estilos.tela}>
      <ScrollView contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">
        <View style={[s.cartao, sombraForte]}>
          <View style={s.topo}>
            <Medalhao
              icone="hand-left"
              cor={cores.primaria}
              fundo={cores.primariaClara}
              tamanho={56}
            />
            <View style={{ flex: 1 }}>
              <Text style={s.titulo} accessibilityRole="header">
                Boas-vindas!
              </Text>
              <Text style={estilos.textoSuave}>
                Responda 2 perguntas para começar a receber os chamados.
              </Text>
            </View>
          </View>

          <Text style={s.pergunta}>1. Qual é o seu nome?</Text>
          <Campo
            rotulo="Nome completo"
            icone="person-outline"
            value={nome}
            onChangeText={setNome}
            autoCapitalize="words"
            placeholder="Seu nome"
          />

          <Text style={s.pergunta}>2. Em qual área você trabalha no Hub?</Text>
          <Text style={[estilos.textoSuave, { marginBottom: espaco.m }]}>
            Você vai receber só os chamados dessa área.
          </Text>
          <View style={s.grade}>
            {opcoes.map((a) => {
              const v = visualArea(a.codigo);
              const marcada = areaId === a.id;
              return (
                <Pressable
                  key={a.id}
                  onPress={() => setAreaId(a.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: marcada }}
                  accessibilityLabel={`${a.nome}. ${DESCRICAO[a.codigo] ?? ""}`}
                  style={({ pressed }) => [
                    s.opcao,
                    sombra,
                    marcada && { borderColor: v.cor, backgroundColor: v.fundo },
                    pressed && { opacity: 0.9 },
                  ]}
                >
                  <Medalhao
                    icone={v.icone}
                    cor={marcada ? "#FFF" : v.cor}
                    fundo={marcada ? v.cor : v.fundo}
                    tamanho={44}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.opcaoNome, marcada && { color: v.cor }]}>{a.nome}</Text>
                    {DESCRICAO[a.codigo] && (
                      <Text style={estilos.textoSuave}>{DESCRICAO[a.codigo]}</Text>
                    )}
                  </View>
                  <Icone
                    nome={marcada ? "checkmark-circle" : "ellipse-outline"}
                    tamanho={24}
                    cor={marcada ? v.cor : "#CBD5E1"}
                  />
                </Pressable>
              );
            })}
          </View>
          {areas.isError && <Mensagem texto={mensagemDeErro(areas.error)} />}

          <Mensagem texto={erro} />
          <Botao
            titulo="Começar"
            icone="arrow-forward"
            grande
            onPress={concluir}
            carregando={enviando}
            estilo={{ marginTop: espaco.l }}
          />
          <Text style={[estilos.textoSuave, { textAlign: "center", marginTop: espaco.s }]}>
            Escolheu errado depois? Peça ao administrador para corrigir.
          </Text>
          <Botao
            titulo="Sair"
            variante="fantasma"
            icone="log-out-outline"
            onPress={() => {
              void sair();
            }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  conteudo: { flexGrow: 1, padding: espaco.l, alignItems: "center", justifyContent: "center" },
  cartao: {
    width: "100%",
    maxWidth: 560,
    backgroundColor: cores.cartao,
    borderRadius: 24,
    padding: espaco.xl,
    gap: espaco.xs,
  },
  topo: { flexDirection: "row", alignItems: "center", gap: espaco.l, marginBottom: espaco.l },
  titulo: { fontSize: fonte.titulo, fontWeight: "800", color: cores.texto },
  pergunta: {
    fontSize: fonte.media,
    fontWeight: "800",
    color: cores.texto,
    marginTop: espaco.m,
    marginBottom: espaco.s,
  },
  grade: { gap: espaco.s },
  opcao: {
    flexDirection: "row",
    alignItems: "center",
    gap: espaco.m,
    padding: espaco.m,
    borderRadius: raio,
    borderWidth: 2,
    borderColor: "#EEF2F7",
    backgroundColor: cores.cartao,
  },
  opcaoNome: { fontSize: fonte.media, fontWeight: "700", color: cores.texto },
});
