-- Fase 2 (ADR-0002): a botoeira acompanha um chamado por vez. Desde a 003, so o aberto mais recente
-- de cada sala fica sem a marca "botoeira nao acompanha mais". Os dados de antes da 003 podem ter
-- varios abertos sem marca na mesma sala: marca todos, menos o mais recente. Nada e encerrado.
WITH marcados AS (
  UPDATE chamados c
     SET botoeira_desvinculada_em = now(), atualizado_em = now()
   WHERE c.status IN ('aguardando', 'a_caminho')
     AND c.botoeira_desvinculada_em IS NULL
     AND EXISTS (
       SELECT 1 FROM chamados n
        WHERE n.sala_id = c.sala_id
          AND n.status IN ('aguardando', 'a_caminho')
          AND n.botoeira_desvinculada_em IS NULL
          AND (n.recebido_em, n.id) > (c.recebido_em, c.id))
  RETURNING c.id
)
INSERT INTO chamado_eventos (chamado_id, tipo, detalhe)
SELECT id, 'botoeira_desvinculada', '{"motivo": "pedido_novo"}'::jsonb FROM marcados;
