import { Redirect } from "expo-router";
import { destinoInicial } from "../logica/chamados";
import { useSessao } from "../sessao/SessaoContext";
import { Carregando } from "../ui/componentes";

export default function Inicio() {
  const { carregando, usuario, eu } = useSessao();
  if (carregando) return <Carregando />;
  // com sessão mas sem /auth/eu (servidor fora do ar), a fila mostra o erro e tenta de novo
  if (usuario && !eu) return <Redirect href="/fila" />;
  return <Redirect href={destinoInicial(eu)} />;
}
