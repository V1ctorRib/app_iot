// Ajustes: som, vibracao e sair da conta (secao 7).
import type { Perfil } from "@botoeira/contrato";
import { useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { api } from "../../../api/cliente";
import {
  Avatar,
  Botao,
  Cartao,
  Icone,
  Interruptor,
  Mensagem,
  Selo,
  estilos,
} from "../../../componentes/ui";
import {
  configurarNotificacoes,
  notificarChamadoLocal,
  registrarPush,
} from "../../../notificacoes/push";
import { salvarPreferencias, usePreferencias } from "../../../sessao/preferencias";
import { useSessao } from "../../../sessao/SessaoContext";
import { cores, espaco, visualArea } from "../../../tema";

const PERFIS: Record<Perfil, string> = {
  agente: "Agente",
  lider: "Líder de área",
  gestor: "Gestor",
  administrador: "Administrador",
  painel: "Painel",
};

export default function Ajustes() {
  const { usuario, sair } = useSessao();
  const prefs = usePreferencias();
  const [saindo, setSaindo] = useState(false);
  const [push, setPush] = useState<string | null>(null);

  async function testarAviso(emergencia: boolean) {
    if (!(await configurarNotificacoes())) {
      setPush(
        "Notificações bloqueadas. Ative em Configurações → Apps → Botoeira Hub Goiás → Notificações.",
      );
      return;
    }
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
    setPush("Notificação de teste enviada. Ela deve aparecer no topo da tela, com som e vibração.");
  }

  async function testarPush() {
    const r = await registrarPush();
    setPush(
      r.ok ? "Notificações ativas neste aparelho." : `Notificações indisponíveis: ${r.motivo}`,
    );
  }

  return (
    <ScrollView style={estilos.tela} contentContainerStyle={[estilos.conteudo, { maxWidth: 720 }]}>
      <Cartao>
        <View style={{ flexDirection: "row", alignItems: "center", gap: espaco.l }}>
          <Avatar nome={usuario?.nome ?? "?"} tamanho={60} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[estilos.textoForte, { fontSize: 20 }]}>{usuario?.nome}</Text>
            <Text style={estilos.textoSuave}>{usuario?.email}</Text>
          </View>
        </View>
        <View style={[estilos.linha, { marginTop: espaco.s }]}>
          {usuario && (
            <Selo
              texto={PERFIS[usuario.perfil]}
              icone="person"
              cor={cores.primaria}
              fundo={cores.primariaClara}
            />
          )}
          {usuario?.areas.map((a) => {
            const v = visualArea(a.codigo);
            return <Selo key={a.id} texto={a.nome} icone={v.icone} cor={v.cor} fundo={v.fundo} />;
          })}
        </View>
      </Cartao>

      <Text style={estilos.secao}>Avisos de chamado novo</Text>
      <Cartao>
        <Interruptor
          rotulo="Som"
          icone="volume-high-outline"
          valor={prefs.som}
          aoMudar={(v) => salvarPreferencias({ som: v })}
        />
        {Platform.OS !== "web" && (
          <Interruptor
            rotulo="Vibração"
            icone="phone-portrait-outline"
            valor={prefs.vibracao}
            aoMudar={(v) => salvarPreferencias({ vibracao: v })}
          />
        )}
        <View style={{ flexDirection: "row", gap: espaco.s, alignItems: "center" }}>
          <Icone nome="warning" tamanho={16} cor={cores.emergencia} />
          <Text style={[estilos.textoSuave, { flex: 1 }]}>
            O alerta de emergência sempre toca e vibra, até alguém assumir.
          </Text>
        </View>
      </Cartao>

      {Platform.OS !== "web" && (
        <>
          <Text style={estilos.secao}>Notificações</Text>
          <Cartao>
            <Botao
              titulo="Testar notificação de chamado"
              icone="notifications-outline"
              variante="secundaria"
              onPress={() => {
                void testarAviso(false);
              }}
            />
            <Botao
              titulo="Testar alarme de emergência"
              icone="warning-outline"
              variante="secundaria"
              onPress={() => {
                void testarAviso(true);
              }}
            />
            <Botao
              titulo="Verificar push com app fechado"
              icone="cloud-outline"
              variante="fantasma"
              onPress={testarPush}
            />
            <Mensagem texto={push} tipo="info" />
          </Cartao>
        </>
      )}

      <Text style={estilos.secao}>Conexão</Text>
      <Cartao>
        <View style={{ flexDirection: "row", gap: espaco.s, alignItems: "center" }}>
          <Icone nome="server-outline" cor={cores.suave} />
          <Text style={estilos.textoNormal}>{api.urlServidor}</Text>
        </View>
      </Cartao>

      <Botao
        titulo="Sair da conta"
        icone="log-out-outline"
        variante="perigo"
        carregando={saindo}
        onPress={async () => {
          setSaindo(true);
          await sair();
        }}
        estilo={{ marginTop: espaco.m }}
      />
    </ScrollView>
  );
}
