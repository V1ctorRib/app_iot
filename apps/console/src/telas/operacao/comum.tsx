import { Chip } from "@botoeira/design-system";
import type { ChamadoDto } from "@botoeira/contrato";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { duracao, nomeSala, segundosDesde } from "../../util/formato";

/** "Agora" que anda sozinho, para os tempos de espera subirem sem buscar de novo. */
export function useRelogio(intervaloMs = 15_000) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), intervaloMs);
    return () => clearInterval(t);
  }, [intervaloMs]);
  return agora;
}

/** Quanto tempo o chamado está na etapa atual (ou levou, se acabou). */
export function tempoDoChamado(c: ChamadoDto, agora: number): number {
  const fim = c.concluidoEm ?? c.canceladoEm;
  if (fim) return (new Date(fim).getTime() - new Date(c.recebidoEm).getTime()) / 1000;
  if (c.assumidoEm) return segundosDesde(c.assumidoEm, agora);
  return segundosDesde(c.recebidoEm, agora);
}

export const acimaDaMeta = (c: ChamadoDto, agora: number) =>
  c.status === "aguardando" &&
  c.metaRespostaSeg !== null &&
  segundosDesde(c.recebidoEm, agora) > c.metaRespostaSeg;

/** O cartão de chamado do quadro (Agora, detalhe da sala). */
export function CartaoChamado({ c, agora }: { c: ChamadoDto; agora: number }) {
  const atrasado = acimaDaMeta(c, agora);
  const selo =
    c.prioridade === "alta" && c.status !== "atendido" ? (
      <Chip cor="vermelho">Emergência</Chip>
    ) : atrasado ? (
      <Chip cor="laranja">Acima da meta de {duracao(c.metaRespostaSeg)}</Chip>
    ) : c.assumidoPor ? (
      <Chip cor={c.status === "atendido" ? "verde" : "laranja"}>{c.assumidoPor.nome}</Chip>
    ) : c.tentativas > 1 ? (
      <Chip>{c.tentativas}º envio da botoeira</Chip>
    ) : null;
  return (
    <Link className="card gap-2 p-3.5 no-underline" to={`/salas/${c.sala.id}`}>
      <div className="topo">
        <span className="t-titulo-sm">{nomeSala(c.sala)}</span>
        <span className={`t-corpo-sm n${atrasado ? " texto-laranja" : " suave"}`}>
          {duracao(tempoDoChamado(c, agora))}
        </span>
      </div>
      <span className="t-corpo-sm suave">{c.descricao}</span>
      <div className="linha flex-wrap gap-1.5">
        {c.areas.map((a) => (
          <Chip key={a.id}>{a.nome}</Chip>
        ))}
        {c.semRota && <Chip cor="roxo">Sem rota</Chip>}
        {selo}
      </div>
    </Link>
  );
}
