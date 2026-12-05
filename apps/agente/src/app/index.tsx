import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useSessao } from "../sessao/SessaoContext";
import { cores } from "../tema";

export default function Inicio() {
  const { carregando, usuario, precisaQuestionario } = useSessao();
  if (carregando)
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: cores.fundo,
        }}
      >
        <ActivityIndicator size="large" color={cores.primaria} />
      </View>
    );
  return <Redirect href={!usuario ? "/login" : precisaQuestionario ? "/boas-vindas" : "/fila"} />;
}
