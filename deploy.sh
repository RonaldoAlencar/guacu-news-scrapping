#!/bin/sh
set -e

HOST="${DEPLOY_HOST:-homelab}"
REMOTE="${DEPLOY_PATH:-/mnt/hd_externo/apps/guacu-news-scrapping}"

# O .env vive no servidor: cada máquina tem os seus (local usa IP do homelab,
# produção usa a rede dbnet e a Evolution Go). O deploy NUNCA envia o .env local.
if ! ssh "${HOST}" "test -f '${REMOTE}/.env'"; then
  echo "Não existe ${REMOTE}/.env no servidor ${HOST}."
  echo "Crie o .env de produção lá antes do deploy (veja o README)."
  exit 1
fi

echo "Enviando arquivos para ${HOST}:${REMOTE}"
rsync -az \
  --exclude node_modules \
  --exclude dist \
  --exclude coverage \
  --exclude .git \
  --exclude .env \
  --exclude '.env.bak-*' \
  --exclude .env.homelab \
  --exclude 'tmp-*' \
  ./ "${HOST}:${REMOTE}/"

echo "Subindo container no homelab"
ssh "${HOST}" "cd '${REMOTE}' && docker compose up -d --build"

echo "Deploy concluído. Health: http://${HOST}:3015/health"
