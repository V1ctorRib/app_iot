# Protótipo de referência

As telas aprovadas da plataforma nova, exportadas do Claude Design no Base Nuvem. Servem de
referência visual para o console (`apps/console`) e o app do agente (`apps/agente`).

**Só referência: nada aqui é importado pelo código.** Os arquivos `.dc.html` dependem do runtime do
Claude Design e não abrem sozinhos no navegador.

| Prefixo | Onde vira código |
|---|---|
| `Main`, `Sidebar` | casco do console (menu lateral por permissão) |
| `ag-*` | telas do app do agente |
| `op-*` | Operação no console (Agora, Salas, Avisos, Histórico) |
| `an-*` | Análise no console |
| `ad-*` | Administração no console (Pessoas, Acessos, Rotas, Configurações, Auditoria, Saúde) |
| `tv-painel` | painel de parede, `/console/painel` |

`plataforma.css` é a base dos componentes React do design system. `canvas.json` guarda a disposição
das pranchas.

Os dados das telas são fictícios. Wi-Fi (RSSI) e versão do firmware aparecem em `ad-saude` mas ficam
fora do produto, porque exigiriam mudar o contrato MQTT.
