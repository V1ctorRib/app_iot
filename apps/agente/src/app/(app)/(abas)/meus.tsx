// Meus chamados (ag-meus): o que a pessoa assumiu e o que já resolveu hoje, com os números do dia.
import { useRouter } from "expo-router";
import { RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { mensagemDeErro } from "../../../api/cliente";
import { useMeusChamados } from "../../../api/consultas";
import { LinhaConcluido } from "../../../componentes/chamados";
import { duracao, localDaSala, resumoDoDia, segundosEntre } from "../../../logica/chamados";
import { useAgora } from "../../../logica/relogio";
import {
  Banner,
  Botao,
  Caixa,
  Card,
  Painel,
  Pagina,
  Ponto,
  Secao,
  T,
  Vazio,
} from "../../../ui/componentes";
import { useTema } from "../../../ui/tema";

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <Card estilo={{ flex: 1, padding: 10, gap: 6 }}>
      <T v="caption" cor="inkMuted">
        {rotulo}
      </T>
      <Caixa estilo={{ paddingVertical: 6, paddingHorizontal: 10 }}>
        <T v="numberLg" accessibilityLabel={`${rotulo}: ${valor}`}>
          {valor}
        </T>
      </Caixa>
    </Card>
  );
}

export default function Meus() {
  const { c } = useTema();
  const router = useRouter();
  const topo = useSafeAreaInsets().top;
  const agora = useAgora();
  const meus = useMeusChamados();
  const em = meus.data?.emAndamento ?? [];
  const feitos = meus.data?.concluidosHoje ?? [];
  const r = resumoDoDia(feitos);
  const abrir = (id: string) => router.push(`/chamado/${id}`);

  return (
    <Pagina
      cabecalho={
        <View style={{ paddingTop: 20 + topo, paddingHorizontal: 16, paddingBottom: 8, gap: 4 }}>
          <T v="titleLg" accessibilityRole="header">
            Meus chamados
          </T>
          <T v="bodySm" cor="inkMuted">
            O que você assumiu e o que já resolveu hoje
          </T>
        </View>
      }
      atualizar={
        <RefreshControl
          refreshing={meus.isRefetching}
          onRefresh={() => void meus.refetch()}
          tintColor={c.ink}
        />
      }
    >
      <Banner tipo="erro" texto={meus.error ? mensagemDeErro(meus.error) : null} />
      <Painel>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Numero rotulo="Atendidos" valor={String(r.atendidos)} />
          <Numero
            rotulo="Resposta"
            valor={r.respostaMedianaSeg === null ? "–" : duracao(r.respostaMedianaSeg)}
          />
          <Numero rotulo="Na meta" valor={r.comMeta ? `${r.naMeta} / ${r.comMeta}` : "–"} />
        </View>
      </Painel>

      <Secao>Em andamento</Secao>
      {em.length ? (
        em.map((x) => (
          <Card
            key={x.id}
            aoTocar={() => abrir(x.id)}
            rotulo={`${localDaSala(x.sala)}, ${x.descricao}`}
            estilo={{ padding: 14 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Ponto cor={x.prioridade === "alta" ? "vermelho" : "laranja"} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T v="titleSm" numberOfLines={1}>
                  {localDaSala(x.sala)}
                </T>
                <T v="bodySm" cor="inkMuted" numberOfLines={2}>
                  {x.descricao}
                  {x.assumidoEm
                    ? ` · a caminho há ${duracao(segundosEntre(x.assumidoEm, agora))}`
                    : ""}
                </T>
              </View>
              <Botao titulo="Concluir" variante="primario" aoTocar={() => abrir(x.id)} />
            </View>
          </Card>
        ))
      ) : (
        <Caixa>
          <T v="bodySm" cor="inkMuted">
            Nada em andamento. Os chamados que você assumir aparecem aqui.
          </T>
        </Caixa>
      )}

      <Secao>Concluídos hoje</Secao>
      {feitos.length ? (
        <Painel>
          {feitos.map((x) => (
            <LinhaConcluido key={x.id} c={x} semNome aoTocar={() => abrir(x.id)} />
          ))}
        </Painel>
      ) : (
        !meus.isLoading && <Vazio titulo="Nenhum atendimento hoje ainda" />
      )}
    </Pagina>
  );
}
