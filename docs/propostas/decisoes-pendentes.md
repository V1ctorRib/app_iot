# Decisões

As decisões que o grupo precisava tomar antes de cada fase, com as opções, a nossa recomendação e o
que foi decidido depois da [revisão do autor](revisao-das-propostas.md) e da
[nossa resposta](resposta-a-revisao.md). Os detalhes estão no documento da fase correspondente.

| # | Pergunta | Opções | Recomendação | Decisão | Fase | Quem decide |
|---|---|---|---|---|---|---|
| D1 | O autocadastro fica? | A) Remover, como na especificação · B) Manter com aprovação do administrador | **B**, desligado por padrão | **Mantido como está, para a demonstração.** A 1.1 impede que essa configuração vá ao piloto | [1.2](fase-1-brechas-de-seguranca.md#12-autocadastro) | Grupo |
| D2 | A botoeira guarda o chamado ativo e o contador na flash e retoma o chamado depois de reiniciar? | Sim · Não (fica só a marcação no backend) | **Sim** | **Sim** | [2.1](fase-2-ciclo-de-vida-do-chamado.md#21-a-botoeira-reinicia-e-o-chamado-fica-aberto-para-sempre) | Autor do firmware |
| D2b | Existe algum caminho em que a botoeira publica `ocioso` com o chamado ainda em andamento? | — | Pelo código, só depois do cancelamento ou do "Atendido" | Em aberto (confirmar com o autor) | 2.1 | Autor do firmware (confirmar) |
| D3 | A botoeira continua reenviando depois da 3ª tentativa? | A) Reenvio com intervalo maior, sem limite · B) Tópico retido `chamado_atual` · C) Não mudar | **A** | **A** | [2.2](fase-2-ciclo-de-vida-do-chamado.md#22-o-backend-fica-fora-do-ar-e-o-chamado-se-perde) | Autor do firmware |
| D4 | Pedido novo com outro ativo: o que acontece com o anterior? | A) Os dois valem, o anterior marcado · B) O novo cancela o anterior · C) A botoeira acompanha vários | **A** | **A** | [2.3](fase-2-ciclo-de-vida-do-chamado.md#23-a-sala-faz-um-pedido-novo-e-o-anterior-fica-órfão) | Grupo |
| D5 | A botoeira pergunta "Cancelar e pedir este?" antes de trocar de pedido? | Sim · Não | **Sim** (emergência sem pergunta) | **Sim** | 2.3 | Autor do firmware |
| D6 | Transferir uma emergência mantém a Gestão no chamado? | A) Troca só a área de quem transferiu · B) Emergência não se transfere · C) Como hoje | **A** | **A** | [2.4](fase-2-ciclo-de-vida-do-chamado.md#24-transferir-uma-emergência-tira-também-a-gestão) | Grupo |
| D7 | Mudar o tópico de chamados para `<raiz>/<sala>/chamados`? | Sim, com transição · Não (e corrigir a promessa da especificação) | **Sim** | Fica para a Fase 3 | [3.1](fase-3-piloto.md#31-tópico-de-chamados-por-sala) | Autor do firmware + grupo |
| D8 | Fazer a F4 (resposta com o id do chamado)? | Sim · Depois do piloto | **Sim**, se couber antes do piloto | Fica para a Fase 3 | [3.2](fase-3-piloto.md#32-mudanças-obrigatórias-no-firmware-para-o-piloto) | Autor do firmware |
| D9 | Reconhecer o alerta de emergência para o alerta em todos os aparelhos? | Em todos · Só no de quem reconheceu | **Em todos**, mostrando quem assumiu | **Em todos** (implementado na Fase 3) | [3.4](fase-3-piloto.md#34-alerta-de-emergência-com-o-app-fechado-rf07) | Grupo |
| D10 | Onde o sistema vai rodar no piloto? | Servidor do Hub · Nuvem | Em aberto (depende do Hub) | Fica para a Fase 3 | [4](fase-4-escala.md) | Grupo + Hub |
| D11 | Por quanto tempo o histórico fica guardado (LGPD)? | — | Em aberto (depende do Hub) | Fica para a Fase 3 | [3.9](fase-3-piloto.md#39-privacidade-lgpd) | Hub |
| D12 | Como fica a versão web no piloto? | A) Só gestor e administrador · B) Cookie `HttpOnly` para todos | **A** no piloto | Fica para a Fase 3 | [3.8](fase-3-piloto.md#38-versão-web-em-produção) | Grupo |

## O que ainda está em aberto

- **D2b:** o autor do firmware confirma que a botoeira só publica `ocioso` depois do cancelamento ou
  do "Atendido". Com a marcação da Fase 2, uma resposta errada aqui não fecha nenhum chamado: no
  pior caso, marca um chamado que ainda era acompanhado, e o reenvio seguinte desfaz a marcação.
- **D7, D8, D10, D11 e D12** são decididas no planejamento da Fase 3.
