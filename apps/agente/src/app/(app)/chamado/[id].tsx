// Detalhe do chamado: dados, linha do tempo, reenvios, quem assumiu e as acoes (secao 7).
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { ErroRequisicao, mensagemDeErro } from "../../../api/cliente";
import { useAcaoChamado, useAreas, useChamado, type ResultadoAcao } from "../../../api/consultas";
import {
  decorrido,
  dataHora,
  EVENTO,
  hora,
  MOTIVO_DESVINCULO,
  SELO_DESVINCULADO,
  STATUS,
  useAgora,
} from "../../../componentes/formatos";
import {
  Botao,
  Cartao,
  Icone,
  Medalhao,
  Mensagem,
  Selo,
  Vazio,
  estilos,
} from "../../../componentes/ui";
import { useSessao, veTodasAsAreas } from "../../../sessao/SessaoContext";
import {
  cores,
  espaco,
  fonte,
  iconePedido,
  useLayout,
  visualArea,
  type NomeIcone,
} from "../../../tema";

export default function DetalheChamado() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { usuario } = useSessao();
  const { largo } = useLayout();
  const { data: c, isLoading, error } = useChamado(id);
  const { aCaminho, concluir, transferir } = useAcaoChamado();
  const areas = useAreas();
  const agora = useAgora(5_000);
  const [msg, setMsg] = useState<{ texto: string; tipo: "erro" | "aviso" | "sucesso" } | null>(
    null,
  );
  const [escolhendoArea, setEscolhendoArea] = useState(false);

  if (isLoading) return <View style={estilos.tela} />;
  if (error || !c) {
    const naoExiste = error instanceof ErroRequisicao && error.status === 404;
    return (
      <View style={estilos.tela}>
        <Vazio
          icone="search"
          texto={naoExiste ? "Chamado não encontrado" : mensagemDeErro(error)}
        />
      </View>
    );
  }

  const emergencia = c.prioridade === "alta";
  const st = STATUS[c.status];
  const area = visualArea(c.areas[0]?.codigo);
  const souQuemAssumiu = c.assumidoPor?.id === usuario?.id;
  const podeConcluir = c.status === "a_caminho" && (souQuemAssumiu || veTodasAsAreas(usuario));
  const desvinculado =
    (c.status === "aguardando" || c.status === "a_caminho") && !!c.botoeiraDesvinculadaEm;

  async function executar(fn: () => Promise<ResultadoAcao>, ok: string) {
    setMsg(null);
    try {
      const r = await fn();
      setMsg(
        r.respostaEnviada
          ? { texto: ok, tipo: "sucesso" }
          : {
              texto:
                "Registrado, mas a botoeira não foi avisada (sem conexão com o broker, ou ela não acompanha mais este chamado).",
              tipo: "aviso",
            },
      );
    } catch (e) {
      setMsg({ texto: mensagemDeErro(e), tipo: "erro" });
    }
  }

  async function transferirPara(codigo: string) {
    setMsg(null);
    try {
      await transferir.mutateAsync({ id: c!.id, area: codigo });
      setEscolhendoArea(false);
      setMsg({ texto: "Chamado transferido.", tipo: "sucesso" });
    } catch (e) {
      setMsg({ texto: mensagemDeErro(e), tipo: "erro" });
    }
  }

  const resumo = (
    <Cartao estilo={[emergencia && s.cartaoEmergencia]}>
      <View style={s.cabecalho}>
        <Medalhao
          icone={iconePedido(c.pedido)}
          cor={emergencia ? "#FFF" : area.cor}
          fundo={emergencia ? cores.emergencia : area.fundo}
          tamanho={64}
        />
        <View style={{ flex: 1, gap: 2 }}>
          {emergencia && <Text style={s.emergencia}>EMERGÊNCIA</Text>}
          <Text style={s.sala}>{c.sala.nome}</Text>
          <Text style={s.pedido}>{c.descricao}</Text>
        </View>
      </View>
      <View style={estilos.linha}>
        <Selo texto={st.rotulo} icone={st.icone} cor={st.cor} fundo={st.fundo} />
        {c.areas.map((a) => {
          const v = visualArea(a.codigo);
          return <Selo key={a.id} texto={a.nome} icone={v.icone} cor={v.cor} fundo={v.fundo} />;
        })}
        {c.tentativas > 1 && (
          <Selo
            texto={`${c.tentativas} tentativas`}
            icone="repeat"
            cor={cores.aviso}
            fundo={cores.avisoFundo}
          />
        )}
        {desvinculado && <Selo {...SELO_DESVINCULADO} />}
      </View>
      {desvinculado && (
        <Mensagem
          tipo="aviso"
          texto={
            "A botoeira da sala não acompanha mais este chamado. Ele continua valendo: vá até a sala ou confirme com ela. " +
            '"A caminho" e "Concluir" ficam registrados aqui, mas não aparecem na tela da botoeira.'
          }
        />
      )}
      <View style={s.grade}>
        <Info
          icone="time-outline"
          rotulo="Recebido"
          valor={`${hora(c.recebidoEm)} • há ${decorrido(c.recebidoEm, agora)}`}
        />
        <Info
          icone="person-outline"
          rotulo="Quem assumiu"
          valor={c.assumidoPor ? `${c.assumidoPor.nome} (${hora(c.assumidoEm)})` : "Ninguém ainda"}
        />
        <Info
          icone="hardware-chip-outline"
          rotulo="Hora na botoeira"
          valor={c.horaBotoeira ?? "-"}
        />
        <Info icone="repeat-outline" rotulo="Envios da botoeira" valor={String(c.tentativas)} />
        {c.concluidoEm && (
          <Info
            icone="checkmark-done-outline"
            rotulo="Atendido"
            valor={`${hora(c.concluidoEm)} • ${decorrido(c.recebidoEm, agora, c.concluidoEm)} no total`}
          />
        )}
        {c.canceladoEm && (
          <Info icone="close-circle-outline" rotulo="Cancelado" valor={hora(c.canceladoEm)} />
        )}
      </View>
      <Text style={estilos.textoSuave}>
        Código {c.pedido} • ID da botoeira {c.origemId}
      </Text>
    </Cartao>
  );

  const acoes = (
    <View style={{ gap: espaco.m }}>
      <Mensagem texto={msg?.texto} tipo={msg?.tipo} />
      {c.status === "aguardando" && (
        <Botao
          titulo="A caminho"
          icone="walk"
          grande
          onPress={() =>
            executar(
              () => aCaminho.mutateAsync(c.id),
              "Você assumiu o chamado. A botoeira foi avisada.",
            )
          }
          carregando={aCaminho.isPending}
          variante={emergencia ? "perigo" : "primaria"}
        />
      )}
      {c.status === "a_caminho" && !podeConcluir && (
        <Mensagem
          tipo="info"
          texto={`Em atendimento por ${c.assumidoPor?.nome ?? "outra pessoa"}`}
        />
      )}
      {podeConcluir && (
        <Botao
          titulo="Concluir atendimento"
          icone="checkmark-circle"
          grande
          variante="sucesso"
          onPress={() =>
            executar(
              () => concluir.mutateAsync(c.id),
              'Chamado concluído. A botoeira mostra "Atendido".',
            )
          }
          carregando={concluir.isPending}
        />
      )}
      {c.status === "aguardando" && (
        <Botao
          titulo={escolhendoArea ? "Cancelar transferência" : "Transferir para outra área"}
          icone="swap-horizontal"
          variante="secundaria"
          onPress={() => setEscolhendoArea((v) => !v)}
        />
      )}
      {escolhendoArea && (
        <Cartao>
          <Text style={estilos.secao}>Transferir para</Text>
          <View style={estilos.linha}>
            {(areas.data ?? [])
              .filter((a) => !c.areas.some((x) => x.id === a.id))
              .map((a) => {
                const v = visualArea(a.codigo);
                return (
                  <Botao
                    key={a.id}
                    titulo={a.nome}
                    icone={v.icone}
                    variante="secundaria"
                    onPress={() => transferirPara(a.codigo)}
                    carregando={transferir.isPending}
                  />
                );
              })}
          </View>
        </Cartao>
      )}
    </View>
  );

  const linhaDoTempo = (
    <Cartao>
      <Text style={estilos.secao}>Linha do tempo</Text>
      {c.eventos.map((e, i) => {
        const ev = EVENTO[e.tipo] ?? {
          rotulo: e.tipo,
          icone: "ellipse" as NomeIcone,
          cor: cores.suave,
        };
        const ultimo = i === c.eventos.length - 1;
        return (
          <View key={i} style={s.evento}>
            <View style={{ alignItems: "center" }}>
              <View style={[s.eventoIcone, { backgroundColor: ev.cor }]}>
                <Icone nome={ev.icone} tamanho={15} cor="#FFF" />
              </View>
              {!ultimo && <View style={s.eventoLinha} />}
            </View>
            <View style={{ flex: 1, paddingBottom: ultimo ? 0 : espaco.l }}>
              <Text style={[estilos.textoNormal, { fontWeight: "700" }]}>
                {ev.rotulo}
                {e.tipo === "reenviado" && e.detalhe?.tentativa
                  ? ` (tentativa ${String(e.detalhe.tentativa)})`
                  : ""}
                {e.tipo === "transferido" && e.area ? ` para ${e.area.nome}` : ""}
                {e.tipo === "botoeira_desvinculada" &&
                typeof e.detalhe?.motivo === "string" &&
                MOTIVO_DESVINCULO[e.detalhe.motivo]
                  ? ` (${MOTIVO_DESVINCULO[e.detalhe.motivo]})`
                  : ""}
              </Text>
              <Text style={estilos.textoSuave}>
                {dataHora(e.criadoEm)}
                {e.usuario ? ` • ${e.usuario.nome}` : ""}
              </Text>
            </View>
          </View>
        );
      })}
    </Cartao>
  );

  return (
    <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo}>
      <Stack.Screen options={{ title: c.sala.nome }} />
      {largo ? (
        <View style={{ flexDirection: "row", gap: espaco.l, alignItems: "flex-start" }}>
          <View style={{ flex: 3, gap: espaco.l }}>
            {resumo}
            {acoes}
          </View>
          <View style={{ flex: 2 }}>{linhaDoTempo}</View>
        </View>
      ) : (
        <>
          {resumo}
          {acoes}
          {linhaDoTempo}
        </>
      )}
    </ScrollView>
  );
}

