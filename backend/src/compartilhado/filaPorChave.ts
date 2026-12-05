/**
 * Executa as tarefas de uma mesma chave uma de cada vez, na ordem de chegada; chaves diferentes
 * correm em paralelo. Usada para tratar as mensagens MQTT de cada sala em ordem (um
 * "cancelamento" seguido de "ocioso" nunca e processado ao contrario), sem travar as outras salas.
 * A fila de uma chave e apagada quando esvazia.
 */
export class FilaPorChave {
  private readonly filas = new Map<string, Promise<unknown>>();

  executar<T>(chave: string, tarefa: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(chave) ?? Promise.resolve();
    const resultado = anterior.then(tarefa, tarefa);
    const fim = resultado.catch(() => undefined);
    this.filas.set(chave, fim);
    void fim.then(() => {
      if (this.filas.get(chave) === fim) this.filas.delete(chave);
    });
    return resultado;
  }

  get chavesAtivas(): number {
    return this.filas.size;
  }
}
