import { tracos, type NomeIcone } from "../icones.js";

export function Icone({
  nome,
  tamanho = 18,
  espessura = 1.5,
  rotulo,
}: {
  nome: NomeIcone;
  tamanho?: number;
  espessura?: number;
  /** Sem rótulo o ícone é decorativo (aria-hidden). */
  rotulo?: string;
}) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={espessura}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={rotulo ? undefined : true}
      role={rotulo ? "img" : undefined}
      aria-label={rotulo}
    >
      {tracos(nome).map((t, i) =>
        t.tipo === "path" ? (
          <path key={i} d={t.d} />
        ) : t.tipo === "rect" ? (
          <rect key={i} x={t.x} y={t.y} width={t.w} height={t.h} rx={t.r} />
        ) : (
          <circle key={i} cx={t.cx} cy={t.cy} r={t.r} />
        ),
      )}
    </svg>
  );
}
