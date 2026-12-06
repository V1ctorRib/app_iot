// Quem está no console: a sessão guardada e o /auth/eu (permissões e escopo). As permissões só
// decidem o que mostrar; quem protege é o servidor, que responde 403 ou 404 de qualquer forma.
import type { EuDto, Permissao } from "@botoeira/contrato";
import { endpoints } from "@botoeira/contrato";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { cliente } from "./api";

interface ContextoSessao {
  /** undefined enquanto carrega; null sem sessão. */
  eu: EuDto | null | undefined;
  pode: (p: Permissao) => boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  sair: () => Promise<void>;
  recarregar: () => Promise<void>;
}

const Contexto = createContext<ContextoSessao | null>(null);

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [eu, setEu] = useState<EuDto | null | undefined>(undefined);
  const qc = useQueryClient();

  const recarregar = useCallback(async () => {
    if (!cliente.sessaoAtual) return setEu(null);
    try {
      setEu(await cliente.chamar(endpoints.eu));
    } catch {
      setEu(null);
    }
  }, []);

  useEffect(() => {
    void cliente.carregar().then(recarregar);
    // sessão revogada em outra aba, ou renovação recusada: volta para a entrada
    return cliente.aoMudarSessao((s) => {
      if (!s) {
        setEu(null);
        qc.clear();
      }
    });
  }, [recarregar, qc]);

  const entrar = useCallback(
    async (email: string, senha: string) => {
      await cliente.login(email, senha);
      await recarregar();
    },
    [recarregar],
  );

  const sair = useCallback(async () => {
    await cliente.logout();
    qc.clear();
  }, [qc]);

  const pode = useCallback((p: Permissao) => !!eu?.permissoes.includes(p), [eu]);

  return (
    <Contexto.Provider value={{ eu, pode, entrar, sair, recarregar }}>{children}</Contexto.Provider>
  );
}

export function useSessao() {
  const c = useContext(Contexto);
  if (!c) throw new Error("useSessao fora do ProvedorSessao");
  return c;
}

/** Para as telas dentro do casco: a sessão já está carregada. */
export function useEu(): EuDto {
  const { eu } = useSessao();
  if (!eu) throw new Error("useEu sem sessão");
  return eu;
}
