#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

if [ "$(git branch --show-current)" != mobile-pwa ]; then
  echo 'Публикация разрешена только из ветки mobile-pwa.' >&2
  exit 1
fi

case "$(git remote get-url origin)" in
  git@github.com:slam3085/singing.git|https://github.com/slam3085/singing.git) ;;
  *) echo 'origin должен указывать на slam3085/singing.' >&2; exit 1 ;;
esac

if [ -n "$(git status --porcelain)" ]; then
  echo 'Сначала проверь изменения и создай коммит. Рабочее дерево должно быть чистым.' >&2
  exit 1
fi

git push origin HEAD:refs/heads/mobile-pwa
echo 'Push завершён. Статус публикации: https://github.com/slam3085/singing/actions/workflows/pages.yml'
echo 'После успешного deploy сайт: https://slam3085.github.io/singing/'
