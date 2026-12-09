#!/usr/bin/env bash
# Запускать в терминале на сервере от пользователя Docker Compose (не через sudo).
set +x
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -t 0 ]]; then
  printf '%s\n' 'Запустите скрипт в интерактивном терминале и вставьте токен.' >&2
  exit 1
fi
IFS= read -rs -p 'Вставьте только токен Cloudflare Tunnel и нажмите Enter: ' token
printf '\n'
if [[ ! "$token" =~ ^eyJ[A-Za-z0-9+/_-]+={0,2}$ ]]; then
  printf '%s\n' 'Ожидается токен туннеля (начинается с eyJ), не команда установки.' >&2
  exit 1
fi

umask 077
install -d -m 700 -- .secrets
file=$(mktemp .secrets/.cloudflare-tunnel.XXXXXX)
trap 'rm -f -- "$file"' EXIT
printf '%s\n' "$token" > "$file"
unset token
mv -fT -- "$file" .secrets/cloudflare-tunnel
printf '%s\n' 'Токен сохранён в .secrets/cloudflare-tunnel (права 600).'
