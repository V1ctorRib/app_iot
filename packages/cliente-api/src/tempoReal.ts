import type { EventoTempoReal } from "@botoeira/contrato";

export type EstadoConexao = "conectando" | "conectado" | "desconectado";

export interface OpcoesTempoReal {
  /** URL do WebSocket com o token atual; null quando não há sessão. */
  url: () => Promise<string | null>;
  aoEvento: (e: EventoTempoReal) => void;
  aoEstado?: (e: EstadoConexao) => void;
  /** Para testes. Padrão: o WebSocket global. */
  criarSocket?: (url: string) => WebSocket;
  /** Espera antes da tentativa n (começa em 1). Padrão: 1 s, 2 s, 4 s... até 30 s. */
  espera?: (tentativa: number) => number;
}

/**
 * Conexão de tempo real que se refaz sozinha, com espera crescente. O servidor só manda eventos
 * das áreas do usuário; quem consome não filtra nada. Devolve a função que encerra.
 *
 * "conectado" só é avisado quando chega a mensagem `conectado` do servidor, e não quando o socket
 * abre: o servidor confere o token antes de inscrever a conexão, e um evento desse meio tempo não
 * chega. Quem busca tudo de novo ao conectar precisa buscar depois da inscrição, senão perde o que
 * mudou nesse intervalo.
 */
export function abrirTempoReal(o: OpcoesTempoReal): () => void {
  const criar = o.criarSocket ?? ((url: string) => new WebSocket(url));
  const espera = o.espera ?? ((n: number) => Math.min(30_000, 1000 * 2 ** (n - 1)));
  let ws: WebSocket | null = null;
  let encerrado = false;
  let tentativas = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pulso: ReturnType<typeof setInterval> | undefined;

  const reagendar = () => {
    if (encerrado) return;
    o.aoEstado?.("desconectado");
    tentativas += 1;
    timer = setTimeout(() => void conectar(), espera(tentativas));
  };

  async function conectar() {
    if (encerrado) return;
    o.aoEstado?.("conectando");
    const url = await o.url();
    if (encerrado) return;
    if (!url) {
      o.aoEstado?.("desconectado");
      return;
    }
    ws = criar(url);
    ws.onopen = () => {
      pulso = setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25_000);
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string" || ev.data === "pong") return;
      try {
        const e = JSON.parse(ev.data) as EventoTempoReal;
        if (e.tipo === "conectado") {
          tentativas = 0;
          o.aoEstado?.("conectado");
        }
        o.aoEvento(e);
      } catch {
        /* mensagem inválida: ignora */
      }
    };
    ws.onclose = () => {
      clearInterval(pulso);
      ws = null;
      reagendar();
    };
  }

  void conectar();
  return () => {
    encerrado = true;
    clearTimeout(timer);
    clearInterval(pulso);
    ws?.close();
  };
}
