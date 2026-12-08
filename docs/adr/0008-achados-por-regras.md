# ADR-0008: Achados por regras, sem IA

- Status: aceito
- Data: 2026-12-05
- Proposta: [propostas/produto-e-ux.md](../propostas/produto-e-ux.md), seção 5.2

## Contexto

A análise do console mostra "achados": frases como "Às terças, das 14h às 16h, a Limpeza espera em
média 18 min; com uma pessoa a mais a espera cai para 7 min". Elas podem ser geradas por um modelo
de linguagem ou por regras.

## Decisão

- **Sete regras em SQL**, cada uma com limites configuráveis e uma frase-modelo em português:
  Capacidade, Reincidência, Rota faltando, Transferência, Desistência, Ninguém em serviço e
  Botoeira instável.
- Cada regra é `{tipo, frequencia, consultar(db, limites, agora), redigir(caso)}`. O motor faz
  upsert pela chave do caso, atualiza o mesmo achado enquanto o caso existe e fecha os que sumiram.
- As frases saem de `portugues.ts` (`listaDias`, `plural`, `faixaHoras`, `duracao`), com teste de
  frase exata.
- Os achados respeitam o escopo por área, e nomes de pessoas só aparecem para quem tem
  `analise.ver_pessoas`.

## Por que sem IA na primeira versão

- O número na frase precisa ser verificável: o achado leva os `chamado_ids` que o sustentam.
- Sem custo por consulta, sem dado saindo do servidor do Hub e sem frase diferente a cada execução.
- Os testes provam o limite mínimo, a frase e o fechamento de cada regra.

## Onde a IA pode entrar depois

Resumir as observações escritas pelos agentes ao concluir chamados. Fica fora deste PR.

## Consequências

- Tabela `achados` (migration 017) e testes T38a a T38g, um por regra.
- Mudar um limite é configuração; criar uma regra nova é código com teste.
