import type { Endpoint, RespostaDe, SaidaDe } from "@botoeira/contrato";
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  onRequestHookHandler,
  RouteOptions,
} from "fastify";
import type { z } from "zod";

/**
 * Validação por Zod nas rotas que declaram schema. A entrada inválida vira o próprio ZodError (o
 * tratador de erros responde 400 com os campos). A saída passa pelo schema da resposta, que
 * funciona como lista branca: campo que não está no contrato não sai da API.
 */
export function instalarZod(app: FastifyInstance): void {
  app.setValidatorCompiler<z.ZodType>(({ schema }) => (dados) => {
    // sem corpo o Fastify entrega null: vira undefined, para o .default() do schema valer
    const r = schema.safeParse(dados ?? undefined);
    return r.success ? { value: r.data } : { error: r.error };
  });
  app.setSerializerCompiler<z.ZodType>(
    ({ schema }) =>
      (dados) =>
        JSON.stringify(schema.parse(dados)),
  );
}

export type RequisicaoDe<E extends Endpoint> = FastifyRequest<{
  Params: SaidaDe<E["params"]>;
  Querystring: SaidaDe<E["consulta"]>;
  Body: SaidaDe<E["corpo"]>;
}>;

/** O handler devolve a resposta (o status vem do endpoint) ou usa o `rep` para responder. */
export type Tratador<E extends Endpoint> = (
  req: RequisicaoDe<E>,
  rep: FastifyReply,
) => Promise<RespostaDe<E> | FastifyReply | void>;

/**
 * Registra a rota descrita no contrato. A checagem de acesso roda no onRequest, antes da
 * validação: sem token é 401 e sem a permissão é 403, qualquer que seja o corpo.
 */
export function registrarEndpoint<E extends Endpoint>(
  app: FastifyInstance,
  e: E,
  tratador: Tratador<E>,
): void {
  const guarda: onRequestHookHandler[] =
    e.acesso === "publico"
      ? []
      : e.acesso === "autenticado"
        ? [app.autenticar]
        : [app.exigirPermissao(...(typeof e.acesso === "string" ? [e.acesso] : e.acesso))];
  const status = e.status ?? (e.resposta ? 200 : 204);

  const rota: RouteOptions = {
    method: e.metodo,
    url: e.url,
    onRequest: guarda,
    schema: {
      ...(e.params ? { params: e.params } : {}),
      ...(e.consulta ? { querystring: e.consulta } : {}),
      ...(e.corpo ? { body: e.corpo } : {}),
      ...(e.resposta ? { response: { [status]: e.resposta } } : {}),
    },
    handler: async (req, rep) => {
      const r = await tratador(req as RequisicaoDe<E>, rep);
      if (r === rep) return rep;
      return rep.code(status).send(status === 204 ? undefined : r);
    },
  };
  app.route(rota);
}
