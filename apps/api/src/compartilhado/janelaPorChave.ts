/**
 * Contagem por chave (ex.: IP) numa janela fixa de tempo, na memoria do processo.
 *
 * Usada no limite de tentativas de login e de cadastro. Com uma instancia do backend, como no
 * piloto, a memoria basta; com varias, a contagem passa para o banco (Fase 4).
 * As chaves vencidas sao apagadas periodicamente, para a memoria nao crescer sem limite.
 */
export class JanelaPorChave {
  private readonly contagens = new Map<string, { n: number; desde: number }>();
  private readonly limpeza: ReturnType<typeof setInterval>;

  constructor(
    private readonly limite: number,
    private readonly janelaMs: number,
    private readonly agora: () => number = Date.now,
  ) {
    this.limpeza = setInterval(() => this.limparVencidas(), janelaMs);
    this.limpeza.unref(); // nao segura o processo aberto
  }

  /** Quantas ocorrencias a chave tem na janela atual. */
  contagem(chave: string): number {
    const c = this.contagens.get(chave);
    return c && this.agora() - c.desde < this.janelaMs ? c.n : 0;
  }

  /** A chave ja atingiu o limite na janela atual. */
  estourou(chave: string): boolean {
    return this.contagem(chave) >= this.limite;
  }

  /** Registra uma ocorrencia e devolve a contagem na janela atual, ja com ela. */
  registrar(chave: string): number {
    const c = this.contagens.get(chave);
    if (c && this.agora() - c.desde < this.janelaMs) return ++c.n;
    this.contagens.set(chave, { n: 1, desde: this.agora() });
    return 1;
  }

  /** Desfaz uma ocorrencia registrada na janela atual (ex.: a tentativa reservada nao era falha). */
  desfazer(chave: string): void {
    const c = this.contagens.get(chave);
    if (c && this.agora() - c.desde < this.janelaMs && c.n > 0) c.n--;
  }

  limparVencidas(): void {
    const agora = this.agora();
    for (const [chave, c] of this.contagens)
      if (agora - c.desde >= this.janelaMs) this.contagens.delete(chave);
  }

  get tamanho(): number {
    return this.contagens.size;
  }

  encerrar(): void {
    clearInterval(this.limpeza);
  }
}
