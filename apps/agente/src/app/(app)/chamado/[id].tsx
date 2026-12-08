// Detalhe do chamado (ag-detalhe): quanto esperou contra a meta, o que a sala já pediu, concluir
// com atalhos e observação, transferir com motivo e a linha do tempo.
import type { ChamadoDetalheDto, StatusChamado } from "@botoeira/contrato";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErroRequisicao, mensagemDeErro } from "../../../api/cliente";
import { useAcaoChamado, useAreas, useChamado } from "../../../api/consultas";
import {
  ATALHOS_CONCLUIR,
  contarPedidos,
  corpoConcluir,
  duracao,
  iconePedido,
  localDaSala,
  META_PADRAO_SEG,
  pedidosHojeNaSala,
  segundosEntre,
  situacaoMeta,
} from "../../../logica/chamados";
import { hora, useAgora } from "../../../logica/relogio";
import { useSessao } from "../../../sessao/SessaoContext";
import { BotaoAjuda } from "../../../tutorial/Tutorial";
import {
  Banner,
  Botao,
  Caixa,
  Campo,
  Card,
  Carregando,
  Chip,
  Icone,
  LARGURA,
  Pagina,
  Painel,
  Ponto,
  T,
  Tile,
  Topo,
  Vazio,
  type Cor,
} from "../../../ui/componentes";
import { useTema } from "../../../ui/tema";

const EVENTO: Record<string, { rotulo: string; cor: Cor }> = {
  criado: { rotulo: "Enviado pela sala", cor: "azul" },
  reenviado: { rotulo: "Reenviado pela botoeira", cor: "azul" },
  sem_rota: { rotulo: "Sem rota: foi para a Triagem", cor: "laranja" },
  a_caminho: { rotulo: "A caminho", cor: "laranja" },
  concluido: { rotulo: "Atendido", cor: "verde" },
  cancelado: { rotulo: "Cancelado pela sala", cor: "cinza" },
  transferido: { rotulo: "Transferido", cor: "roxo" },
  encerrado_na_botoeira: { rotulo: "Encerrado na botoeira", cor: "cinza" },
  resposta_nao_enviada: { rotulo: "A botoeira não foi avisada", cor: "vermelho" },
  reenvio_ignorado: { rotulo: "Reenvio ignorado", cor: "cinza" },
  botoeira_desvinculada: { rotulo: "A botoeira deixou de acompanhar", cor: "laranja" },
  botoeira_revinculada: { rotulo: "A botoeira voltou a acompanhar", cor: "verde" },
  escalonado: { rotulo: "Passou da meta: a liderança foi avisada", cor: "laranja" },
};

const MOTIVO_DESVINCULO: Record<string, string> = {
  reinicio: "a botoeira voltou à tela inicial",
  pedido_novo: "a sala fez outro pedido",
};

const STATUS: Record<StatusChamado, { rotulo: string; cor: Cor }> = {
  aguardando: { rotulo: "Aguardando", cor: "azul" },
  a_caminho: { rotulo: "A caminho", cor: "laranja" },
  atendido: { rotulo: "Atendido", cor: "verde" },
  cancelado: { rotulo: "Cancelado", cor: "cinza" },
};

function Numero({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <Card estilo={{ flex: 1, padding: 10, gap: 6 }}>
      <T v="caption" cor="inkMuted">
        {rotulo}
      </T>
      <Caixa estilo={{ padding: 8, flexDirection: "row", alignItems: "center", gap: 6 }}>
        {children}
      </Caixa>
    </Card>
  );
}

function textoEvento(e: ChamadoDetalheDto["eventos"][number]) {
  const base = EVENTO[e.tipo]?.rotulo ?? e.tipo;
  if (e.tipo === "reenviado" && e.detalhe?.tentativa)
    return `${base} (${String(e.detalhe.tentativa)}º envio)`;
  if (e.tipo === "transferido" && e.area)
    return `${base} para ${e.area.nome}${typeof e.detalhe?.motivo === "string" ? `: ${e.detalhe.motivo}` : ""}`;
  if (e.tipo === "a_caminho" && e.usuario) return `${e.usuario.nome} a caminho`;
  if (e.tipo === "concluido" && e.usuario) return `Atendido por ${e.usuario.nome}`;
  if (e.tipo === "botoeira_desvinculada" && typeof e.detalhe?.motivo === "string")
    return `${base} (${MOTIVO_DESVINCULO[e.detalhe.motivo] ?? e.detalhe.motivo})`;
  return e.usuario ? `${base} · ${e.usuario.nome}` : base;
}

