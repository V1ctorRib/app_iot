// A API falsa dos testes (MSW): cada teste diz o que o servidor responde.
import type { EuDto, Permissao } from "@botoeira/contrato";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { setupServer } from "msw/node";

export const API = "http://localhost:3000";
export const servidor = setupServer();

export const AREAS = [
  { id: "a-seg", codigo: "seguranca", nome: "Segurança", ativa: true },
  { id: "a-lim", codigo: "limpeza", nome: "Limpeza", ativa: true },
];

const PERMISSOES: Record<string, Permissao[]> = {
  agente: ["chamados.ver", "chamados.atender", "turnos.registrar"],
  lider: [
    "chamados.ver",
    "chamados.atender",
    "operacao.ver",
    "avisos.receber",
    "avisos.resolver",
    "analise.ver",
    "usuarios.aprovar",
    "config.ver",
  ],
  gestor: [
    "chamados.ver",
    "chamados.atender",
    "chamados.ver_todas_areas",
    "chamados.exportar",
    "operacao.ver",
    "avisos.receber",
    "avisos.resolver",
    "analise.ver",
    "analise.ver_pessoas",
    "sistema.ver",
    "painel.ver",
    "config.ver",
  ],
  painel: ["painel.ver"],
  administrador: [
    "chamados.ver",
    "chamados.ver_todas_areas",
    "chamados.exportar",
    "operacao.ver",
    "avisos.receber",
    "avisos.resolver",
    "analise.ver",
    "analise.ver_pessoas",
    "sistema.ver",
    "painel.ver",
    "config.ver",
    "config.gerir",
    "usuarios.aprovar",
    "usuarios.gerir",
    "areas.gerir",
    "salas.gerir",
    "rotas.gerir",
    "auditoria.ver",
  ],
};

export function eu(perfil: keyof typeof PERMISSOES, extra: Partial<EuDto> = {}): EuDto {
  const todas = perfil === "gestor" || perfil === "painel" || perfil === "administrador";
  return {
    id: `u-${perfil}`,
    nome: `Pessoa ${perfil}`,
    email: `${perfil}@teste.local`,
    perfil: perfil as EuDto["perfil"],
    ativo: true,
    areas: todas ? [] : [{ id: "a-lim", codigo: "limpeza", nome: "Limpeza" }],
    permissoes: PERMISSOES[perfil]!,
    escopo: todas ? { todas: true } : { todas: false, areaIds: ["a-lim"] },
    aprovacao: "aprovado",
    areaSolicitada: null,
    emServico: false,
    sessaoId: "s1",
    // os testes de tela já viram o tutorial; o teste do tutorial passa tutoriais: []
    tutoriais: [{ id: "console", versao: 1000, pulado: false, vistoEm: "2026-12-01T12:00:00Z" }],
    ...extra,
  };
}

/** Entra com a pessoa: a sessão guardada e o /auth/eu, mais as rotas que o casco sempre busca. */
export function entrarComo(pessoa: EuDto) {
  localStorage.setItem(
    "botoeira.console.sessao",
    JSON.stringify({
      tokenAcesso: "A",
      tokenRenovacao: "R",
      expiraEm: Date.now() + 3_600_000,
      usuario: pessoa,
    }),
  );
  servidor.use(
    http.get(`${API}/auth/eu`, () => HttpResponse.json(pessoa)),
    http.get(`${API}/areas`, () => HttpResponse.json(AREAS)),
    http.get(`${API}/avisos`, () => HttpResponse.json([])),
    http.get(`${API}/aprovacoes`, () => HttpResponse.json([])),
  );
}

/** Guarda os corpos mandados a um POST, PUT ou PATCH, e responde com o JSON dado. */
export function receber(
  metodo: "post" | "put" | "patch",
  caminho: string,
  resposta: JsonBodyType = {},
) {
  const corpos: unknown[] = [];
  servidor.use(
    http[metodo](`${API}${caminho}`, async ({ request }) => {
      corpos.push(await request.json().catch(() => null));
      return HttpResponse.json(resposta);
    }),
  );
  return corpos;
}

/** Responde um GET com um JSON e guarda as URLs pedidas. */
export function responder(caminho: string, corpo: JsonBodyType) {
  const pedidos: URL[] = [];
  servidor.use(
    http.get(`${API}${caminho}`, ({ request }) => {
      pedidos.push(new URL(request.url));
      return HttpResponse.json(corpo);
    }),
  );
  return pedidos;
}
