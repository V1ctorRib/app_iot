import type { ReactNode } from "react";
import { cx } from "./classes.js";

/** Controle segmentado (as abas de área no topo das telas). */
export function Segmentos<T extends string>({
  opcoes,
  valor,
  aoMudar,
  rotulo,
}: {
  opcoes: readonly { valor: T; rotulo: ReactNode }[];
  valor: T;
  aoMudar: (v: T) => void;
  rotulo: string;
}) {
  return (
    <div className="segmentos" role="radiogroup" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          role="radio"
          aria-checked={o.valor === valor}
          className={cx("btn segmento", o.valor === valor && "ativo")}
          onClick={() => aoMudar(o.valor)}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

/** Abas de página (Configurações, ficha da pessoa). */
export function Abas<T extends string>({
  abas,
  valor,
  aoMudar,
}: {
  abas: readonly { valor: T; rotulo: ReactNode; contador?: number }[];
  valor: T;
  aoMudar: (v: T) => void;
}) {
  return (
    <div className="abas-pagina" role="tablist">
      {abas.map((a) => (
        <button
          key={a.valor}
          type="button"
          role="tab"
          aria-selected={a.valor === valor}
          className={cx("aba-pagina", a.valor === valor && "ativa")}
          onClick={() => aoMudar(a.valor)}
        >
          {a.rotulo}
          {a.contador !== undefined && <span className="contador">{a.contador}</span>}
        </button>
      ))}
    </div>
  );
}

export function Interruptor({
  ligado,
  aoMudar,
  rotulo,
  desabilitado,
}: {
  ligado: boolean;
  aoMudar: (v: boolean) => void;
  rotulo: string;
  desabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      disabled={desabilitado}
      className={cx("interruptor", ligado && "ligado")}
      onClick={() => aoMudar(!ligado)}
    >
      <span />
    </button>
  );
}

export function Gaveta({
  aberta,
  aoFechar,
  titulo,
  children,
}: {
  aberta: boolean;
  aoFechar: () => void;
  titulo: ReactNode;
  children: ReactNode;
}) {
  if (!aberta) return null;
  return (
    <div className="gaveta-fundo" onClick={aoFechar}>
      <aside
        className="gaveta"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && aoFechar()}
      >
        <div className="topo">
          <span className="t-titulo">{titulo}</span>
          <button type="button" className="btn btn-icone" aria-label="Fechar" onClick={aoFechar}>
            ×
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}