function Transferir({
  ch,
  aberta,
  aoFechar,
  aoTransferir,
}: {
  ch: ChamadoDetalheDto;
  aberta: boolean;
  aoFechar: () => void;
  aoTransferir: (area: { codigo: string; nome: string }, motivo: string) => Promise<void>;
}) {
  const { c } = useTema();
  const baixo = useSafeAreaInsets().bottom;
  const areas = useAreas();
  const [area, setArea] = useState<{ codigo: string; nome: string } | null>(null);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const opcoes = (areas.data ?? []).filter(
    (a) => a.codigo !== "triagem" && !ch.areas.some((x) => x.id === a.id),
  );
  return (
    <Modal visible={aberta} transparent animationType="slide" onRequestClose={aoFechar}>
      <Pressable
        style={{ flex: 1, backgroundColor: "rgba(15, 8, 22, 0.4)" }}
        onPress={aoFechar}
        accessibilityLabel="Fechar"
      />
      <View
        style={{
          backgroundColor: c.canvas,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          paddingBottom: 16 + baixo,
        }}
      >
        <View style={[LARGURA, { padding: 16, gap: 12 }]}>
          <Topo>
            <T v="title" accessibilityRole="header">
              Transferir para
            </T>
            <Botao titulo="Fechar" soIcone icone="fechar" variante="fantasma" aoTocar={aoFechar} />
          </Topo>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {opcoes.map((a) => (
              <Botao
                key={a.id}
                titulo={a.nome}
                variante={area?.codigo === a.codigo ? "primario" : "padrao"}
                selecionado={area?.codigo === a.codigo}
                aoTocar={() => setArea(a)}
              />
            ))}
          </View>
          <Campo
            rotulo="Motivo (opcional)"
            legenda
            value={motivo}
            onChangeText={setMotivo}
            maxLength={200}
            placeholder="Por que vai para outra área?"
          />
          <Botao
            titulo={area ? `Transferir para ${area.nome}` : "Escolha a área"}
            variante="primario"
            grande
            desabilitado={!area}
            carregando={enviando}
            aoTocar={async () => {
              if (!area) return;
              setEnviando(true);
              try {
                await aoTransferir(area, motivo.trim());
              } finally {
                setEnviando(false);
              }
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

export default function DetalheChamado() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { usuario, eu, pode } = useSessao();
  const { c } = useTema();
  const topo = useSafeAreaInsets().top;
  const agora = useAgora(5_000);
  const { data: ch, isLoading, error } = useChamado(id);
  const { aCaminho, concluir, transferir } = useAcaoChamado();
  const [msg, setMsg] = useState<{ texto: string; tipo: "erro" | "aviso" | "sucesso" } | null>(
    null,
  );
  const [atalhos, setAtalhos] = useState<string[]>([]);
  const [observacao, setObservacao] = useState("");
  const [linhaDoTempo, setLinhaDoTempo] = useState(false);
  const [transferindo, setTransferindo] = useState(false);

  const voltar = () => (router.canGoBack() ? router.back() : router.replace("/fila"));
  const cabecalho = (extra?: ReactNode) => (
    <Topo estilo={{ paddingTop: 16 + topo, paddingHorizontal: 12, paddingBottom: 8 }}>
      <Botao titulo="Voltar" rotulo="Voltar para a fila" soIcone icone="voltar" aoTocar={voltar} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {extra}
        <BotaoAjuda capitulo="atender" titulo="atender um chamado" />
      </View>
    </Topo>
  );

  if (isLoading) return <Carregando />;
  if (error || !ch) {
    const naoExiste = error instanceof ErroRequisicao && error.status === 404;
    return (
      <Pagina cabecalho={cabecalho()}>
        <Vazio
          titulo={naoExiste ? "Chamado não encontrado" : "Não deu para abrir o chamado"}
          texto={naoExiste ? "Ele pode ser de outra área." : mensagemDeErro(error)}
        />
      </Pagina>
    );
  }

  const aberto = ch.status === "aguardando" || ch.status === "a_caminho";
  const souEu = ch.assumidoPor?.id === usuario?.id;
  const atende = pode("chamados.atender");
  const podeConcluir =
    ch.status === "a_caminho" && atende && (souEu || pode("chamados.concluir_de_outros"));
  const meta = ch.metaRespostaSeg ?? META_PADRAO_SEG;
  const esperou = segundosEntre(ch.recebidoEm, ch.assumidoEm ?? ch.canceladoEm ?? agora);
  const sit = situacaoMeta(esperou, meta);
  const emergencia = ch.prioridade === "alta";
  const pedidos = contarPedidos(ch.mesmaSala.ultimos);
  const ultimaObs = ch.mesmaSala.ultimos.find((u) => u.observacao)?.observacao;

  let chip: { texto: string; cor: Cor };
  if (ch.status === "a_caminho")
    chip = {
      texto: `${souEu ? "Você está" : `${ch.assumidoPor?.nome.split(" ")[0] ?? "Alguém"} está`} a caminho · ${duracao(segundosEntre(ch.assumidoEm ?? ch.recebidoEm, agora))}`,
      cor: "laranja",
    };
  else if (ch.status === "aguardando")
    chip = { texto: `Aguardando · ${duracao(esperou)}`, cor: emergencia ? "vermelho" : "azul" };
  else
    chip = {
      texto: `${STATUS[ch.status].rotulo} às ${hora(ch.concluidoEm ?? ch.canceladoEm)}`,
      cor: STATUS[ch.status].cor,
    };

  async function executar(fn: () => Promise<{ respostaEnviada: boolean }>, ok: string) {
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
      return true;
    } catch (e) {
      setMsg({ texto: mensagemDeErro(e), tipo: "erro" });
      return false;
    }
  }

  const rodape = aberto && atende && (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {ch.status === "aguardando" && (
        <Botao
          titulo="Transferir"
          grande
          estilo={{ flex: 1 }}
          aoTocar={() => setTransferindo(true)}
        />
      )}
      {ch.status === "aguardando" && (
        <Botao
          titulo="A caminho"
          variante={emergencia ? "emergencia" : "primario"}
          grande
          estilo={{ flex: 2 }}
          carregando={aCaminho.isPending}
          aoTocar={() =>
            void executar(
              () => aCaminho.mutateAsync(ch.id),
              "Você assumiu o chamado. A botoeira foi avisada.",
            )
          }
        />
      )}
      {podeConcluir && (
        <Botao
          titulo="Concluir"
          variante="primario"
          grande
          estilo={{ flex: 1 }}
          carregando={concluir.isPending}
          aoTocar={async () => {
            const ok = await executar(
              () => concluir.mutateAsync({ id: ch.id, ...corpoConcluir(atalhos, observacao) }),
              'Chamado concluído. A botoeira mostra "Atendido".',
            );
            if (ok) {
              setAtalhos([]);
              setObservacao("");
            }
          }}
        />
      )}
    </View>
  );

  return (
    <>
      <Pagina
        cabecalho={cabecalho(<Chip texto={chip.texto} cor={chip.cor} ponto />)}
        rodape={rodape || undefined}
      >
        <View
          style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", paddingHorizontal: 4 }}
        >
          <Tile icone={iconePedido(ch.pedido)} grande cor={emergencia ? "vermelho" : undefined} />
          <View style={{ flex: 1, gap: 2 }}>
            {emergencia && <Chip texto="Emergência" cor="vermelho" forte icone="alerta" />}
            <T v="titleLg" accessibilityRole="header">
              {localDaSala(ch.sala)}
            </T>
            <T v="body" cor="inkMuted">
              {ch.descricao}
            </T>
            {(eu?.escopo.todas || (eu?.areas.length ?? 0) > 1) && ch.areas.length > 0 && (
              <T v="caption" cor="inkMuted">
                {ch.areas.map((a) => a.nome).join(", ")}
              </T>
            )}
          </View>
        </View>

        <Banner tipo={msg?.tipo} texto={msg?.texto} />

        <Painel>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Numero rotulo={ch.assumidoEm ? "Esperou" : "Esperando"}>
              <T
                v="number"
                cor={sit === "estourou" ? "redInk" : sit === "perto" ? "orangeInk" : "ink"}
              >
                {duracao(esperou)}
              </T>
            </Numero>
            <Numero rotulo="Meta">
              <T v="number">{duracao(meta)}</T>
            </Numero>
            <Numero rotulo="Botoeira">
              <Ponto cor={ch.botoeiraDesvinculadaEm && aberto ? "laranja" : "verde"} />
              <T v="bodySm" numberOfLines={1} style={{ flexShrink: 1 }}>
                {ch.botoeiraDesvinculadaEm && aberto
                  ? "Desligada"
                  : ch.tentativas > 1
                    ? `${ch.tentativas} envios`
                    : "Ligada"}
              </T>
            </Numero>
          </View>
        </Painel>

        {aberto && ch.botoeiraDesvinculadaEm && (
          <Banner
            tipo="aviso"
            texto='A botoeira da sala não acompanha mais este chamado. Ele continua valendo: vá até a sala ou confirme com ela. "A caminho" e "Concluir" ficam registrados aqui, mas não aparecem na botoeira.'
          />
        )}

        {(ch.observacao || ch.etiquetas.length > 0) && (
          <Caixa estilo={{ gap: 8 }}>
            <T v="caption" cor="inkMuted">
              Como foi resolvido
            </T>
            {ch.etiquetas.length > 0 && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {ch.etiquetas.map((e) => (
                  <Chip key={e} texto={e} />
                ))}
              </View>
            )}
            {ch.observacao && <T v="bodySm">{ch.observacao}</T>}
          </Caixa>
        )}

        <Caixa estilo={{ gap: 8 }}>
          <T v="caption" cor="inkMuted">
            Nesta sala · {pedidosHojeNaSala(ch.mesmaSala.hojeTotal)}
          </T>
          {pedidos.length ? (
            pedidos.map((p) => (
              <View
                key={p.descricao}
                style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
              >
                <Ponto cor="cinza" />
                <T v="bodySm" style={{ flex: 1 }}>
                  {p.descricao}
                </T>
                <T v="bodySm" numeros>
                  {p.vezes}×
                </T>
              </View>
            ))
          ) : (
            <T v="bodySm" cor="inkMuted">
              Nenhum outro pedido desta sala ainda.
            </T>
          )}
          {ultimaObs && (
            <T v="bodySm" cor="orangeInk">
              Última observação: “{ultimaObs}”
            </T>
          )}
        </Caixa>

        {podeConcluir && (
          <View style={{ gap: 8 }}>
            <T v="titleSm">Concluir o atendimento</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {ATALHOS_CONCLUIR.map((a) => {
                const marcado = atalhos.includes(a);
                return (
                  <Botao
                    key={a}
                    titulo={a}
                    altura={36}
                    variante={marcado ? "suave" : "padrao"}
                    selecionado={marcado}
                    icone={marcado ? "check" : undefined}
                    aoTocar={() =>
                      setAtalhos((xs) => (marcado ? xs.filter((x) => x !== a) : [...xs, a]))
                    }
                  />
                );
              })}
            </View>
            <Campo
              rotulo="Observação (opcional)"
              legenda
              value={observacao}
              onChangeText={setObservacao}
              maxLength={500}
              placeholder="O que você fez?"
            />
          </View>
        )}

        <Caixa estilo={{ paddingVertical: 10, gap: 8 }}>
          <Pressable
            onPress={() => setLinhaDoTempo((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: linhaDoTempo }}
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
            hitSlop={8}
          >
            <T v="bodySm" peso={500}>
              Linha do tempo
            </T>
            <View style={{ transform: [{ rotate: linhaDoTempo ? "90deg" : "0deg" }] }}>
              <Icone nome="chevron" tamanho={16} cor={c.inkMuted} />
            </View>
          </Pressable>
          {linhaDoTempo &&
            ch.eventos.map((e, i) => (
              <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Ponto cor={EVENTO[e.tipo]?.cor ?? "cinza"} />
                <T v="bodySm" style={{ flex: 1 }}>
                  {textoEvento(e)}
                </T>
                <T v="caption" cor="inkMuted">
                  {hora(e.criadoEm)}
                </T>
              </View>
            ))}
          {linhaDoTempo && (
            <T v="caption" cor="inkSubtle">
              Código {ch.pedido} · botoeira {ch.origemId}
              {ch.horaBotoeira ? ` · hora na botoeira ${ch.horaBotoeira}` : ""}
            </T>
          )}
        </Caixa>

        {ch.status === "a_caminho" && !podeConcluir && (
          <Banner texto={`Em atendimento por ${ch.assumidoPor?.nome ?? "outra pessoa"}.`} />
        )}
      </Pagina>

      <Transferir
        ch={ch}
        aberta={transferindo}
        aoFechar={() => setTransferindo(false)}
        aoTransferir={async (area, motivo) => {
          setMsg(null);
          try {
            await transferir.mutateAsync({
              id: ch.id,
              area: area.codigo,
              ...(motivo ? { motivo } : {}),
            });
            setTransferindo(false);
            setMsg({ texto: `Chamado transferido para ${area.nome}.`, tipo: "sucesso" });
          } catch (e) {
            setTransferindo(false);
            setMsg({ texto: mensagemDeErro(e), tipo: "erro" });
          }
        }}
      />
    </>
  );
}
