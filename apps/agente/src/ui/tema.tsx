// Tema do app: a paleta clara ou escura da Base Nuvem, conforme a preferência da pessoa (Perfil →
// Aparência) ou o sistema. Os componentes pegam as cores daqui, nunca de hex soltos.
import { cores, type Paleta } from "@botoeira/design-system/nativo";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { usePreferencias } from "../sessao/preferencias";

interface Tema {
  c: Paleta;
  escuro: boolean;
}

const Ctx = createContext<Tema>({ c: cores.claro, escuro: false });

export function ProvedorTema({ children }: { children: ReactNode }) {
  const { aparencia } = usePreferencias();
  const sistema = useColorScheme();
  const escuro = aparencia === "sistema" ? sistema === "dark" : aparencia === "escuro";
  const valor = useMemo(() => ({ c: escuro ? cores.escuro : cores.claro, escuro }), [escuro]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useTema = () => useContext(Ctx);

/** Branco fixo, para texto sobre o vermelho da emergência nos dois temas (como no protótipo). */
export const BRANCO = cores.claro.canvas;
