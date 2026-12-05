import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api/cliente";
import type { UsuarioDto as Usuario } from "@botoeira/contrato";
import type { Sessao } from "@botoeira/cliente-api";
import { tokenPushAtual } from "../notificacoes/push";
import { endpoints } from "@botoeira/contrato";

interface ValorSessao {
  carregando: boolean;
  usuario: Usuario | null;
  /** Agente que ainda nao escolheu a area: precisa responder o questionario do primeiro acesso. */
  precisaQuestionario: boolean;
  entrar(email: string, senha: string, servidor: string): Promise<void>;
  cadastrar(nome: string, email: string, senha: string, servidor: string): Promise<void>;
  concluirPrimeiroAcesso(nome: string, areaId: string): Promise<void>;
  sair(): Promise<void>;
}

const Ctx = createContext<ValorSessao | null>(null);

export function SessaoProvider({ children }: { children: ReactNode }) {
  const [carregando, setCarregando] = useState(true);
  const [sessao, setSessao] = useState<Sessao | null>(null);

  useEffect(() => {
    const parar = api.aoMudarSessao(setSessao);
    api
      .carregar()
      .then(setSessao)
      .finally(() => setCarregando(false));
    return parar;
  }, []);

  const valor = useMemo<ValorSessao>(() => {
    const usuario = sessao?.usuario ?? null;
    return {
      carregando,
      usuario,
      precisaQuestionario: !!usuario && usuario.perfil === "agente" && usuario.areas.length === 0,
      async entrar(email, senha, servidor) {
        await api.definirServidor(servidor);
        await api.login(email, senha);
      },
      async cadastrar(nome, email, senha, servidor) {
        await api.definirServidor(servidor);
        await api.cadastrar(nome, email, senha);
      },
      async concluirPrimeiroAcesso(nome, areaId) {
        const u = await api.chamar(endpoints.primeiroAcesso, { corpo: { nome, areaId } });
        await api.atualizarUsuario(u);
      },
      async sair() {
        // logout: revoga a sessao e tira este aparelho da lista de push (RF01)
        await api.logout(tokenPushAtual());
      },
    };
  }, [carregando, sessao]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useSessao(): ValorSessao {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSessao fora do SessaoProvider");
  return v;
}

export const veTodasAsAreas = (u: Usuario | null) => !!u && u.perfil !== "agente";
