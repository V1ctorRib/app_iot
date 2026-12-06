// Sessão do app: os tokens (no SecureStore, pelo @botoeira/cliente-api) e quem está logado, com o
// que pode fazer (/auth/eu). As permissões só servem para mostrar ou esconder telas: o servidor
// confere tudo de novo (regra 1 do projeto).
import { endpoints, type EuDto, type Permissao, type UsuarioDto } from "@botoeira/contrato";
import type { Sessao } from "@botoeira/cliente-api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { api } from "../api/cliente";
import { tokenPushAtual } from "../notificacoes/push";

interface ValorSessao {
  /** Lendo a sessão guardada ou o /auth/eu da primeira vez. */
  carregando: boolean;
  usuario: UsuarioDto | null;
  /** Nulo sem sessão; com sessão, chega logo depois (enquanto isso, carregando). */
  eu: EuDto | null;
  erroEu: unknown;
  pode(p: Permissao): boolean;
  recarregarEu(): Promise<unknown>;
  entrar(email: string, senha: string, servidor: string): Promise<void>;
  cadastrar(nome: string, email: string, senha: string, servidor: string): Promise<void>;
  concluirPrimeiroAcesso(nome: string, areaId: string): Promise<void>;
  sair(): Promise<void>;
}

const Ctx = createContext<ValorSessao | null>(null);

/** Este aparelho, como aparece na lista de sessões ("Android · Moto G", versão do app). */
function esteAparelho() {
  const plataforma = Platform.OS === "android" || Platform.OS === "ios" ? Platform.OS : "web";
  const rotulo = (Device.modelName ?? (plataforma === "web" ? "Navegador" : null))?.slice(0, 60);
  const versaoApp = Constants.expoConfig?.version?.slice(0, 30);
  return {
    plataforma,
    ...(rotulo ? { rotulo } : {}),
    ...(versaoApp ? { versaoApp } : {}),
  } as const;
}

export function SessaoProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [lendo, setLendo] = useState(true);
  const [sessao, setSessao] = useState<Sessao | null>(null);

  useEffect(() => {
    const parar = api.aoMudarSessao(setSessao);
    api
      .carregar()
      .then(setSessao)
      .finally(() => setLendo(false));
    return parar;
  }, []);

  const usuarioId = sessao?.usuario.id ?? null;
  const consultaEu = useQuery({
    queryKey: ["eu", usuarioId],
    queryFn: () => api.chamar(endpoints.eu),
    enabled: !!usuarioId,
    staleTime: 30_000,
    // quem espera aprovação vê a liberação sem precisar sair e entrar
    refetchInterval: (q) => (q.state.data?.aprovacao === "pendente" ? 15_000 : 5 * 60_000),
  });

  // Ao trocar de pessoa, nada do cache da anterior fica para trás
  useEffect(() => {
    if (!usuarioId) qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "areas" });
  }, [usuarioId, qc]);

  const valor = useMemo<ValorSessao>(() => {
    const eu = usuarioId ? (consultaEu.data ?? null) : null;
    const permissoes = new Set(eu?.permissoes ?? []);
    return {
      carregando: lendo || (!!usuarioId && consultaEu.isPending),
      usuario: sessao?.usuario ?? null,
      eu,
      erroEu: consultaEu.error,
      pode: (p) => permissoes.has(p),
      recarregarEu: () => consultaEu.refetch(),
      async entrar(email, senha, servidor) {
        await api.definirServidor(servidor);
        await api.login(email, senha, esteAparelho());
      },
      async cadastrar(nome, email, senha, servidor) {
        await api.definirServidor(servidor);
        await api.cadastrar(nome, email, senha);
      },
      async concluirPrimeiroAcesso(nome, areaId) {
        const u = await api.chamar(endpoints.primeiroAcesso, { corpo: { nome, areaId } });
        await api.atualizarUsuario(u);
        await consultaEu.refetch();
      },
      async sair() {
        // logout: revoga a sessão e tira este aparelho da lista de push (RF01)
        await api.logout(tokenPushAtual());
      },
    };
  }, [lendo, sessao, usuarioId, consultaEu]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSessao(): ValorSessao {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSessao fora do SessaoProvider");
  return v;
}
