import type { ReactNode } from "react";
import { cx, type Cor } from "./classes.js";

type CorTraco = "on" | Exclude<Cor, "cinza" | "tinta" | "rosa"> | "";

/**
 * Barra de traços: toda barra do sistema é feita de traços finos, nunca barra lisa.
 * `valor` de 0 a 1; `marca` (0 a 1) muda a cor dos traços depois dela (ex.: passou da meta).
 */
export function Tracos({
  valor,
  total = 30,
  cor = "azul",
  marca,
  corDepois = "laranja",
  altura,
  rotulo,
}: {
  valor: number;
  total?: number;
  cor?: CorTraco;
  marca?: number;
  corDepois?: CorTraco;
  altura?: number;
  rotulo?: string;
}) {
  const acesos = Math.round(Math.max(0, Math.min(1, valor)) * total);
  const limite = marca === undefined ? total : Math.round(marca * total);
  return (
    <div
      className="tracos"
      style={altura ? { height: altura } : undefined}
      role={rotulo ? "img" : undefined}
      aria-label={rotulo}
      aria-hidden={rotulo ? undefined : true}
    >
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < acesos ? (i < limite ? cor : corDepois) : ""} />
      ))}
    </div>
  );
}

/** Colunas verticais (série por hora ou por dia). Destaque pinta a coluna de laranja. */
export function Colunas({
  valores,
  altura = 120,
  max,
  destaque,
  cor = "azul",
  rotulos,
  descricao,
}: {
  valores: number[];
  altura?: number;
  max?: number;
  destaque?: (v: number, i: number) => boolean;
  cor?: "azul" | "tinta" | "verde";
  rotulos?: ReactNode[];
  descricao: string;
}) {
  const topo = max ?? Math.max(1, ...valores);
  return (
    <figure className="grafico" aria-label={descricao}>
      <div className="colunas" style={{ height: altura }}>
        {valores.map((v, i) => (
          <i
            key={i}
            title={String(v)}
            className={cx(`col-${cor}`, destaque?.(v, i) && "col-destaque")}
            style={{ height: `${(v / topo) * 100}%` }}
          />
        ))}
      </div>
      {rotulos && (
        <div
          className="eixo"
          style={{ gridTemplateColumns: `repeat(${rotulos.length}, minmax(0, 1fr))` }}
        >
          {rotulos.map((r, i) => (
            <span key={i} className="t-legenda">
              {r}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}

export type NivelCelula = "dentro" | "atencao" | "fora" | "vazio";

/** Mapa de calor dia × hora. Cada célula diz o nível (cor) e o texto (número). */
export function MapaDeCalor({
  linhas,
  colunas,
  celulas,
  descricao,
}: {
  linhas: string[];
  colunas: string[];
  celulas: { nivel: NivelCelula; texto: string; titulo?: string }[][];
  descricao: string;
}) {
  const grade = { gridTemplateColumns: `56px repeat(${colunas.length}, minmax(0, 1fr))` };
  return (
    <div className="mapa" role="table" aria-label={descricao}>
      <div className="mapa-linha" role="row" style={grade}>
        <span role="columnheader" />
        {colunas.map((c) => (
          <span key={c} role="columnheader" className="t-legenda mapa-cab">
            {c}
          </span>
        ))}
      </div>
      {linhas.map((l, i) => (
        <div key={l} className="mapa-linha" role="row" style={grade}>
          <span role="rowheader" className="t-corpo-sm suave mapa-dia">
            {l}
          </span>
          {celulas[i]!.map((c, j) => (
            <span
              key={j}
              role="cell"
              title={c.titulo}
              className={cx("mapa-cel t-legenda n", `nivel-${c.nivel}`)}
            >
              {c.texto}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Tabela em pílulas: cabeçalho cinza e cada linha numa pílula. */
export function Tabela<T>({
  colunas,
  linhas,
  chave,
  aoClicar,
  vazio,
  larguraMinima = 720,
}: {
  colunas: { titulo: ReactNode; largura?: string; celula: (l: T) => ReactNode }[];
  linhas: T[];
  chave: (l: T) => string;
  aoClicar?: (l: T) => void;
  vazio?: ReactNode;
  larguraMinima?: number;
}) {
  const grade = { gridTemplateColumns: colunas.map((c) => c.largura ?? "1fr").join(" ") };
  return (
    <div className="rolagem">
      <div className="tabela" role="table" style={{ minWidth: larguraMinima }}>
        <div className="cab tabela-linha" role="row" style={grade}>
          {colunas.map((c, i) => (
            <span key={i} role="columnheader">
              {c.titulo}
            </span>
          ))}
        </div>
        {linhas.length === 0 && vazio}
        {linhas.map((l) => (
          <div
            key={chave(l)}
            role="row"
            className={cx("pilula tabela-linha", aoClicar && "clicavel")}
            style={grade}
            onClick={aoClicar ? () => aoClicar(l) : undefined}
            tabIndex={aoClicar ? 0 : undefined}
            onKeyDown={aoClicar ? (e) => e.key === "Enter" && aoClicar(l) : undefined}
          >
            {colunas.map((c, i) => (
              <span key={i} role="cell" className="t-corpo-sm">
                {c.celula(l)}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
