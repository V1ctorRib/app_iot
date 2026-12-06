import { createBrowserRouter, createMemoryRouter, Navigate, type RouteObject } from "react-router";
import { Casco, Exige, telaInicial } from "./casco/Casco";
import { useSessao } from "./sessao";
import { Acessos } from "./telas/admin/Acessos";
import { Auditoria } from "./telas/admin/Auditoria";
import { Configuracoes } from "./telas/admin/Configuracoes";
import { Pessoas } from "./telas/admin/Pessoas";
import { Rotas } from "./telas/admin/Rotas";
import { Saude } from "./telas/admin/Saude";
import { Onde } from "./telas/analise/Onde";
import { Quando } from "./telas/analise/Quando";
import { VisaoGeral } from "./telas/analise/VisaoGeral";
import { AceitarConvite, Entrar, RedefinirSenha } from "./telas/entrada/Entrada";
import { Agora } from "./telas/operacao/Agora";
import { Avisos } from "./telas/operacao/Avisos";
import { Historico } from "./telas/operacao/Historico";
import { Sala } from "./telas/operacao/Sala";
import { Salas } from "./telas/operacao/Salas";
import { Painel } from "./telas/painel/Painel";

function Inicio() {
  const { pode } = useSessao();
  return <Navigate to={telaInicial(pode) ?? "/entrar"} replace />;
}

export const ROTAS: RouteObject[] = [
  { path: "/entrar", element: <Entrar /> },
  { path: "/convite", element: <AceitarConvite /> },
  { path: "/redefinir-senha", element: <RedefinirSenha /> },
  { path: "/painel", element: <Painel /> },
  {
    element: <Casco />,
    children: [
      { index: true, element: <Inicio /> },
      {
        path: "agora",
        element: (
          <Exige permissoes={["operacao.ver"]}>
            <Agora />
          </Exige>
        ),
      },
      {
        path: "salas",
        element: (
          <Exige permissoes={["operacao.ver"]}>
            <Salas />
          </Exige>
        ),
      },
      {
        path: "salas/:id",
        element: (
          <Exige permissoes={["operacao.ver"]}>
            <Sala />
          </Exige>
        ),
      },
      {
        path: "avisos",
        element: (
          <Exige permissoes={["avisos.receber"]}>
            <Avisos />
          </Exige>
        ),
      },
      {
        path: "historico",
        element: (
          <Exige permissoes={["chamados.ver"]}>
            <Historico />
          </Exige>
        ),
      },
      {
        path: "analise",
        element: (
          <Exige permissoes={["analise.ver"]}>
            <VisaoGeral />
          </Exige>
        ),
      },
      {
        path: "analise/quando",
        element: (
          <Exige permissoes={["analise.ver"]}>
            <Quando />
          </Exige>
        ),
      },
      {
        path: "analise/onde",
        element: (
          <Exige permissoes={["analise.ver"]}>
            <Onde />
          </Exige>
        ),
      },
      {
        path: "pessoas",
        element: (
          <Exige permissoes={["usuarios.gerir", "usuarios.aprovar"]}>
            <Pessoas />
          </Exige>
        ),
      },
      {
        path: "acessos",
        element: (
          <Exige permissoes={["usuarios.gerir"]}>
            <Acessos />
          </Exige>
        ),
      },
      {
        path: "rotas",
        element: (
          <Exige permissoes={["rotas.gerir", "salas.gerir"]}>
            <Rotas />
          </Exige>
        ),
      },
      {
        path: "configuracoes",
        element: (
          <Exige permissoes={["config.ver"]}>
            <Configuracoes />
          </Exige>
        ),
      },
      {
        path: "auditoria",
        element: (
          <Exige permissoes={["auditoria.ver"]}>
            <Auditoria />
          </Exige>
        ),
      },
      {
        path: "saude",
        element: (
          <Exige permissoes={["sistema.ver"]}>
            <Saude />
          </Exige>
        ),
      },
      { path: "*", element: <Inicio /> },
    ],
  },
];

export const criarRotas = () => createBrowserRouter(ROTAS, { basename: "/console" });
/** Para os testes. */
export const criarRotasEmMemoria = (inicial: string) =>
  createMemoryRouter(ROTAS, { initialEntries: [inicial] });
