-- Fase 2: ciclo de vida do chamado (docs/adr/0002-ciclo-de-vida-do-chamado.md).
-- Principio: o sistema nunca encerra um chamado sozinho. Ele marca, avisa e deixa uma pessoa decidir.

-- A botoeira deixou de acompanhar o chamado (reiniciou ou a sala fez outro pedido).
-- O chamado continua valendo; so nao recebe mais resposta na tela da botoeira.
ALTER TABLE chamados ADD COLUMN botoeira_desvinculada_em timestamptz;

-- Desde quando a botoeira esta no estado atual, para avisar a gestao quando a sala fica
-- "aguardando" sem nenhum chamado no sistema (o chamado se perdeu no caminho).
ALTER TABLE botoeiras ADD COLUMN estado_desde timestamptz;
ALTER TABLE botoeiras ADD COLUMN aguardando_avisado boolean NOT NULL DEFAULT false;
UPDATE botoeiras SET estado_desde = ultimo_sinal_em WHERE estado IS NOT NULL;
