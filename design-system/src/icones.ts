// Ícones de traço de 1,5 px numa grade de 24 px, tirados do protótipo. Herdam a cor do texto.
// Só os traçados (SVG sem o <svg>), para o console (React DOM) e o app (react-native-svg) usarem.

export const ICONES = {
  agora: ["M3 12h4l3-8 4 16 3-8h4"],
  salas: ["rect:3,3,7,7,1.5", "rect:14,3,7,7,1.5", "rect:3,14,7,7,1.5", "rect:14,14,7,7,1.5"],
  avisos: ["M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
  historico: ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5", "M12 7v5l3 2"],
  visao: ["M4 20V10", "M10 20V4", "M16 20v-7", "M22 20H2"],
  relogio: ["circle:12,12,9", "M12 7v5l3 2"],
  caminho: ["circle:6,19,2", "circle:18,5,2", "M8 19h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h8"],
  pessoas: [
    "circle:9,8,3.5",
    "M2.5 20a6.5 6.5 0 0 1 13 0",
    "M16 4.5a3.5 3.5 0 0 1 0 7",
    "M18 14.5a6.5 6.5 0 0 1 3.5 5.5",
  ],
  pessoa: ["circle:12,8,4", "M4 21a8 8 0 0 1 16 0"],
  chave: ["circle:8,15,4", "M11 12l9-9", "M17 6l3 3"],
  rota: ["rect:5,5,14,14,2", "circle:12,12,3"],
  ajustes: [
    "M4 6h10",
    "circle:16,6,2",
    "M4 12h4",
    "M12 12h8",
    "circle:10,12,2",
    "M4 18h12",
    "circle:18,18,2",
  ],
  lista: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  escudo: ["M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"],
  tv: ["rect:2,4,20,13,2", "M8 21h8", "M12 17v4"],
  alerta: ["M12 3L2 20h20z", "M12 10v4", "M12 17.5v.5"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  fechar: ["M6 6l12 12M18 6L6 18"],
  seta: ["M5 12h14M13 6l6 6-6 6"],
  voltar: ["M19 12H5", "M11 6l-6 6 6 6"],
  busca: ["circle:11,11,7", "M20 20l-3.5-3.5"],
  alvo: ["circle:12,12,8", "circle:12,12,3"],
  celular: ["rect:6,2,12,20,2.5", "M11 18h2"],
  carregando: [
    "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6",
  ],
  transferir: ["M12 2v20M4 6l16 12M20 6L4 18"],
  // Do app do agente
  sair: ["M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3", "M10 17l5-5-5-5", "M15 12H3"],
  som: ["M11 5L6 9H3v6h3l5 4z", "M15.5 8.5a5 5 0 0 1 0 7", "M18.5 5.5a9 9 0 0 1 0 13"],
  info: ["circle:12,12,9", "M12 11v5", "M12 8h.01"],
  chevron: ["M9 6l6 6-6 6"],
  externo: ["M14 4h6v6", "M20 4l-9 9", "M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"],
} as const;

export type NomeIcone = keyof typeof ICONES;

/** Um traçado: "M..." é path; "rect:x,y,w,h,r" e "circle:cx,cy,r" são as outras formas. */
export type Traco =
  | { tipo: "path"; d: string }
  | { tipo: "rect"; x: number; y: number; w: number; h: number; r: number }
  | { tipo: "circle"; cx: number; cy: number; r: number };

export function tracos(nome: NomeIcone): Traco[] {
  return ICONES[nome].map((t) => {
    if (t.startsWith("rect:")) {
      const [x, y, w, h, r] = t.slice(5).split(",").map(Number) as [
        number,
        number,
        number,
        number,
        number,
      ];
      return { tipo: "rect", x, y, w, h, r };
    }
    if (t.startsWith("circle:")) {
      const [cx, cy, r] = t.slice(7).split(",").map(Number) as [number, number, number];
      return { tipo: "circle", cx, cy, r };
    }
    return { tipo: "path", d: t };
  });
}
