import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, mensagemDeErro } from "../api/cliente";
import { Botao, Campo, Icone, Mensagem, estilos } from "../componentes/ui";
import { useSessao } from "../sessao/SessaoContext";
import { cores, espaco, fonte, sombraForte, useLayout, type NomeIcone } from "../tema";

const RECURSOS: { icone: NomeIcone; texto: string }[] = [
  { icone: "flash", texto: "Chamados das salas em tempo real" },
  { icone: "shield-checkmark", texto: "Cada equipe vê só a sua área" },
  { icone: "warning", texto: "Alerta de emergência em tela cheia" },
  { icone: "stats-chart", texto: "Histórico e tempos de atendimento" },
];

export default function Login() {
  const { usuario, precisaQuestionario, entrar, cadastrar } = useSessao();
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [nome, setNome] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const { largo } = useLayout();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [servidor, setServidor] = useState(api.urlServidor);
  const [mostrarServidor, setMostrarServidor] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    setServidor(api.urlServidor);
  }, []);

  if (usuario) return <Redirect href={precisaQuestionario ? "/boas-vindas" : "/fila"} />;
  const criando = modo === "criar";

  async function aoEntrar() {
    setErro(null);
    if (criando && nome.trim().length < 2) return setErro("Informe seu nome.");
    if (!email.trim() || !senha) return setErro("Informe e-mail e senha.");
    if (criando && senha.length < 8) return setErro("A senha precisa ter pelo menos 8 caracteres.");
    if (criando && senha !== confirmar) return setErro("As senhas não conferem.");
    setEnviando(true);
    try {
      if (criando) await cadastrar(nome, email, senha, servidor);
      else await entrar(email, senha, servidor);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  const marca = (
    <View style={[s.marca, largo && s.marcaLarga]}>
      <View style={s.logo}>
        <Icone nome="notifications" tamanho={largo ? 34 : 28} cor={cores.primaria} />
      </View>
      <Text style={[s.tituloMarca, largo && { fontSize: 40 }]} accessibilityRole="header">
        Botoeira Inteligente
      </Text>
      <Text style={s.subtituloMarca}>Hub Goiás • Central de chamados das salas</Text>
      {largo && (
        <View style={{ gap: espaco.l, marginTop: espaco.xxl }}>
          {RECURSOS.map((r) => (
            <View key={r.texto} style={s.recurso}>
              <View style={s.recursoIcone}>
                <Icone nome={r.icone} cor="#FFF" tamanho={20} />
              </View>
              <Text style={s.recursoTexto}>{r.texto}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const formulario = (
    <View style={[s.form, sombraForte]}>
      <View style={{ gap: 4, marginBottom: espaco.l }}>
        <Text style={s.tituloForm}>{criando ? "Criar conta" : "Entrar"}</Text>
        <Text style={estilos.textoSuave}>
          {criando ? "Depois você escolhe a área em que trabalha." : "Use seu e-mail e sua senha."}
        </Text>
      </View>
      {criando && (
        <Campo
          rotulo="Nome completo"
          icone="person-outline"
          value={nome}
          onChangeText={setNome}
          autoCapitalize="words"
          placeholder="Seu nome"
        />
      )}
      <Campo
        rotulo="E-mail"
        icone="mail-outline"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        placeholder="voce@hubgoias.com.br"
      />
      <Campo
        rotulo="Senha"
        icone="lock-closed-outline"
        value={senha}
        onChangeText={setSenha}
        secureTextEntry
        autoComplete="password"
        textContentType={criando ? "newPassword" : "password"}
        placeholder={criando ? "Mínimo 8 caracteres" : "Sua senha"}
        onSubmitEditing={criando ? undefined : aoEntrar}
        returnKeyType={criando ? "next" : "go"}
      />
      {criando && (
        <Campo
          rotulo="Confirmar senha"
          icone="lock-closed-outline"
          value={confirmar}
          onChangeText={setConfirmar}
          secureTextEntry
          placeholder="Repita a senha"
          onSubmitEditing={aoEntrar}
          returnKeyType="go"
        />
      )}
      <Mensagem texto={erro} />
      <Botao
        titulo={criando ? "Criar conta" : "Entrar"}
        icone={criando ? "person-add-outline" : "log-in-outline"}
        onPress={aoEntrar}
        carregando={enviando}
        grande
        estilo={{ marginTop: espaco.s }}
      />
      <Botao
        titulo={criando ? "Já tenho conta: entrar" : "Não tem conta? Criar conta"}
        variante="secundaria"
        icone={criando ? "log-in-outline" : "person-add-outline"}
        onPress={() => {
          setModo(criando ? "entrar" : "criar");
          setErro(null);
        }}
        estilo={{ marginTop: espaco.s }}
      />

      <Botao
        titulo={mostrarServidor ? "Ocultar servidor" : "Configurar servidor"}
        icone="server-outline"
        variante="fantasma"
        onPress={() => setMostrarServidor((v) => !v)}
        estilo={{ marginTop: espaco.s }}
      />
      {mostrarServidor && (
        <View>
          <Campo
            rotulo="Endereço do servidor"
            icone="globe-outline"
            value={servidor}
            onChangeText={setServidor}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="http://192.168.0.10:3000"
          />
          <Text style={estilos.textoSuave}>
            No celular, use o IP do notebook na mesma rede Wi-Fi (comando "ipconfig" no Windows).
          </Text>
        </View>
      )}
    </View>
  );

  if (largo)
    return (
      <View style={s.divisao}>
        <View style={s.painelMarca}>{marca}</View>
        <ScrollView
          style={{ flex: 1, backgroundColor: cores.fundo }}
          contentContainerStyle={s.ladoForm}
          keyboardShouldPersistTaps="handled"
        >
          {formulario}
        </ScrollView>
      </View>
    );

  return (
    <View style={[estilos.tela, { backgroundColor: cores.primaria }]}>
      <SafeAreaView edges={["top"]}>{marca}</SafeAreaView>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={s.folha}
          contentContainerStyle={{ padding: espaco.l, paddingBottom: 48 }}
          keyboardShouldPersistTaps="handled"
        >
          {formulario}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  divisao: { flex: 1, flexDirection: "row" },
  painelMarca: {
    flex: 1,
    backgroundColor: cores.primaria,
    justifyContent: "center",
    padding: 64,
    backgroundImage: "linear-gradient(145deg, #0E7490 0%, #155E75 55%, #0F3D4C 100%)",
  } as never,
  ladoForm: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: espaco.xxl },
  marca: { alignItems: "center", paddingTop: espaco.xl, paddingBottom: espaco.xxl, gap: 6 },
  marcaLarga: { alignItems: "flex-start", paddingTop: 0, paddingBottom: 0 },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: "#FFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: espaco.s,
  },
  tituloMarca: { fontSize: 28, fontWeight: "800", color: "#FFF", letterSpacing: -0.5 },
  subtituloMarca: { fontSize: fonte.normal, color: "#CFFAFE" },
  recurso: { flexDirection: "row", alignItems: "center", gap: espaco.m },
  recursoIcone: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  recursoTexto: { color: "#FFF", fontSize: fonte.media, fontWeight: "600" },
  folha: {
    flex: 1,
    backgroundColor: cores.fundo,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  form: {
    width: "100%",
    maxWidth: 440,
    backgroundColor: cores.cartao,
    borderRadius: 24,
    padding: espaco.xl,
  },
  tituloForm: { fontSize: fonte.titulo, fontWeight: "800", color: cores.texto },
});
