// Perfil (ag-perfil): em serviço, som e vibração, aparência, os aparelhos com a conta aberta e sair.
import type { Perfil } from "@botoeira/contrato";
import { useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { abrirConsole, api, mensagemDeErro } from "../../../api/cliente";
import {
  useAcoesDeSessao,
  useDefinirTurno,
  useMinhasSessoes,
  useTurno,
} from "../../../api/consultas";
import { listaHumana } from "../../../logica/chamados";
import { hora, quando } from "../../../logica/relogio";
import {
  configurarNotificacoes,
  notificarChamadoLocal,
  registrarPush,
} from "../../../notificacoes/push";
import { salvarPreferencias, usePreferencias, type Aparencia } from "../../../sessao/preferencias";
import { useSessao } from "../../../sessao/SessaoContext";
import {
  Avatar,
  Banner,
  Botao,
  Caixa,
  Card,
  Chip,
  Divisor,
  Interruptor,
  Pagina,
  Painel,
  Secao,
  Segmentos,
  T,
  Topo,
} from "../../../ui/componentes";

const PERFIS: Record<Perfil, string> = {
  agente: "Agente",
  lider: "Líder de área",
  gestor: "Gestão",
  administrador: "Administração",
  painel: "Painel",
};

const PLATAFORMA: Record<string, string> = { android: "Android", ios: "iPhone", web: "Navegador" };

function Linha({ children }: { children: ReactNode }) {
  return <Topo estilo={{ minHeight: 48, flexWrap: "nowrap" }}>{children}</Topo>;
}

function EmServico() {
  const turno = useTurno(true);
  const definir = useDefinirTurno();
  const ligado = !!turno.data?.emServico;
  const areas = listaHumana(turno.data?.areas.map((a) => a.nome) ?? []);
  return (
    <Painel>
      <Card estilo={{ padding: 14, gap: 10 }}>
        <Topo estilo={{ flexWrap: "nowrap" }}>
          <View style={{ flex: 1 }}>
            <T v="titleSm">Em serviço</T>
            <T v="caption" cor="inkMuted">
              {ligado
                ? `Desde ${hora(turno.data?.desde ?? null)}${areas ? ` · você recebe os chamados da ${areas}` : ""}`
                : "Você não está recebendo os avisos dos chamados"}
            </T>
          </View>
          <Interruptor
            rotulo="Em serviço"
            ligado={ligado}
            desabilitado={!turno.data || definir.isPending}
            aoMudar={(v) => definir.mutate(v)}
          />
        </Topo>
        <Caixa estilo={{ padding: 10 }}>
          <T v="bodySm" cor="inkMuted">
            Fora de serviço, só a emergência chega, e só se ninguém da área estiver em serviço.
          </T>
        </Caixa>
        <Banner tipo="erro" texto={definir.error ? mensagemDeErro(definir.error) : null} />
      </Card>
    </Painel>
  );
}

function Sessoes() {
  const sessoes = useMinhasSessoes();
  const { encerrar, encerrarOutras } = useAcoesDeSessao();
  const outras = (sessoes.data ?? []).filter((s) => !s.atual).length;
  const erro = sessoes.error ?? encerrar.error ?? encerrarOutras.error;
  return (
    <View style={{ gap: 6 }}>
      <Secao>Onde a sua conta está aberta</Secao>
      <Card estilo={{ paddingVertical: 4, paddingHorizontal: 14, gap: 0 }}>
        {(sessoes.data ?? []).map((s, i) => (
          <View key={s.id}>
            {i > 0 && <Divisor />}
            <Topo estilo={{ minHeight: 56, flexWrap: "nowrap" }}>
              <View style={{ flex: 1 }}>
                <T v="bodySm" peso={500}>
                  {s.atual
                    ? "Este aparelho"
                    : (s.rotulo ?? PLATAFORMA[s.plataforma ?? ""] ?? "Aparelho")}
                </T>
                <T v="caption" cor="inkMuted">
                  {[PLATAFORMA[s.plataforma ?? ""], s.atual ? "agora" : quando(s.ultimoUsoEm)]
                    .filter(Boolean)
                    .join(" · ")}
                </T>
              </View>
              {s.atual ? (
                <Chip texto="Atual" estilo={{ alignSelf: "center" }} />
              ) : (
                <Botao
                  titulo="Encerrar"
                  altura={36}
                  rotulo={`Encerrar a sessão de ${s.rotulo ?? "outro aparelho"}`}
                  carregando={encerrar.isPending && encerrar.variables === s.id}
                  aoTocar={() => encerrar.mutate(s.id)}
                />
              )}
            </Topo>
          </View>
        ))}
      </Card>
      <Banner tipo="erro" texto={erro ? mensagemDeErro(erro) : null} />
      {outras > 0 && (
        <Botao
          titulo={`Sair dos outros ${outras === 1 ? "aparelho" : `${outras} aparelhos`}`}
          variante="suave"
          carregando={encerrarOutras.isPending}
          aoTocar={() => encerrarOutras.mutate()}
        />
      )}
    </View>
  );
}

export default function PerfilTela() {
  const { usuario, eu, pode, sair } = useSessao();
  const prefs = usePreferencias();
  const topo = useSafeAreaInsets().top;
  const [saindo, setSaindo] = useState(false);
  const [teste, setTeste] = useState<string | null>(null);
  const nativo = Platform.OS !== "web";

  async function testar(emergencia: boolean) {
    if (!(await configurarNotificacoes()))
      return setTeste(
        "Notificações bloqueadas. Ative em Configurações → Apps → Botoeira Hub Goiás → Notificações.",
      );
    await notificarChamadoLocal({
      id: "teste",
      origemId: "teste",
      sala: { id: "teste", codigo: "teste", nome: "Teste", andar: null, bloco: null },
      pedido: emergencia ? "emergencia" : "limpeza",
      descricao: emergencia ? "Teste do alarme de emergência" : "Teste de notificação",
      prioridade: emergencia ? "alta" : "normal",
      status: "aguardando",
      tentativas: 1,
      horaBotoeira: null,
      semRota: false,
      areas: [],
      recebidoEm: new Date().toISOString(),
      assumidoPor: null,
      assumidoEm: null,
      concluidoEm: null,
      canceladoEm: null,
      botoeiraDesvinculadaEm: null,
      metaRespostaSeg: null,
      metaAtendimentoSeg: null,
      escalonamentoEtapa: null,
      observacao: null,
      etiquetas: [],
    });
    const push = await registrarPush();
    setTeste(
      push.ok
        ? "Notificação enviada. Com o app fechado, os avisos também chegam."
        : `Notificação enviada. ${push.motivo ?? ""}`,
    );
  }

  const areas = eu?.escopo.todas
    ? "todas as áreas"
    : listaHumana((eu?.areas ?? usuario?.areas ?? []).map((a) => a.nome));

  return (
    <Pagina
      cabecalho={
        <View style={{ paddingTop: 20 + topo, paddingHorizontal: 16, paddingBottom: 8 }}>
          <T v="titleLg" accessibilityRole="header">
            Perfil
          </T>
        </View>
      }
    >
      <Card estilo={{ flexDirection: "row", alignItems: "center", padding: 14 }}>
        <Avatar nome={usuario?.nome ?? "?"} tamanho={44} />
        <View style={{ flex: 1 }}>
          <T v="titleSm">{usuario?.nome}</T>
          <T v="bodySm" cor="inkMuted">
            {[usuario && PERFIS[usuario.perfil], areas].filter(Boolean).join(" · ")}
          </T>
        </View>
      </Card>

      {pode("turnos.registrar") && <EmServico />}

      <View style={{ gap: 6 }}>
        <Secao>Avisos de chamado novo</Secao>
        <Card estilo={{ paddingVertical: 4, paddingHorizontal: 14, gap: 0 }}>
          <Linha>
            <T v="body">Som</T>
            <Interruptor
              rotulo="Som"
              ligado={prefs.som}
              aoMudar={(v) => void salvarPreferencias({ som: v })}
            />
          </Linha>
          {nativo && (
            <>
              <Divisor />
              <Linha>
                <T v="body">Vibração</T>
                <Interruptor
                  rotulo="Vibração"
                  ligado={prefs.vibracao}
                  aoMudar={(v) => void salvarPreferencias({ vibracao: v })}
                />
              </Linha>
            </>
          )}
          <Divisor />
          <Linha>
            <T v="body">Emergência</T>
            <T v="caption" cor="inkMuted">
              Sempre toca e vibra
            </T>
          </Linha>
        </Card>
        {nativo && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Botao
              titulo="Testar chamado"
              variante="suave"
              estilo={{ flex: 1 }}
              aoTocar={() => void testar(false)}
            />
            <Botao
              titulo="Testar alarme"
              variante="suave"
              estilo={{ flex: 1 }}
              aoTocar={() => void testar(true)}
            />
          </View>
        )}
        <Banner texto={teste} />
      </View>

      <View style={{ gap: 6 }}>
        <Secao>Aparência</Secao>
        <Segmentos<Aparencia>
          rotulo="Aparência"
          valor={prefs.aparencia}
          aoMudar={(v) => void salvarPreferencias({ aparencia: v })}
          opcoes={[
            { valor: "claro", rotulo: "Claro" },
            { valor: "escuro", rotulo: "Escuro" },
            { valor: "sistema", rotulo: "Do sistema" },
          ]}
        />
      </View>

      <Sessoes />

      {pode("operacao.ver") && (
        <Botao titulo="Abrir o console" icone="externo" aoTocar={abrirConsole} />
      )}

      <T v="caption" cor="inkMuted" style={{ textAlign: "center" }}>
        Servidor: {api.urlServidor}
      </T>
      <Botao
        titulo="Sair da conta"
        variante="perigo"
        grande
        icone="sair"
        carregando={saindo}
        aoTocar={async () => {
          setSaindo(true);
          await sair();
        }}
      />
    </Pagina>
  );
}
