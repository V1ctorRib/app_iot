// Os cartões de chamado da Fila e de Meus chamados (ag-fila, ag-meus).
import type { ChamadoDto } from "@botoeira/contrato";
import { View } from "react-native";
import {
  duracao,
  fracaoDaBarra,
  iconePedido,
  localDaSala,
  META_PADRAO_SEG,
  segundosEntre,
  situacaoMeta,
} from "../logica/chamados";
import { hora } from "../logica/relogio";
import { Botao, Card, Chip, Ponto, T, Tile, Topo, Tracos } from "../ui/componentes";
import { useTema } from "../ui/tema";

/** A emergência esperando alguém: no topo da fila, em vermelho, com a ação na mão. */
export function FaixaEmergencia({
  c: ch,
  agora,
  aoTocar,
}: {
  c: ChamadoDto;
  agora: number;
  aoTocar: () => void;
}) {
  const { c } = useTema();
  return (
    <Card
      aoTocar={aoTocar}
      rotulo={`Emergência na ${localDaSala(ch.sala)}. Ninguém assumiu ainda. Toque para ver e assumir.`}
      estilo={{ backgroundColor: c.redSoft, borderColor: "transparent", gap: 10 }}
    >
      <Topo>
        <Chip texto="Emergência" cor="vermelho" forte icone="alerta" />
        <T v="bodySm" numeros cor="redInk">
          há {duracao(segundosEntre(ch.recebidoEm, agora))}
        </T>
      </Topo>
      <View>
        <T v="title">{localDaSala(ch.sala)}</T>
        <T v="bodySm" cor="redInk">
          {ch.descricao}. Ninguém assumiu ainda. Toque para ver e assumir.
        </T>
      </View>
    </Card>
  );
}

/** Chamado aguardando: sala, pedido, espera contra a meta e o botão "A caminho". */
export function CartaoAberto({
  c: ch,
  agora,
  aoTocar,
  aCaminho,
  enviando,
  mostrarArea,
}: {
  c: ChamadoDto;
  agora: number;
  aoTocar: () => void;
  aCaminho?: () => void;
  enviando?: boolean;
  mostrarArea?: boolean;
}) {
  const espera = segundosEntre(ch.recebidoEm, agora);
  const meta = ch.metaRespostaSeg ?? META_PADRAO_SEG;
  const sit = situacaoMeta(espera, meta);
  const extras = [
    `Meta ${duracao(meta)}`,
    ch.tentativas > 1 ? `${ch.tentativas} envios da botoeira` : null,
    mostrarArea ? ch.areas.map((a) => a.nome).join(", ") : null,
  ].filter(Boolean);
  return (
    <Card
      aoTocar={aoTocar}
      rotulo={`${localDaSala(ch.sala)}, ${ch.descricao}, esperando há ${duracao(espera)}`}
      estilo={{ padding: 14, gap: 10 }}
    >
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
        <Tile
          icone={iconePedido(ch.pedido)}
          cor={ch.prioridade === "alta" ? "vermelho" : undefined}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="titleSm" numberOfLines={1}>
            {localDaSala(ch.sala)}
          </T>
          <T v="bodySm" cor="inkMuted" numberOfLines={2}>
            {ch.descricao}
          </T>
        </View>
        <T
          v="bodySm"
          numeros
          cor={sit === "dentro" ? "inkMuted" : sit === "perto" ? "orangeInk" : "redInk"}
        >
          {duracao(espera)}
        </T>
      </View>
      <Tracos
        valor={fracaoDaBarra(espera, meta)}
        marca={0.5}
        rotulo={`${duracao(espera)} de ${duracao(meta)} da meta`}
      />
      {ch.botoeiraDesvinculadaEm && (
        <Chip texto="A botoeira não acompanha mais" cor="laranja" ponto />
      )}
      <Topo>
        <T v="caption" cor="inkMuted" style={{ flex: 1 }}>
          {extras.join(" · ")}
        </T>
        {aCaminho && (
          <Botao titulo="A caminho" variante="primario" carregando={enviando} aoTocar={aCaminho} />
        )}
      </Topo>
    </Card>
  );
}

/** Chamado que alguém já assumiu: uma linha só. */
export function LinhaACaminho({
  c: ch,
  souEu,
  agora,
  aoTocar,
}: {
  c: ChamadoDto;
  souEu: boolean;
  agora: number;
  aoTocar: () => void;
}) {
  const quem = souEu ? "Você" : (ch.assumidoPor?.nome.split(" ")[0] ?? "Alguém");
  const desde = ch.assumidoEm ? duracao(segundosEntre(ch.assumidoEm, agora)) : null;
  return (
    <Card
      aoTocar={aoTocar}
      estilo={{ padding: 14, gap: 8 }}
      rotulo={`${localDaSala(ch.sala)}, ${ch.descricao}, ${quem} a caminho`}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Ponto cor={ch.prioridade === "alta" ? "vermelho" : "laranja"} />
        <T v="bodySm" style={{ flex: 1 }} numberOfLines={2}>
          {localDaSala(ch.sala)} · {ch.descricao}
        </T>
        <Chip texto={`${quem} · a caminho${desde ? ` há ${desde}` : ""}`} cor="laranja" />
      </View>
    </Card>
  );
}

/** Concluído hoje: sala, pedido, quanto tempo levou e a hora. */
export function LinhaConcluido({
  c: ch,
  aoTocar,
  semNome,
}: {
  c: ChamadoDto;
  aoTocar: () => void;
  /** Em Meus chamados quem atendeu é a própria pessoa. */
  semNome?: boolean;
}) {
  const { c } = useTema();
  const total = ch.concluidoEm ? duracao(segundosEntre(ch.recebidoEm, ch.concluidoEm)) : "-";
  return (
    <Card
      aoTocar={aoTocar}
      rotulo={`${ch.sala.nome}, ${ch.descricao}, atendido em ${total}`}
      estilo={{
        padding: 12,
        gap: 0,
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: c.surface,
        boxShadow: undefined,
      }}
    >
      <Ponto cor="verde" />
      <View style={{ flex: 1, minWidth: 0, marginHorizontal: 12 }}>
        <T v="bodySm" peso={500} numberOfLines={1}>
          {ch.sala.nome}
        </T>
        <T v="caption" cor="inkMuted" numberOfLines={1}>
          {ch.descricao}
          {ch.assumidoPor && !semNome ? ` · ${ch.assumidoPor.nome.split(" ")[0]}` : ""}
        </T>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <T v="bodySm" numeros>
          {total}
        </T>
        <T v="caption" cor="inkMuted">
          {hora(ch.concluidoEm)}
        </T>
      </View>
    </Card>
  );
}
