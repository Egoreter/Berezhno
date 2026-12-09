#!/usr/bin/env bash
# Первичная настройка стенда: создаёт .env со случайными секретами, если его ещё нет.
# Существующий .env не трогает — секреты не меняются при повторном запуске.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -f .env ]]; then
  echo ".env уже есть — оставляю как есть."
  exit 0
fi

rand() { head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c "$1"; }

umask 077
cat > .env <<EOF
# Стенд «Бережливого кабинета». Файл с секретами — не коммитить.
REGISTRATION=invite
INVITE_CODE=$(rand 12)
ADMIN_LOGIN=mentor
ADMIN_PASSWORD=$(rand 20)
TRUST_PROXY=0
# Когда подключите туннель — укажите публичный адрес (https включит Secure-куки) и TRUST_PROXY=1:
# PUBLIC_ORIGIN=https://kabinet.example.org
# Токен Cloudflare хранится отдельно: bash scripts/stand-tunnel-token.sh
EOF

echo "Создан .env (права 600). Код приглашения и пароль наставника — в нём."
