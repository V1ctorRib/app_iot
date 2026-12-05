# Testes de aceite (seção 12 da especificação)

Automáticos: `cd backend && npm test` (precisa do PostgreSQL do Docker). Arquivo: [backend/tests/integration/aceite.test.ts](../backend/tests/integration/aceite.test.ts).

| ID | Cenário | Como é verificado | Situação |
|---|---|---|---|
| T01 | Chamado normal `ar_ligar` | Automático (fila da Segurança, push, respostas `a_caminho`/`concluido` publicadas) + manual com a botoeira no Wokwi | ✅ automático |
| T02 | Isolamento: `limpeza` só para a Limpeza | Automático (lista e push) + validado de ponta a ponta pelo WebSocket | ✅ automático |
| T03 | Reenvio da botoeira | Automático (3 tentativas → 1 chamado, tentativa 3) | ✅ automático |
| T04 | Cancelamento pela sala | Automático | ✅ automático |
| T05 | Emergência | Automático (Segurança + Gestão, push de emergência). **Manual:** alerta com o app fechado, em 2 aparelhos | ✅ backend / ⏳ aparelho |
| T06 | Botoeira desligada (Last Will) | Automático (status `offline` no painel) + manual: parar a simulação no Wokwi | ✅ automático |
| T07 | Backend reinicia com chamado aberto | Automático (persistência) + reconciliação pelo estado retido (automático) | ✅ automático |
| T08 | Abrir chamado de outra área por ID | Automático (404 + registro em `auditoria_acessos`) | ✅ automático |
| T09 | Código desconhecido → Triagem | Automático (Triagem + aviso à Gestão) | ✅ automático |
| T10 | Ação em chamado de outra área | Automático (negado, nada publicado na botoeira, auditoria) | ✅ automático |
| T11 | Dois agentes tocam "A caminho" juntos | Automático (um 200, outro 409 "Em atendimento por…") | ✅ automático |
| T12 | Usuário desativado / logout | Automático (token e refresh recusados, push removido; WebSocket derrubado pelo servidor) | ✅ automático |
| T13 | Botoeira assina a resposta de outra sala | **Manual** com o broker privado (`--profile broker`): `mosquitto_sub -u sala-03 -P ... -t 'RAIZ/sala-04/resposta'` deve ser negado | ⏳ piloto |
| T14 | Várias botoeiras ao mesmo tempo | Automático (12 salas, cada mensagem 2x, sem perda nem duplicação) | ✅ automático |

## Roteiro manual (secao 12, "Como validar o isolamento")

1. `cd backend && npm run seed:demo` cria um agente por área e um gestor (senha `Demo@2026`).
2. Envie um chamado de cada tipo: `npm run simular:chamado -- ar_ligar`, `apoio`, `manut_luz`, `limpeza`, `ti`, `emergencia`, `item_novo`.
3. Entre com cada usuário (um aparelho ou navegador por usuário) e confira lista, push e tempo real. Cada um vê só a própria área, e o gestor vê todas.
4. Com o token de um agente, tente abrir ou agir em chamado de outra área: tudo responde 404 e aparece em `auditoria_acessos`.
5. Registre o resultado no relatório de aceite.
