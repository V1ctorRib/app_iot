#!/usr/bin/env bash
# Restaura um backup.
#   ./infra/restaurar.sh infra/backups/ARQUIVO.dump                -> testa num banco separado (seguro)
#   ./infra/restaurar.sh infra/backups/ARQUIVO.dump --producao     -> SOBRESCREVE o banco principal
# Pare o backend antes de restaurar com --producao.
set -euo pipefail
arquivo="${1:?informe o arquivo .dump}"
destino="botoeira_restauracao_teste"
[[ "${2:-}" == "--producao" ]] && destino="botoeira"
compose="$(dirname "$0")/docker-compose.yml"

if [[ "$destino" != "botoeira" ]]; then
  docker compose -f "$compose" exec -T postgres psql -U botoeira -d postgres -q \
    -c "DROP DATABASE IF EXISTS $destino" -c "CREATE DATABASE $destino OWNER botoeira"
fi
docker compose -f "$compose" exec -T postgres pg_restore -U botoeira -d "$destino" --clean --if-exists --no-owner < "$arquivo"
echo "Restaurado em '$destino'. Conferencia:"
docker compose -f "$compose" exec -T postgres psql -U botoeira -d "$destino" -c \
  "SELECT (SELECT count(*) FROM chamados) AS chamados, (SELECT count(*) FROM usuarios) AS usuarios, (SELECT count(*) FROM rotas) AS rotas"
