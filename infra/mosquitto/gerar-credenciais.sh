#!/usr/bin/env bash
# Cria/atualiza o arquivo de senhas do broker (infra/mosquitto/passwd, NAO versionado).
#
#   ./gerar-credenciais.sh backend 'SENHA_DO_BACKEND'
#   ./gerar-credenciais.sh sala-03 'SENHA_DA_BOTOEIRA'
#
# Depois: docker compose -f infra/docker-compose.yml --profile broker restart mosquitto
set -euo pipefail
cd "$(dirname "$0")"
usuario="${1:?informe o usuario (backend ou codigo da sala)}"
senha="${2:?informe a senha}"
touch passwd
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W 2>/dev/null || pwd):/m" eclipse-mosquitto:2 \
  mosquitto_passwd -b /m/passwd "$usuario" "$senha"
echo "Credencial de '$usuario' gravada em infra/mosquitto/passwd"
