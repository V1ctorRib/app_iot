// Ajustes locais do aparelho: som e vibracao dos avisos de chamado normal e a aparencia.
// (O alerta de emergencia SEMPRE toca e vibra - RF07.)
import { useEffect, useState } from "react";
import { armazenamento } from "./armazenamento";

export type Aparencia = "claro" | "escuro" | "sistema";

export interface Preferencias {
  som: boolean;
  vibracao: boolean;
  aparencia: Aparencia;
}

const CHAVE = "botoeira.preferencias";
let atual: Preferencias = { som: true, vibracao: true, aparencia: "sistema" };
const ouvintes = new Set<(p: Preferencias) => void>();

armazenamento
  .ler(CHAVE)
  .then((v) => {
    if (v) {
      atual = { ...atual, ...JSON.parse(v) };
      ouvintes.forEach((fn) => fn(atual));
    }
  })
  .catch(() => undefined);

export const preferencias = () => atual;

export async function salvarPreferencias(p: Partial<Preferencias>) {
  atual = { ...atual, ...p };
  ouvintes.forEach((fn) => fn(atual));
  await armazenamento.gravar(CHAVE, JSON.stringify(atual));
}

export function usePreferencias(): Preferencias {
  const [p, setP] = useState(atual);
  useEffect(() => {
    ouvintes.add(setP);
    return () => {
      ouvintes.delete(setP);
    };
  }, []);
  return p;
}
