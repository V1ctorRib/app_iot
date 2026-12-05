// RF15: tempo medio de resposta e de atendimento por area, com exportacao (gestor/admin).
import { useQuery } from "@tanstack/react-query";
import { Platform, Share, StyleSheet, Text, View } from "react-native";
import { api, mensagemDeErro } from "../api/cliente";
import { cores, espaco, useLayout } from "../tema";
import { decorrido } from "./formatos";
import { Botao, Cartao, Medalhao, Mensagem, estilos } from "./ui";

interface Linha {
  area: string;
  total: number;
  atendidos: number;
  cancelados: number;
  abertos: number;
  media_resposta_seg: number | null;
  media_atendimento_seg: number | null;
}

const CODIGO: Record<string, string> = {
  Segurança: "seguranca",
  Manutenção: "manutencao",
  Limpeza: "limpeza",
  TI: "ti",
  Gestão: "gestao",
  Triagem: "triagem",
};
const seg = (s: number | null) =>
  s === null ? "—" : decorrido(new Date(0).toISOString(), s * 1000);

export function RelatorioTempos({ de }: { de: string }) {
  const { largo } = useLayout();
  const q = useQuery({
    queryKey: ["relatorio", de],
    queryFn: () => api.get<Linha[]>(`/relatorios/tempos?de=${encodeURIComponent(de)}`),
  });

  async function exportar() {
    const cab = "area;total;atendidos;cancelados;abertos;media_resposta_seg;media_atendimento_seg";
    const csv = [
      cab,
      ...(q.data ?? []).map((r) =>
        [
          r.area,
          r.total,
          r.atendidos,
          r.cancelados,
          r.abertos,
          r.media_resposta_seg ?? "",
          r.media_atendimento_seg ?? "",
        ].join(";"),
      ),
    ].join("\n");
    if (Platform.OS === "web") {
      const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "relatorio-tempos.csv";
      a.click();
      URL.revokeObjectURL(url);
    } else {
      await Share.share({ title: "Relatório de tempos", message: csv });
    }
  }

  return (
    <Cartao>
      <View style={s.topo}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.textoForte}>Desempenho por área</Text>
          <Text style={estilos.textoSuave}>
            Tempo até "A caminho" (resposta) e até "Concluir" (atendimento)
          </Text>
        </View>
        <Botao
          titulo="Exportar CSV"
          icone="download-outline"
          variante="secundaria"
          onPress={exportar}
          desabilitado={!q.data?.length}
        />
      </View>
      <Mensagem texto={q.error ? mensagemDeErro(q.error) : null} />
      {largo && (q.data?.length ?? 0) > 0 && (
        <View style={[s.linha, s.cabecalho]}>
          <Text style={[s.col2, s.th]}>Área</Text>
          {["Total", "Atendidos", "Cancelados", "Resposta", "Atendimento"].map((t) => (
            <Text key={t} style={[s.col, s.th]}>
              {t}
            </Text>
          ))}
        </View>
      )}
      {(q.data ?? []).map((r) => {
        const v = {
          seguranca: ["#2563EB", "#DBEAFE"],
          manutencao: ["#EA580C", "#FFEDD5"],
          limpeza: ["#16A34A", "#DCFCE7"],
          ti: ["#7C3AED", "#EDE9FE"],
          gestao: ["#334155", "#E2E8F0"],
          triagem: ["#CA8A04", "#FEF9C3"],
        }[CODIGO[r.area] ?? ""] ?? [cores.primaria, cores.primariaClara];
        const icone =
          (
            {
              seguranca: "shield-checkmark",
              manutencao: "construct",
              limpeza: "sparkles",
              ti: "wifi",
              gestao: "briefcase",
              triagem: "help-buoy",
            } as const
          )[CODIGO[r.area] as "ti"] ?? "grid";
        return largo ? (
          <View key={r.area} style={s.linha}>
            <View style={[s.col2, { flexDirection: "row", alignItems: "center", gap: espaco.s }]}>
              <Medalhao icone={icone} cor={v[0]!} fundo={v[1]!} tamanho={32} />
              <Text style={[estilos.textoNormal, { fontWeight: "700" }]}>{r.area}</Text>
            </View>
            <Text style={s.col}>{r.total}</Text>
            <Text style={[s.col, { color: cores.sucesso }]}>{r.atendidos}</Text>
            <Text style={[s.col, { color: cores.suave }]}>{r.cancelados}</Text>
            <Text style={[s.col, { fontWeight: "700" }]}>{seg(r.media_resposta_seg)}</Text>
            <Text style={[s.col, { fontWeight: "700" }]}>{seg(r.media_atendimento_seg)}</Text>
          </View>
        ) : (
          <View key={r.area} style={[s.linha, { alignItems: "flex-start" }]}>
            <Medalhao icone={icone} cor={v[0]!} fundo={v[1]!} tamanho={36} />
            <View style={{ flex: 1 }}>
              <Text style={[estilos.textoNormal, { fontWeight: "700" }]}>
                {r.area} · {r.total} chamado(s)
              </Text>
              <Text style={estilos.textoSuave}>
                Resposta {seg(r.media_resposta_seg)} · Atendimento {seg(r.media_atendimento_seg)} ·{" "}
                {r.atendidos} atendido(s)
              </Text>
            </View>
          </View>
        );
      })}
      {q.data?.length === 0 && <Text style={estilos.textoSuave}>Sem dados no período.</Text>}
    </Cartao>
  );
}

const s = StyleSheet.create({
  topo: {
    flexDirection: "row",
    alignItems: "center",
    gap: espaco.m,
    flexWrap: "wrap",
    marginBottom: espaco.s,
  },
  linha: {
    flexDirection: "row",
    alignItems: "center",
    gap: espaco.m,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
  },
  cabecalho: { borderTopWidth: 0, paddingVertical: 6 },
  th: {
    color: cores.suave,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  col: { flex: 1, color: cores.texto, fontSize: 15, textAlign: "right" },
  col2: { flex: 2 },
});
