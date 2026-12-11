#!/usr/bin/env bash
# Provisionnement d'un VPS OVH Ubuntu 24.04 (x86_64) pour Publish My Vidéo :
# Node 22, code, dépendances, build, deux services systemd (web + worker),
# pare-feu ufw, caddy installé (le domaine se règle ensuite).
#
# Usage : sudo bash deploy/oracle/provision.sh [URL_DU_DEPOT_GIT]
#   - Si le dépôt est déjà présent dans /opt/publishmyvideo (copie scp), l'argument est inutile.
#   - Le fichier /opt/publishmyvideo/.env.local doit exister pour démarrer les services ;
#     sinon le script installe tout et explique quoi faire ensuite.
set -euo pipefail

REPO_DIR=/opt/publishmyvideo
SERVICE_USER=pmv
NODE_MAJOR=22

[[ $EUID -eq 0 ]] || { echo "À lancer avec sudo : sudo bash $0"; exit 1; }

echo "==> 1/8 Paquets système"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl ca-certificates caddy ufw

echo "==> 2/8 Node.js ${NODE_MAJOR} LTS"
if ! command -v node >/dev/null || [[ "$(node -p 'process.arch + " " + process.version')" != *"v${NODE_MAJOR}."* ]]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -y -qq nodejs
fi
node -p '"arch=" + process.arch + " node=" + process.version'

echo "==> 3/8 Swap de secours (les builds npm aiment avoir de la marge)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> 4/8 Utilisateur de service ${SERVICE_USER}"
id -u "$SERVICE_USER" >/dev/null 2>&1 || useradd --system --home-dir "$REPO_DIR" --shell /usr/sbin/nologin "$SERVICE_USER"

echo "==> 5/8 Code de l'application"
if [ ! -d "$REPO_DIR/.git" ]; then
  if [ $# -ge 1 ]; then
    git clone --depth 1 "$1" "$REPO_DIR"
  elif [ ! -f "$REPO_DIR/package.json" ]; then
    echo "ERREUR : ni dépôt git ni copie dans $REPO_DIR." >&2
    echo "Fournissez l'URL du dépôt : sudo bash $0 https://github.com/votre-compte/publishmyvideo" >&2
    exit 1
  fi
fi
mkdir -p "$REPO_DIR"
chown -R "$SERVICE_USER:$SERVICE_USER" "$REPO_DIR"
# Le fichier de secrets n'est lisible que par l'utilisateur de service.
chmod 600 "$REPO_DIR/.env.local" 2>/dev/null || true

echo "==> 6/8 Dépendances et build (le binaire ffmpeg linux-x64 est téléchargé par ffmpeg-static)"
runuser -u "$SERVICE_USER" -- bash -lc "cd $REPO_DIR && npm ci && npm run build"

echo "==> 7/8 Pare-feu ufw : SSH + HTTP/HTTPS uniquement (l'app sur 3000 reste locale)"
ufw allow OpenSSH
ufw allow 80,443/tcp
ufw --force enable

echo "==> 8/8 Services systemd"
install -m 644 "$REPO_DIR/deploy/vps/pmv-worker.service" /etc/systemd/system/pmv-worker.service
install -m 644 "$REPO_DIR/deploy/vps/pmv-web.service" /etc/systemd/system/pmv-web.service
systemctl daemon-reload
systemctl enable pmv-worker.service pmv-web.service caddy.service

# Caddy en attente d'un vrai domaine ; le Caddyfile par défaut est remplacé à l'étape DNS.
# cp -n ne suffirait pas : le paquet caddy d'Ubuntu crée déjà /etc/caddy/Caddyfile.
# Le Caddyfile du kit n'est installé que s'il manque ou contient encore le domaine
# placeholder : un domaine réel déjà configuré n'est jamais écrasé par une relance.
if [ ! -f /etc/caddy/Caddyfile ] || grep -q "votre-domaine.example" /etc/caddy/Caddyfile; then
  cp "$REPO_DIR/deploy/vps/Caddyfile" /etc/caddy/Caddyfile
else
  echo "Caddyfile existant conservé (domaine déjà configuré)."
fi

if [ ! -f "$REPO_DIR/.env.local" ]; then
  cat <<'FIN'
=====================================================================
Il manque /opt/publishmyvideo/.env.local (APP_URL, DATABASE_URL,
SESSION_SECRET, TOKEN_ENCRYPTION_KEY, clés Google/TikTok/S3...).
Copiez votre fichier local puis sécurisez-le :

    scp .env.local root@IP_DU_VPS:/tmp/env.local
    sudo mv /tmp/env.local /opt/publishmyvideo/.env.local
    sudo chown pmv:pmv /opt/publishmyvideo/.env.local
    sudo chmod 600 /opt/publishmyvideo/.env.local

Puis terminez l'installation :

    sudo runuser -u pmv -- bash -lc "cd /opt/publishmyvideo && npm run db:migrate"
    sudo systemctl start pmv-web pmv-worker caddy

En attendant, les services restent installés mais arrêtés.
=====================================================================
FIN
  exit 0
fi

runuser -u "$SERVICE_USER" -- bash -lc "cd $REPO_DIR && npm run db:migrate"
systemctl restart caddy.service
systemctl start pmv-web.service pmv-worker.service
systemctl --no-pager --full status pmv-worker.service | head -n 15
echo "Terminé. Vérifiez ensuite : journalctl -u pmv-worker -f"
