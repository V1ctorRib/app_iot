#!/usr/bin/env bash
# Backup do banco (pg_dump formato custom) em infra/backups/ (NAO versionado).
#   ./infra/backup.sh
# Agende diariamente (Agendador de Tarefas do Windows ou cron) - secao 8.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
arquivo="backups/botoeira-$(date +%Y-%m-%d_%H%M%S).dump"
docker compose -f docker-compose.yml exec -T postgres pg_dump -U botoeira -Fc botoeira > "$arquivo"
echo "Backup gravado: infra/$arquivo ($(du -h "$arquivo" | cut -f1))"
# Mantem os 30 mais recentes
ls -1t backups/botoeira-*.dump | tail -n +31 | xargs -r rm -f
