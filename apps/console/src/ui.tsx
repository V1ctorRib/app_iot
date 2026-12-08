// Peças de tela do console que se repetem: o topo da página e os estados de carregando e de erro.
import { mensagemDeErro } from "@botoeira/cliente-api";
import { Banner, Segmentos } from "@botoeira/design-system";
import { endpoints } from "@botoeira/contrato";
import type { ReactNode } from "react";
import { useConsulta } from "./api";
import { useEu } from "./sessao";
import { BotaoAjuda } from "./tutorial/Tutorial";

export function Topo({
  titulo,
  subtitulo,
  acoes,
}: {
  titulo: ReactNode;
  subtitulo?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <div className="topo">
      <div>
        <div className="linha gap-2">
          <h1 className="t-pagina">{titulo}</h1>
          <BotaoAjuda />
        </div>
        {subtitulo && <p className="t-corpo-sm suave">{subtitulo}</p>}
      </div>
      {acoes && <div className="acoes">{acoes}</div>}
    </div>
  );
}

/** Mostra carregando, o erro (com a mensagem do servidor) ou o conteúdo. */
export function Estado<T>({
  consulta,
  children,
}: {
  consulta: { data: T | undefined; error: unknown; isPending: boolean };
  children: (dados: T) => ReactNode;
}) {
  if (consulta.error)
    return (
      <Banner
        cor="vermelho"
        titulo="Não deu para carregar"
        texto={mensagemDeErro(consulta.error)}
      />
    );
  if (consulta.isPending || consulta.data === undefined)
    return (
      <p className="t-corpo-sm suave" role="status">
        Carregando…
      </p>
    );
  return <>{children(consulta.data)}</>;
}

/** Mensagem de erro de uma ação, perto do botão. */
export function ErroAcao({ erro }: { erro: unknown }) {
  if (!erro) return null;
  return (
    <p className="t-corpo-sm texto-vermelho" role="alert">
      {mensagemDeErro(erro)}
    </p>
  );
}

/**
 * As abas de área no topo (Todas, Segurança, Manutenção...): só as áreas que a pessoa vê.
 * O filtro vai para o servidor, que responde 404 para uma área fora do escopo.
 */
export function FiltroDeArea({
  valor,
  aoMudar,
}: {
  valor: string;
  aoMudar: (areaId: string) => void;
}) {
  const eu = useEu();
  const areas = useConsulta(endpoints.listarAreas);
  const visiveis = (areas.data ?? []).filter(
    (a) => eu.escopo.todas || eu.escopo.areaIds.includes(a.id),
  );
  if (visiveis.length < 2) return null;
  return (
    <Segmentos
      rotulo="Área"
      valor={valor}
      aoMudar={aoMudar}
      opcoes={[
        { valor: "", rotulo: "Todas" },
        ...visiveis.map((a) => ({ valor: a.id, rotulo: a.nome })),
      ]}
    />
  );
}

/** Os argumentos de consulta de um filtro de área ("" = todas). */
export const consultaDeArea = (areaId: string) => (areaId ? { areaIds: [areaId] } : {});
