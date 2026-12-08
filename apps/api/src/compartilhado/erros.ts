/** Erro de negocio com status HTTP. Mensagens sao seguras para mostrar ao usuario. */
export class ErroHttp extends Error {
  constructor(
    public readonly status: number,
    public readonly codigo: string,
    mensagem: string,
    public readonly extra?: Record<string, unknown>,
  ) {
    super(mensagem);
  }
}

export const naoEncontrado = (msg = "Nao encontrado") => new ErroHttp(404, "nao_encontrado", msg);
export const proibido = (msg = "Sem permissao") => new ErroHttp(403, "proibido", msg);
export const naoAutenticado = (msg = "Sessao invalida ou expirada") =>
  new ErroHttp(401, "nao_autenticado", msg);
export const conflito = (codigo: string, msg: string, extra?: Record<string, unknown>) =>
  new ErroHttp(409, codigo, msg, extra);
export const invalido = (msg: string, extra?: Record<string, unknown>) =>
  new ErroHttp(400, "invalido", msg, extra);
