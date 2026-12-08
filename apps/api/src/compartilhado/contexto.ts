import type { FastifyRequest } from "fastify";

/** De onde veio a requisicao (para a auditoria e os acessos). */
export interface Origem {
  ip: string | null;
  agenteUsuario: string | null;
}

export function origemDe(req: FastifyRequest): Origem {
  const ua = req.headers["user-agent"];
  return { ip: req.ip || null, agenteUsuario: typeof ua === "string" ? ua.slice(0, 300) : null };
}
