import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cx, type Cor } from "./classes.js";

export type VarianteBotao = "padrao" | "primario" | "suave" | "perigo";

/** Classes do botão, para usar também em links (<Link className={classeBotao(...)}>). */
export const classeBotao = (variante: VarianteBotao = "padrao", grande = false, icone = false) =>
  cx(
    "btn",
    variante !== "padrao" && `btn-${variante}`,
    grande && "btn-grande",
    icone && "btn-icone",
  );

export function Botao({
  variante = "padrao",
  grande,
  soIcone,
  className,
  type = "button",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: VarianteBotao;
  grande?: boolean;
  /** Botão só com ícone: precisa de aria-label. */
  soIcone?: boolean;
}) {
  return (
    <button type={type} className={cx(classeBotao(variante, grande, soIcone), className)} {...p} />
  );
}

export function Chip({
  cor,
  className,
  ...p
}: HTMLAttributes<HTMLSpanElement> & { cor?: Exclude<Cor, "cinza"> }) {
  return <span className={cx("chip", cor && `chip-${cor}`, className)} {...p} />;
}

/** O quadrado de situação. Sempre com o nome ao lado: a cor sozinha não informa. */
export function Ponto({ cor, className }: { cor: Cor; className?: string }) {
  return <span aria-hidden="true" className={cx("q", `q-${cor}`, className)} />;
}

export function Contador({
  tinta,
  className,
  ...p
}: HTMLAttributes<HTMLSpanElement> & { tinta?: boolean }) {
  return <span className={cx("contador", tinta && "contador-tinta", className)} {...p} />;
}

type Div = HTMLAttributes<HTMLDivElement>;
export const Painel = ({ className, ...p }: Div) => (
  <section className={cx("painel", className)} {...p} />
);
export const Card = ({ className, ...p }: Div) => <div className={cx("card", className)} {...p} />;
export const Caixa = ({ className, ...p }: Div) => (
  <div className={cx("caixa", className)} {...p} />
);
export const Pilula = ({ className, ...p }: Div) => (
  <div className={cx("pilula", className)} {...p} />
);
export const Divisor = () => <div className="divisor" role="separator" />;

/** Card aninhado: o rótulo fora, o valor numa caixa um tom abaixo, e uma nota embaixo. */
export function CardMetrica({
  rotulo,
  valor,
  nota,
  corNota,
}: {
  rotulo: ReactNode;
  valor: ReactNode;
  nota?: ReactNode;
  corNota?: "verde" | "laranja" | "vermelho";
}) {
  return (
    <Card>
      <span className="t-corpo-sm suave">{rotulo}</span>
      <Caixa>
        <span className="n-lg">{valor}</span>
      </Caixa>
      {nota !== undefined && (
        <span className={cx("t-legenda", corNota && `texto-${corNota}`)}>{nota}</span>
      )}
    </Card>
  );
}

export function Tile({
  grande,
  className,
  ...p
}: HTMLAttributes<HTMLSpanElement> & { grande?: boolean }) {
  return <span className={cx("tile", grande && "tile-g", className)} {...p} />;
}

export function Avatar({ nome, className }: { nome: string; className?: string }) {
  const iniciais = nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
  return (
    <span className={cx("avatar", className)} aria-hidden="true">
      {iniciais}
    </span>
  );
}

/** Rótulo com as marcas de canto em L. */
export const Cantos = ({ children }: { children: ReactNode }) => (
  <span className="cantos">{children}</span>
);

export function Campo({
  rotulo,
  ajuda,
  erro,
  children,
  className,
}: {
  rotulo: ReactNode;
  ajuda?: ReactNode;
  erro?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("campo", className)}>
      <span className="t-legenda">{rotulo}</span>
      {children}
      {erro ? (
        <span className="t-legenda texto-vermelho">{erro}</span>
      ) : (
        ajuda && <span className="t-legenda">{ajuda}</span>
      )}
    </label>
  );
}

export const Entrada = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => (
  <input className={cx("entrada", className)} {...p} />
);
export const Selecao = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select className={cx("entrada", className)} {...p} />
);
export const AreaDeTexto = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea className={cx("entrada", className)} {...p} />
);

/** Faixa de destaque (emergência, achado, aviso). */
export function Banner({
  cor,
  icone,
  titulo,
  texto,
  acoes,
}: {
  cor: "vermelho" | "laranja" | "azul" | "verde";
  icone?: ReactNode;
  titulo: ReactNode;
  texto?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <div
      className={cx("card banner", `banner-${cor}`)}
      role={cor === "vermelho" ? "alert" : undefined}
    >
      {icone && <span className="tile banner-tile">{icone}</span>}
      <div className="banner-corpo">
        <p className="t-titulo">{titulo}</p>
        {texto && <p className="t-corpo-sm banner-texto">{texto}</p>}
      </div>
      {acoes && <div className="acoes">{acoes}</div>}
    </div>
  );
}

export function Vazio({ titulo, texto }: { titulo: ReactNode; texto?: ReactNode }) {
  return (
    <div className="caixa vazio">
      <p className="t-titulo-sm">{titulo}</p>
      {texto && <p className="t-corpo-sm suave">{texto}</p>}
    </div>
  );
}
