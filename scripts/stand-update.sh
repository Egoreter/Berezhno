#!/usr/bin/env bash
# Обновление уже работающего стенда. При первом запуске передайте https://ваш-домен.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
fail() { printf 'Ошибка: %s\n' "$*" >&2; exit 1; }
dc() { docker compose "$@"; }
start_app() { dc up -d --no-deps --no-build --pull never --wait --wait-timeout 90 app; }

[[ $# -le 1 ]] || fail 'Использование: bash scripts/stand-update.sh [https://домен]'
[[ -f .env ]] || fail 'Нет .env. Запускайте в исходной папке действующего стенда.'
[[ $(git branch --show-current) == main ]] || fail 'Нужна ветка main.'
command -v curl >/dev/null || fail 'Установите curl.'
lock=$(git rev-parse --git-path stand-update.lock)
mkdir "$lock" || fail "Уже идёт обновление. Проверьте $lock."
created_origin=0
restore_image=0
switched=0
cleanup() {
  local status=$?
  trap - EXIT
  set +e
  if (( status != 0 )); then
    if (( created_origin )); then rm -f .env.origin; fi
    if (( restore_image )); then
      if ! docker tag "$rollback" "$image"; then
        printf 'Не удалось вернуть тег %s. Предыдущий образ: %s\n' "$image" "$rollback" >&2
      elif (( switched )); then
        printf 'Возвращаю предыдущий образ. Базу не заменяю.\n' >&2
        start_app || printf 'Откат не прошёл. Проверьте docker compose logs app.\n' >&2
      fi
    fi
  fi
  rmdir "$lock"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

git diff --quiet HEAD -- || fail 'Есть изменения отслеживаемых файлов. Сначала сохраните их.'
git fetch --quiet origin main
next=$(git rev-parse FETCH_HEAD)
git merge-base --is-ancestor HEAD "$next" || fail 'Локальная main разошлась с origin/main.'
if [[ $(git rev-parse HEAD) != "$next" ]]; then
  git merge --ff-only --no-overwrite-ignore "$next"
  # Запустить именно тот сценарий, который приехал с новой версией.
  rmdir "$lock"
  trap - EXIT
  exec bash scripts/stand-update.sh "$@"
fi

old=$(dc ps -q app)
[[ -n $old && $old != *$'\n'* ]] || fail 'Нужен один работающий app. Проверьте каталог и COMPOSE_PROJECT_NAME.'
image=$(dc config --images app)
[[ -n $image && $image != *$'\n'* ]] || fail 'Не удалось определить образ app.'
previous=$(docker inspect -f '{{.Image}}' "$old")
rollback="berezhno-rollback:${old:0:12}"
docker tag "$previous" "$rollback"
printf 'Предыдущий образ: %s\n' "$rollback"

# Не править .env с секретами. Дополнительный файл содержит только проверенный ASCII Origin.
if (( $# )); then
  origin=$(docker exec "$old" node -e '
    const u = new URL(process.argv[1])
    if (u.protocol !== "https:" || u.href !== u.origin + "/") process.exit(1)
    console.log(u.origin)
  ' -- "$1") || fail 'Нужен https://домен[:порт] без пути и параметров.'
  if [[ -e .env.origin || -L .env.origin ]]; then
    printf 'PUBLIC_ORIGIN=%s\n' "$origin" | cmp -s - .env.origin || fail '.env.origin уже существует с другими настройками.'
  else
    (set -C; printf 'PUBLIC_ORIGIN=%s\n' "$origin" > .env.origin)
    created_origin=1
  fi
fi

# Сборка и пробный запуск без веб-сервера: прежний контейнер ещё обслуживает пользователей.
restore_image=1
dc build app
db_id='const s = require("node:fs").statSync(process.env.DATA_DIR + "/stand.db", {bigint:true}); console.log(`${s.dev}:${s.ino}`)'
current_db=$(docker exec "$old" node -e "$db_id")
public=$(dc run --rm -T --no-deps --pull never app node --input-type=module -e '
  import { loadConfig } from "./server/config.ts"
  import { statSync } from "node:fs"
  const cfg = loadConfig()
  const s = statSync(cfg.dataDir + "/stand.db", { bigint: true })
  if (`${s.dev}:${s.ino}` !== process.argv[1]) throw Error("Другой файл SQLite. Проверьте том и DATA_DIR.")
  if (!cfg.cookieSecure) throw Error("Передайте https://домен при первом обновлении.")
  console.log(cfg.publicOrigin)
' "$current_db")
[[ $public == https://* && $public == "${origin:-$public}" ]] || fail 'Проверьте PUBLIC_ORIGIN и переопределения Compose.'

mkdir -p backups
backup=$(mktemp -d "backups/$(date -u +%Y%m%d-%H%M%S)-XXXXXX")
docker exec -i "$old" node --disable-warning=ExperimentalWarning --input-type=module < scripts/stand-backup.mjs > "$backup/stand.db.part"
[[ -s $backup/stand.db.part ]] || fail 'Пустая резервная копия.'
mv "$backup/stand.db.part" "$backup/stand.db"
printf 'Копия SQLite: %s/stand.db\n' "$backup"
[[ $(dc ps -q app) == "$old" ]] || fail 'За время сборки изменился работающий контейнер.'
switched=1
start_app
[[ $(dc exec -T app node -e "$db_id") == "$current_db" ]] || fail 'После запуска изменился файл SQLite.'

# Реальный маршрут через TLS и прокси. GET health не проверяет Origin и X-Requested-With.
for attempt in 1 2 3; do
  if code=$(curl -q -sS --max-time 10 -o /dev/null -w '%{http_code}' -X POST -H "Origin: $public" \
      -H 'X-Requested-With: berezhno' -H 'Content-Type: application/json' --data '{}' "$public/api/health") && [[ $code == 204 ]]; then
    printf 'Обновлено: %s · %s · POST /api/health: 204\n' "$(git rev-parse --short HEAD)" "$public"
    exit 0
  fi
  if (( attempt < 3 )); then sleep 2; fi
done
fail "Внешняя проверка не пройдена (HTTP $code). Проверьте DNS, TLS, прокси и PUBLIC_ORIGIN."
