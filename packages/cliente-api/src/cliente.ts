// Cliente HTTP da API: token no cabeçalho, renovação automática e erros padronizados.
// Usado pelo app do agente e pelo console. Nenhum dos dois fala MQTT: tudo passa pela API.
import type {
  ArgumentosDe,
  Dispositivo,
  Endpoint,
  ErroApi,
  RespostaDe,
  SessaoDto,
  UsuarioDto,
} from "@botoeira/contrato";
import { endpoints } from "@botoeira/contrato";

/** Onde o cliente guarda a sessão: SecureStore no app, localStorage no console. */
export interface Armazenamento {
  ler(chave: string): Promise<string | null>;
  gravar(chave: string, valor: string): Promise<void>;
  apagar(chave: string): Promise<void>;
}

export interface Sessao {
  tokenAcesso: string;
  tokenRenovacao: string;
  /** Quando o token de acesso expira, em epoch ms. */
  expiraEm: number;
  usuario: UsuarioDto;
}

export interface OpcoesCliente {
  armazenamento: Armazenamento;
  /** Prefixo das chaves guardadas: app e console não dividem sessão na mesma origem. */
  prefixo: string;
  servidorPadrao: string;
  /** Para testes. Padrão: o fetch global. */
  fetch?: typeof fetch;
  /** Para testes. Padrão: Date.now. */
  agora?: () => number;
}

export class ErroRequisicao extends Error {
  constructor(
    public status: number,
    public dados: ErroApi,
  ) {
    super(dados.mensagem);
  }
}

type Ouvinte = (s: Sessao | null) => void;

/** Monta a URL: troca os :params e acrescenta a consulta (listas viram "a,b", datas viram ISO). */
export function montarCaminho(
  url: string,
  params?: Record<string, unknown>,
  consulta?: Record<string, unknown>,
): string {
  const caminho = url.replace(/:(\w+)/g, (_, nome: string) => {
    const v = params?.[nome];
    if (v === undefined || v === null) throw new Error(`Falta o parâmetro :${nome} em ${url}`);
    return encodeURIComponent(String(v));
  });
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(consulta ?? {})) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) {
      if (v.length) q.set(k, v.join(","));
    } else q.set(k, v instanceof Date ? v.toISOString() : String(v));
  }
  const s = q.toString();
  return s ? `${caminho}?${s}` : caminho;
}

export class ClienteApi {
  private sessao: Sessao | null = null;
  private servidor: string;
  private renovando: Promise<Sessao | null> | null = null;
  private ouvintes = new Set<Ouvinte>();
  private readonly chaveSessao: string;
  private readonly chaveServidor: string;
  private readonly fetch: typeof fetch;
  private readonly agora: () => number;

  constructor(private opcoes: OpcoesCliente) {
    this.servidor = opcoes.servidorPadrao;
    this.chaveSessao = `${opcoes.prefixo}.sessao`;
    this.chaveServidor = `${opcoes.prefixo}.servidor`;
    this.fetch = opcoes.fetch ?? ((...a) => globalThis.fetch(...a));
    this.agora = opcoes.agora ?? Date.now;
  }

  async carregar(): Promise<Sessao | null> {
    const a = this.opcoes.armazenamento;
    this.servidor = (await a.ler(this.chaveServidor)) || this.opcoes.servidorPadrao;
    const bruto = await a.ler(this.chaveSessao);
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
    await this.opcoes.armazenamento.gravar(this.chaveServidor, this.servidor);
  }

  aoMudarSessao(fn: Ouvinte): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  private async salvar(s: Sessao | null) {
    this.sessao = s;
    if (s) await this.opcoes.armazenamento.gravar(this.chaveSessao, JSON.stringify(s));
    else await this.opcoes.armazenamento.apagar(this.chaveSessao);
    this.ouvintes.forEach((fn) => fn(s));
  }

  private paraSessao(r: SessaoDto): Sessao {
    return {
      tokenAcesso: r.tokenAcesso,
      tokenRenovacao: r.tokenRenovacao,
      expiraEm: this.agora() + r.expiraEmSegundos * 1000,
      usuario: r.usuario,
    };
  }

  /** O dispositivo (plataforma, rótulo, versão) aparece em "Onde você está conectado" e em Acessos. */
  async login(email: string, senha: string, dispositivo?: Dispositivo): Promise<Sessao> {
    const r = await this.chamar(endpoints.login, {
      corpo: { email, senha, ...(dispositivo ? { dispositivo } : {}) },
    });
    const s = this.paraSessao(r);
    await this.salvar(s);
    return s;
  }

  /** Autocadastro: cria a conta e já entra. */
  async cadastrar(nome: string, email: string, senha: string): Promise<Sessao> {
    const r = await this.chamar(endpoints.cadastrar, { corpo: { nome, email, senha } });
    const s = this.paraSessao(r);
    await this.salvar(s);
    return s;
  }

  /** Guarda a sessão devolvida por outra entrada (convite aceito, código do painel). */
  async adotar(r: SessaoDto): Promise<Sessao> {
    const s = this.paraSessao(r);
    await this.salvar(s);
    return s;
  }

  /** Atualiza os dados do usuário guardados na sessão (ex.: depois do primeiro acesso). */
  async atualizarUsuario(usuario: UsuarioDto) {
    if (this.sessao) await this.salvar({ ...this.sessao, usuario });
  }

  async logout(tokenPush?: string | null) {
    const s = this.sessao;
    await this.salvar(null);
    if (s)
      await this.chamar(endpoints.sair, {
        corpo: { tokenRenovacao: s.tokenRenovacao, tokenPush: tokenPush ?? undefined },
      }).catch(() => undefined);
  }

  /** Token de acesso válido (renova se faltar menos de 1 minuto). */
  async tokenValido(): Promise<string | null> {
    if (!this.sessao) return null;
    if (this.sessao.expiraEm - this.agora() > 60_000) return this.sessao.tokenAcesso;
    return (await this.renovar())?.tokenAcesso ?? null;
  }

  /** Uma renovação por vez: chamadas simultâneas esperam a mesma. */
  private renovar(): Promise<Sessao | null> {
    if (!this.renovando) {
      const atual = this.sessao;
      this.renovando = (async () => {
        if (!atual) return null;
        try {
          const r = await this.chamar(endpoints.renovar, {
            corpo: { tokenRenovacao: atual.tokenRenovacao },
          });
          const s = this.paraSessao(r);
          await this.salvar(s);
          return s;
        } catch (e) {
          // sessão revogada (logout, usuário desativado): volta para o login
          if (e instanceof ErroRequisicao && e.status === 401) await this.salvar(null);
          return null;
        }
      })().finally(() => {
        this.renovando = null;
      });
    }
    return this.renovando;
  }

  /** Chama um endpoint do contrato, com os tipos de entrada e de resposta dele. */
  chamar<E extends Endpoint>(e: E, args: ArgumentosDe<E> = {} as ArgumentosDe<E>) {
    const a = args as {
      params?: Record<string, unknown>;
      consulta?: Record<string, unknown>;
      corpo?: unknown;
    };
    return this.requisicao<RespostaDe<E>>(
      e.metodo,
      montarCaminho(e.url, a.params, a.consulta),
      a.corpo,
      e.acesso !== "publico",
    );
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
      r = await this.fetch(`${this.servidor}${caminho}`, {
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

export const mensagemDeErro = (e: unknown) =>
  e instanceof ErroRequisicao
    ? e.dados.mensagem
    : e instanceof Error
      ? e.message
      : "Erro inesperado";