function Info({ icone, rotulo, valor }: { icone: NomeIcone; rotulo: string; valor: string }) {
  return (
    <View style={s.info}>
      <Icone nome={icone} tamanho={18} cor={cores.suave} />
      <View style={{ flex: 1 }}>
        <Text style={estilos.textoSuave}>{rotulo}</Text>
        <Text style={[estilos.textoNormal, { fontWeight: "600" }]}>{valor}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  cartaoEmergencia: { borderColor: cores.emergencia, borderWidth: 2, backgroundColor: "#FFF7F7" },
  cabecalho: { flexDirection: "row", alignItems: "center", gap: espaco.l, marginBottom: espaco.s },
  emergencia: {
    color: cores.emergencia,
    fontWeight: "900",
    fontSize: fonte.pequena,
    letterSpacing: 1,
  },
  sala: { fontSize: 28, fontWeight: "800", color: cores.texto, letterSpacing: -0.4 },
  pedido: { fontSize: fonte.media, color: cores.suave },
  grade: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: espaco.m,
    marginTop: espaco.m,
    marginBottom: espaco.s,
  },
  info: {
    flexDirection: "row",
    gap: espaco.s,
    alignItems: "flex-start",
    flexBasis: "46%",
    flexGrow: 1,
    backgroundColor: cores.neutroFundo,
    borderRadius: 12,
    padding: espaco.m,
  },
  evento: { flexDirection: "row", gap: espaco.m },
  eventoIcone: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  eventoLinha: { width: 2, flex: 1, backgroundColor: cores.borda, marginVertical: 2 },
});
