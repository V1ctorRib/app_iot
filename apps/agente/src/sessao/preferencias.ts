// Ajustes locais do aparelho: som e vibracao dos avisos de chamado normal, a aparencia e se o
// alarme ja foi testado neste celular. (O alerta de emergencia SEMPRE toca e vibra - RF07.)
import { useEffect, useState } from "react";
import { armazenamento } from "./armazenamento";

export type Aparencia = "claro" | "escuro" | "sistema";

export interface Preferencias {
  som: boolean;
  vibracao: boolean;
  aparencia: Aparencia;
  /** O alarme de emergencia ja tocou neste aparelho (Perfil, tutorial ou a faixa da fila). */
  alarmeTestado: boolean;
}

const CHAVE = "botoeira.preferencias";
let atual: Preferencias = { som: true, vibracao: true, aparencia: "sistema", alarmeTestado: false };
let lidas = false;
const ouvintes = new Set<(p: Preferencias) => void>();

armazenamento
  .ler(CHAVE)
  .then((v) => {
    if (v) {
      atual = { ...atual, ...JSON.parse(v) };
      ouvintes.forEach((fn) => fn(atual));
    }
  })
  .catch(() => undefined)
  .finally(() => {
    lidas = true;
    ouvintes.forEach((fn) => fn({ ...atual }));
  });

/** As preferencias guardadas ja foram lidas (antes disso, valem os padroes). */
export const preferenciasLidas = () => lidas;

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
