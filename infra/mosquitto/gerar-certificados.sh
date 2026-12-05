#!/usr/bin/env bash
# Gera uma autoridade certificadora (CA) propria e o certificado TLS do broker
# em infra/mosquitto/certs/ (NAO versionado).
#
#   ./gerar-certificados.sh NOME_OU_IP_DO_BROKER
#
# O ca.crt vai para a botoeira (mudanca F1) e para o backend (MQTT_CA_ARQUIVO).
set -euo pipefail
cd "$(dirname "$0")"
host="${1:?informe o nome ou IP pelo qual o broker sera acessado}"
mkdir -p certs && cd certs
export MSYS_NO_PATHCONV=1

openssl req -x509 -new -nodes -newkey rsa:2048 -days 1825 \
  -keyout ca.key -out ca.crt -subj "/CN=Botoeira CA"
openssl req -new -nodes -newkey rsa:2048 \
  -keyout servidor.key -out servidor.csr -subj "/CN=${host}"
if [[ "$host" =~ ^[0-9.]+$ ]]; then echo "subjectAltName=IP:${host}" > ext.cnf; else echo "subjectAltName=DNS:${host}" > ext.cnf; fi
openssl x509 -req -in servidor.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out servidor.crt -days 825 -extfile ext.cnf
rm -f servidor.csr ext.cnf ca.srl
echo "Certificados gerados em infra/mosquitto/certs/ (guarde o ca.key em local seguro)"
