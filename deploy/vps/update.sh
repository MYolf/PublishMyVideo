#!/usr/bin/env bash
# Redéploiement d'une VM déjà provisionnée : code, dépendances, build, migration, restart.
# Usage : sudo bash deploy/vps/update.sh
set -euo pipefail

REPO_DIR=/opt/publishmyvideo
SERVICE_USER=pmv

[[ $EUID -eq 0 ]] || { echo "À lancer avec sudo : sudo bash $0"; exit 1; }

# Conseil : évitez de redémarrer le worker pendant qu'une publication est en cours
# (vérifiez d'abord la section « À venir » de l'app ou journalctl -u pmv-worker -f).
# Un restart reste sans danger pour les données : aucun doublon ne peut être publié.

cd "$REPO_DIR"
if [ -d .git ]; then
  git pull --ff-only
else
  echo "Copie sans dépôt git : mettez à jour les fichiers avant de relancer ce script."
fi

runuser -u "$SERVICE_USER" -- bash -lc "cd $REPO_DIR && npm ci && npm run build && npm run db:migrate"
systemctl restart pmv-web.service pmv-worker.service
systemctl --no-pager status pmv-worker.service pmv-web.service | head -n 30
