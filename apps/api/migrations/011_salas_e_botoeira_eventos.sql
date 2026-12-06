-- Salas: onde ficam (andar, bloco) e quantas pessoas cabem, para a operacao e a analise. A sala que
-- surge pela botoeira (codigo desconhecido) fica com cadastrada_em nulo ate o administrador cadastrar.
ALTER TABLE salas
  ADD COLUMN andar         text,
  ADD COLUMN bloco         text,
  ADD COLUMN capacidade    integer CHECK (capacidade > 0),
  ADD COLUMN cadastrada_em timestamptz;
-- as salas que ja existem foram cadastradas (a seed e o administrador): nao viram aviso
UPDATE salas SET cadastrada_em = criado_em;

-- Desde quando a botoeira esta online (nulo quando offline): mostra ha quanto tempo esta estavel.
ALTER TABLE botoeiras ADD COLUMN online_desde timestamptz;
UPDATE botoeiras SET online_desde = ultimo_sinal_em WHERE status = 'online';

-- Historico da botoeira: mudancas de status (online/offline), reconexoes (um "online" que nao veio
-- retido do broker) e mudancas de estado da tela. Alimenta a confiabilidade e o detalhe da sala.
CREATE TABLE botoeira_eventos (
  id        bigserial PRIMARY KEY,
  sala_id   uuid NOT NULL REFERENCES salas (id) ON DELETE CASCADE,
  tipo      text NOT NULL CHECK (tipo IN ('online', 'offline', 'estado')),
  estado    text,
  anterior  text,
  retido    boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX botoeira_eventos_sala ON botoeira_eventos (sala_id, criado_em DESC);
CREATE INDEX botoeira_eventos_criado ON botoeira_eventos (criado_em);
