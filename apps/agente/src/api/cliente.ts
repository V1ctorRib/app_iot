// Cliente da API para o app do agente. A lógica (renovação, erros, chamadas tipadas) fica em
// @botoeira/cliente-api; aqui só entram o armazenamento seguro e o endereço do servidor.
// O app NUNCA fala MQTT: tudo passa pela API (regra 2 do projeto).
import { ClienteApi } from "@botoeira/cliente-api";
import { Linking } from "react-native";
import { armazenamento } from "../sessao/armazenamento";

export { ErroRequisicao, mensagemDeErro, type Sessao } from "@botoeira/cliente-api";

// Na web servida pelo próprio backend (http://IP:3000/app), a API está na mesma origem.
const webServidaPeloBackend =
  typeof window !== "undefined" &&
  typeof window.location !== "undefined" &&
  window.location.pathname.startsWith("/app");

export const SERVIDOR_PADRAO = webServidaPeloBackend
  ? window.location.origin
  : (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000");

// O prefixo "botoeira" mantém as chaves de antes (botoeira.sessao, botoeira.servidor).
export const api = new ClienteApi({
  armazenamento,
  prefixo: "botoeira",
  servidorPadrao: SERVIDOR_PADRAO,
});

/** O console web (operação, avisos, análise e administração) no mesmo servidor. */
export const abrirConsole = () => void Linking.openURL(`${api.urlServidor}/console`);
