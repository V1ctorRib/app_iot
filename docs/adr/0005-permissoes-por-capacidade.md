# ADR-0005: Permissões por capacidade e escopo por área

- Status: aceito
- Data: 2026-12-05
- Desenho completo: [propostas/plataforma-nova-backend.md](../propostas/plataforma-nova-backend.md), seção 2

## Contexto

O código decide o acesso comparando perfis (`exigirPerfil('administrador')`, `veTodasAsAreas`)
espalhados por rotas, hub e push. A plataforma nova acrescenta o líder de área e o painel de TV, e
cada tela nova precisaria de mais uma lista de perfis. Esquecer uma lista é exatamente o tipo de
erro que quebra a regra 1 do projeto (isolamento por área).

## Decisão

1. **Perfis:** `agente`, `lider`, `gestor`, `administrador` e `painel`.
2. **Permissões** com nome de capacidade (`chamados.ver`, `avisos.resolver`, `usuarios.gerir`,
   `painel.ver` e as demais da tabela do desenho). O catálogo fica em `packages/contrato`; o mapa
   perfil → permissões fica **só no servidor**, em `modulos/permissoes/catalogo.ts`.
3. **Escopo:** `{todas: true}` ou `{todas: false, areaIds}`. Gestor e administrador veem todas as
   áreas; agente e líder veem as suas.
4. As rotas declaram a permissão no registro de endpoints, e `exigirPermissao(...)` responde 403.
   `exigirPerfil` e `veTodasAsAreas` são apagados, para o compilador apontar todos os usos.
5. **Fora do escopo responde 404** e registra em `auditoria_acessos`, em REST, WebSocket e push
   (`resolverFiltroDeAreas`, `negarAcesso`). As listas filtram em silêncio.
6. O SQL nunca escreve perfis à mão: usa `perfisCom(permissao)`.
7. Cadastro pendente = nenhuma permissão. Ainda funcionam `/auth/eu`, primeiro acesso, sessões e
   logout.
8. O JWT leva `sid`. Encerrar uma sessão derruba o token de acesso na hora.
9. O app lê as permissões em `/auth/eu` só para esconder o que não cabe; a decisão é sempre do
   servidor.

## Alternativas

- **Continuar com listas de perfis:** cada perfil novo exige revisar todas as rotas.
- **Permissões editáveis por usuário (RBAC completo):** flexível demais para um piloto e difícil de
  auditar. Pode vir depois, porque o catálogo já existe.

## Consequências

- O teste T21 percorre o registro de endpoints e prova 401 sem token e 403 sem permissão em todos.
- O T22 prova o 404 com auditoria fora da área em todas as rotas novas.
- Mudar o que um perfil faz é uma linha no catálogo, com teste.
