import { hash, verify } from '@node-rs/argon2';

// argon2id (padrao da biblioteca) com parametros recomendados pela OWASP.
const OPCOES = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const gerarHashSenha = (senha: string) => hash(senha, OPCOES);

export async function senhaConfere(senhaHash: string, senha: string): Promise<boolean> {
  try {
    return await verify(senhaHash, senha);
  } catch {
    return false;
  }
}

/** Regras minimas de senha para cadastro. */
export function validarForcaSenha(senha: string): string | null {
  if (senha.length < 8) return 'A senha precisa ter pelo menos 8 caracteres';
  return null;
}
