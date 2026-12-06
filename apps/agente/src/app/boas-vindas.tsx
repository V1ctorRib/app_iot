// Primeiro acesso: o nome e a área em que a pessoa trabalha. Com a aprovação ligada, a área fica
// pedida até um líder da área ou o administrador aprovar; enquanto isso a tela espera aqui e se
// atualiza sozinha (/auth/eu a cada 15 s). O servidor não mostra chamado nenhum antes disso.
import { useQuery } from "@tanstack/react-query";
import { endpoints } from "@botoeira/contrato";
import { Redirect } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, mensagemDeErro } from "../api/cliente";
import { etapaBoasVindas } from "../logica/chamados";
import { useSessao } from "../sessao/SessaoContext";
import { Banner, Botao, Campo, Card, Carregando, Pagina, Painel, T, Tile } from "../ui/componentes";
import { useTema } from "../ui/tema";

const DESCRICAO: Record<string, string> = {
  seguranca: "Apoio, ar-condicionado e emergências",
  manutencao: "Iluminação, projetor, tomadas e portas",
  limpeza: "Limpeza das salas",
  ti: "Internet e equipamentos de TI",
  gestao: "Acompanha as emergências e a operação",
};

function Questionario() {
  const { usuario, concluirPrimeiroAcesso } = useSessao();
  const { c } = useTema();
  const [nome, setNome] = useState(usuario?.nome ?? "");
  const [areaId, setAreaId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const areas = useQuery({
    queryKey: ["areas"],
    queryFn: () => api.chamar(endpoints.listarAreas),
  });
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
    <>
      <Campo
        rotulo="Seu nome"
        value={nome}
        onChangeText={setNome}
        autoCapitalize="words"
        placeholder="Nome e sobrenome"
      />
      <View style={{ gap: 4 }}>
        <T v="titleSm">Em qual área você trabalha no Hub?</T>
        <T v="bodySm" cor="inkMuted">
          Você vai receber só os chamados dessa área.
        </T>
      </View>
      <Painel>
        {opcoes.map((a) => {
          const marcada = areaId === a.id;
          return (
            <Pressable
              key={a.id}
              onPress={() => setAreaId(a.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: marcada }}
              accessibilityLabel={`${a.nome}. ${DESCRICAO[a.codigo] ?? ""}`}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 14,
                borderRadius: 14,
                borderWidth: marcada ? 2 : 1,
                borderColor: marcada ? c.ink : c.line,
                backgroundColor: c.surface,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <T v="titleSm">{a.nome}</T>
                {DESCRICAO[a.codigo] && (
                  <T v="bodySm" cor="inkMuted">
                    {DESCRICAO[a.codigo]}
                  </T>
                )}
              </View>
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  borderWidth: marcada ? 7 : 1.5,
                  borderColor: marcada ? c.ink : c.lineStrong,
                }}
              />
            </Pressable>
          );
        })}
      </Painel>
      <Banner tipo="erro" texto={areas.isError ? mensagemDeErro(areas.error) : erro} />
      <Botao
        titulo="Enviar"
        variante="primario"
        grande
        carregando={enviando}
        aoTocar={() => void concluir()}
      />
      <T v="caption" cor="inkMuted" style={{ textAlign: "center" }}>
        Escolheu errado? Depois, só o administrador muda a sua área.
      </T>
    </>
  );
}

function Aguardando() {
  const { eu, recarregarEu } = useSessao();
  const [vendo, setVendo] = useState(false);
  return (
    <Card estilo={{ gap: 14 }}>
      <Tile icone="relogio" grande cor="laranja" />
      <T v="title">Aguardando aprovação</T>
      <T v="body" cor="inkMuted">
        Você pediu para entrar na área {eu?.areaSolicitada?.nome ?? "escolhida"}. Um líder da área
        ou o administrador precisa aprovar. Esta tela muda sozinha quando isso acontecer.
      </T>
      <Botao
        titulo="Ver de novo agora"
        carregando={vendo}
        aoTocar={async () => {
          setVendo(true);
          await recarregarEu();
          setVendo(false);
        }}
      />
    </Card>
  );
}

export default function BoasVindas() {
  const { usuario, eu, carregando, sair } = useSessao();
  const topo = useSafeAreaInsets().top;
  if (carregando) return <Carregando />;
  if (!usuario) return <Redirect href="/login" />;
  if (!eu) return <Redirect href="/fila" />;
  const etapa = etapaBoasVindas(eu);
  if (etapa === "pronto") return <Redirect href="/fila" />;

  return (
    <Pagina
      cabecalho={
        <View style={{ paddingTop: 20 + topo, paddingHorizontal: 16, gap: 4 }}>
          <T v="titleLg" accessibilityRole="header">
            {etapa === "questionario" ? "Boas-vindas!" : `Olá, ${eu.nome.split(" ")[0]}`}
          </T>
          {etapa === "questionario" && (
            <T v="bodySm" cor="inkMuted">
              Duas perguntas para começar a receber os chamados.
            </T>
          )}
        </View>
      }
    >
      {etapa === "questionario" && <Questionario />}
      {etapa === "aguardando" && <Aguardando />}
      {etapa === "recusado" && (
        <Banner
          tipo="erro"
          titulo="Cadastro recusado"
          texto="O seu pedido de acesso não foi aprovado. Se for um engano, fale com o administrador do Hub."
        />
      )}
      {etapa === "sem_acesso" && (
        <Banner
          titulo="Este usuário não atende chamados"
          texto={
            eu.perfil === "painel"
              ? "Este é o usuário do painel de parede: ele abre na TV, em /console/painel."
              : "Use o console no computador."
          }
        />
      )}
      <Botao titulo="Sair" variante="fantasma" icone="sair" aoTocar={() => void sair()} />
    </Pagina>
  );
}
