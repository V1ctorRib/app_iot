// Cliente HTTP do backend: token no cabecalho, renovacao automatica e erros padronizados.
// O app NUNCA fala MQTT: tudo passa por aqui (secao 8).
import { armazenamento } from "../sessao/armazenamento";
import type { ErroApi, Sessao } from "./tipos";

const CHAVE_SESSAO = "botoeira.sessao";
const CHAVE_SERVIDOR = "botoeira.servidor";

// Na web servida pelo proprio backend (http://IP:3000/app), a API esta na mesma origem.
const webServidaPeloBackend =
  typeof window !== "undefined" &&
  typeof window.location !== "undefined" &&
  window.location.pathname.startsWith("/app");

export const SERVIDOR_PADRAO = webServidaPeloBackend
  ? window.location.origin
  : (process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000");

export class ErroRequisicao extends Error {
  constructor(
    public status: number,
    public dados: ErroApi,
  ) {
    super(dados.mensagem);
  }
}

type Ouvinte = (s: Sessao | null) => void;

class ClienteApi {
  private sessao: Sessao | null = null;
  private servidor = SERVIDOR_PADRAO;
  private renovando: Promise<Sessao | null> | null = null;
  private ouvintes = new Set<Ouvinte>();

  async carregar(): Promise<Sessao | null> {
    this.servidor = (await armazenamento.ler(CHAVE_SERVIDOR)) || SERVIDOR_PADRAO;
    const bruto = await armazenamento.ler(CHAVE_SESSAO);
    this.sessao = bruto ? (JSON.parse(bruto) as Sessao) : null;
    return this.sessao;
  }

  get urlServidor() {
    return this.servidor;
  }
  get sessaoAtual() {
    return this.sessao;
  }

  async definirServidor(url: string) {
    this.servidor = url.trim().replace(/\/+$/, "");
    await armazenamento.gravar(CHAVE_SERVIDOR, this.servidor);
  }

  aoMudarSessao(fn: Ouvinte): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  private async salvar(s: Sessao | null) {
    this.sessao = s;
    if (s) await armazenamento.gravar(CHAVE_SESSAO, JSON.stringify(s));
    else await armazenamento.apagar(CHAVE_SESSAO);
    this.ouvintes.forEach((fn) => fn(s));
  }

  private paraSessao(r: {
    tokenAcesso: string;
    tokenRenovacao: string;
    expiraEmSegundos: number;
    usuario: Sessao["usuario"];
  }): Sessao {
    return {
      tokenAcesso: r.tokenAcesso,
      tokenRenovacao: r.tokenRenovacao,
      expiraEm: Date.now() + r.expiraEmSegundos * 1000,
      usuario: r.usuario,
    };
  }

  async login(email: string, senha: string): Promise<Sessao> {
    const r = await this.requisicao<Parameters<ClienteApi["paraSessao"]>[0]>(
      "POST",
      "/auth/login",
      { email, senha },
      false,
    );
    const s = this.paraSessao(r);
    await this.salvar(s);
    return s;
  }

  /** Autocadastro: cria a conta (agente, ainda sem area) e ja entra. */
  async cadastrar(nome: string, email: string, senha: string): Promise<Sessao> {
    const r = await this.requisicao<Parameters<ClienteApi["paraSessao"]>[0]>(
      "POST",
      "/auth/cadastro",
      { nome, email, senha },
      false,
    );
    const s = this.paraSessao(r);
    await this.salvar(s);
    return s;
  }

  /** Atualiza os dados do usuario guardados na sessao (ex.: depois do questionario). */
  async atualizarUsuario(usuario: Sessao["usuario"]) {
    if (this.sessao) await this.salvar({ ...this.sessao, usuario });
  }

  async logout(tokenPush?: string | null) {
    const s = this.sessao;
    await this.salvar(null);
    if (s)
      await this.requisicao(
        "POST",
        "/auth/logout",
        { tokenRenovacao: s.tokenRenovacao, tokenPush: tokenPush ?? undefined },
        false,
      ).catch(() => undefined);
  }

  /** Token de acesso valido (renova se faltar menos de 1 minuto). */
  async tokenValido(): Promise<string | null> {
    if (!this.sessao) return null;
    if (this.sessao.expiraEm - Date.now() > 60_000) return this.sessao.tokenAcesso;
    return (await this.renovar())?.tokenAcesso ?? null;
  }

  private renovar(): Promise<Sessao | null> {
    if (!this.renovando) {
      const atual = this.sessao;
      this.renovando = (async () => {
        if (!atual) return null;
        try {
          const r = await this.requisicao<Parameters<ClienteApi["paraSessao"]>[0]>(
            "POST",
            "/auth/refresh",
            { tokenRenovacao: atual.tokenRenovacao },
            false,
          );
          const s = this.paraSessao(r);
          await this.salvar(s);
          return s;
        } catch (e) {
          // sessao revogada (logout, usuario desativado): volta para o login
          if (e instanceof ErroRequisicao && e.status === 401) await this.salvar(null);
          return null;
        }
      })().finally(() => {
        this.renovando = null;
      });
    }
    return this.renovando;
  }

  get<T>(caminho: string) {
    return this.requisicao<T>("GET", caminho);
  }
  post<T>(caminho: string, corpo?: unknown) {
    return this.requisicao<T>("POST", caminho, corpo);
  }
  patch<T>(caminho: string, corpo?: unknown) {
    return this.requisicao<T>("PATCH", caminho, corpo);
  }
  delete<T>(caminho: string) {
    return this.requisicao<T>("DELETE", caminho);
  }

  async requisicao<T>(
    metodo: string,
    caminho: string,
    corpo?: unknown,
    autenticar = true,
    repetindo = false,
  ): Promise<T> {
    const cab: Record<string, string> = { accept: "application/json" };
    if (corpo !== undefined) cab["content-type"] = "application/json";
    if (autenticar) {
      const t = await this.tokenValido();
      if (!t)
        throw new ErroRequisicao(401, {
          codigo: "nao_autenticado",
          mensagem: "Sessão expirada. Entre novamente.",
        });
      cab.authorization = `Bearer ${t}`;
    }

    let r: Response;
    try {
      r = await fetch(`${this.servidor}${caminho}`, {
        method: metodo,
        headers: cab,
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
    } catch {
      throw new ErroRequisicao(0, {
        codigo: "sem_conexao",
        mensagem: `Sem conexão com o servidor (${this.servidor}).`,
      });
    }

    if (r.status === 401 && autenticar && !repetindo && (await this.renovar()))
      return this.requisicao<T>(metodo, caminho, corpo, autenticar, true);
    if (r.status === 204) return undefined as T;

    const texto = await r.text();
    const dados = texto ? JSON.parse(texto) : undefined;
    if (!r.ok)
      throw new ErroRequisicao(r.status, dados ?? { codigo: "erro", mensagem: `Erro ${r.status}` });
    return dados as T;
  }

  /** URL do WebSocket com o token atual. */
  async urlTempoReal(): Promise<string | null> {
    const t = await this.tokenValido();
    return t ? `${this.servidor.replace(/^http/, "ws")}/ws?token=${encodeURIComponent(t)}` : null;
  }
}

export const api = new ClienteApi();

export const mensagemDeErro = (e: unknown) =>
  e instanceof ErroRequisicao
    ? e.dados.mensagem
    : e instanceof Error
      ? e.message
      : "Erro inesperado";
