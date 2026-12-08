// Entrada (ag-login): e-mail e senha, criar conta e o endereço do servidor (no APK de teste, o IP
// do notebook). Quem criou a conta agora escolhe a área e espera a aprovação nas boas-vindas.
import { Redirect } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, mensagemDeErro } from "../api/cliente";
import { destinoInicial } from "../logica/chamados";
import { useSessao } from "../sessao/SessaoContext";
import { Banner, Botao, Campo, Caixa, Icone, LARGURA, T } from "../ui/componentes";
import { useTema } from "../ui/tema";

type Ajuda = "senha" | "convite" | null;

const AJUDA: Record<"senha" | "convite", string> = {
  senha:
    "Peça ao administrador ou ao líder da sua área um link para criar uma senha nova. O link vale uma vez.",
  convite:
    "Abra o link do convite que você recebeu e crie a sua senha. Depois volte aqui e entre com o seu e-mail.",
};

function Link({ texto, aoTocar }: { texto: string; aoTocar: () => void }) {
  return (
    <Pressable onPress={aoTocar} accessibilityRole="button" hitSlop={10}>
      <T v="bodySm" style={{ textDecorationLine: "underline" }}>
        {texto}
      </T>
    </Pressable>
  );
}

export default function Login() {
  const { usuario, eu, carregando, entrar, cadastrar } = useSessao();
  const { c } = useTema();
  const topo = useSafeAreaInsets().top;
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [servidor, setServidor] = useState(api.urlServidor);
  const [mostrarServidor, setMostrarServidor] = useState(false);
  const [ajuda, setAjuda] = useState<Ajuda>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (usuario && !carregando) return <Redirect href={eu ? destinoInicial(eu) : "/fila"} />;

  async function enviar() {
    setErro(null);
    if (criando && nome.trim().length < 2) return setErro("Informe seu nome.");
    if (!email.trim() || !senha) return setErro("Informe o e-mail e a senha.");
    if (criando && senha.length < 8) return setErro("A senha precisa ter pelo menos 8 caracteres.");
    if (criando && senha !== confirmar) return setErro("As senhas não conferem.");
    setEnviando(true);
    try {
      if (criando) await cadastrar(nome.trim(), email.trim(), senha, servidor.trim());
      else await entrar(email.trim(), senha, servidor.trim());
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.canvas }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View
          style={{
            paddingTop: 64 + topo,
            paddingHorizontal: 24,
            paddingBottom: 40,
            backgroundImage: `linear-gradient(180deg, ${c.sky} 0%, ${c.blush} 58%, ${c.canvas} 100%)`,
          }}
        >
          <View style={[LARGURA, { gap: 16, maxWidth: 440 }]}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                backgroundColor: c.ink,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <T v="title" peso={700} cor="onInk">
                B
              </T>
            </View>
            <T v="headline" accessibilityRole="header">
              Botoeira{" "}
              <T v="headline" cor="inkMutedSky">
                Hub Goiás
              </T>
            </T>
            <T v="body" cor="inkMutedSky">
              Os chamados das salas, no seu bolso.
            </T>
          </View>
        </View>

        <View style={[LARGURA, { maxWidth: 440, paddingHorizontal: 24, paddingTop: 8, gap: 16 }]}>
          {criando && (
            <Campo
              rotulo="Nome completo"
              value={nome}
              onChangeText={setNome}
              autoCapitalize="words"
              autoComplete="name"
              placeholder="Seu nome"
            />
          )}
          <Campo
            rotulo="E-mail"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            placeholder="voce@hubgoias.com.br"
          />
          <Campo
            rotulo="Senha"
            value={senha}
            onChangeText={setSenha}
            secureTextEntry
            autoComplete={criando ? "new-password" : "current-password"}
            textContentType={criando ? "newPassword" : "password"}
            placeholder={criando ? "Pelo menos 8 caracteres" : "Sua senha"}
            onSubmitEditing={criando ? undefined : () => void enviar()}
            returnKeyType={criando ? "next" : "go"}
          />
          {criando && (
            <Campo
              rotulo="Confirmar a senha"
              value={confirmar}
              onChangeText={setConfirmar}
              secureTextEntry
              placeholder="Repita a senha"
              onSubmitEditing={() => void enviar()}
              returnKeyType="go"
            />
          )}
          <Banner tipo="erro" texto={erro} />
          <Botao
            titulo={criando ? "Criar conta" : "Entrar"}
            variante="primario"
            grande
            carregando={enviando}
            aoTocar={() => void enviar()}
          />
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {criando ? (
              <Link texto="Já tenho conta" aoTocar={() => setCriando(false)} />
            ) : (
              <>
                <Link texto="Esqueci a senha" aoTocar={() => setAjuda("senha")} />
                <Link texto="Tenho um convite" aoTocar={() => setAjuda("convite")} />
              </>
            )}
          </View>
          {ajuda && <Banner texto={AJUDA[ajuda]} />}
          {!criando && (
            <Botao
              titulo="Criar uma conta"
              variante="fantasma"
              aoTocar={() => {
                setCriando(true);
                setErro(null);
                setAjuda(null);
              }}
            />
          )}

          <Pressable
            onPress={() => setMostrarServidor((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: mostrarServidor }}
            style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center" }}
            hitSlop={8}
          >
            <T v="caption" cor="inkMuted">
              Servidor: {servidor}
            </T>
            <Icone nome="chevron" tamanho={14} cor={c.inkMuted} />
          </Pressable>
          {mostrarServidor && (
            <Campo
              rotulo="Endereço do servidor"
              legenda
              value={servidor}
              onChangeText={setServidor}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="http://192.168.0.10:3000"
            />
          )}
        </View>

        <View style={[LARGURA, { maxWidth: 440, padding: 24, marginTop: "auto" }]}>
          <Caixa estilo={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
            <Icone nome="info" tamanho={18} cor={c.inkMuted} />
            <T v="bodySm" cor="inkMuted" style={{ flex: 1 }}>
              Criou a conta agora? Você recebe chamados depois que o administrador aprovar a sua
              área.
            </T>
          </Caixa>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
