# Worker de publication sur VPS

Le worker (`src/worker.ts`) tourne **en continu sur le VPS** — c'est le mécanisme
principal de publication. L'app reste sur Vercel, rien ne change de ce côté.

GitHub Actions (`.github/workflows/worker.yml`) reste un filet de sécurité
*best-effort* pour quand le VPS est down : les deux peuvent tourner en même temps
sans risque, les posts dus sont réclamés en base avec `FOR UPDATE SKIP LOCKED`.

Mesuré le 2026-12-07 : le cron GitHub `*/5` n'a tiré que 2 fois en 19 h — le scheduler
droppe les créneaux sans jamais les rattraper. D'où le VPS comme voie fiable.

## 1. Commander le VPS

- **Ubuntu 24.04 LTS**, 1 vCPU / 2 Go — largement suffisant (le worker dort presque tout
  le temps : polling SQL toutes les 5 s, ffmpeg et upload seulement quand il y a du travail).
  ~4 €/mois : Hetzner CX22, OVH, Scaleway… **AWS EC2/Lightsail convient aussi**
  (t3.micro/t4g.micro, 1 Go de RAM — cf. le point swap ci-dessous). Alternative gratuite :
  Oracle Cloud Always Free (VM ARM aarch64 — `ffmpeg-static` fournit aussi le binaire
  `linux-arm64`).
- **Aucun port à ouvrir** : le worker n'écoute rien, il ne fait que des connexions
  sortantes (Postgres, S3, API TikTok). Laisser le pare-feu fermer tout l'entrant.
  Sur AWS, le security group par défaut (aucun inbound, tout l'outbound ouvert) est
  exactement la bonne configuration — ne rien changer.

## 2. Installation (en root sur le VPS)

Sur AWS, l'utilisateur SSH par défaut est `ubuntu` (pas root) : faire `sudo -i`
une fois connecté, ou préfixer chaque commande de `sudo`.

```bash
# Node 22 LTS, comme sur GitHub Actions
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs git

# Recommandé sur les instances à 1 Go de RAM (t3.micro…) : du swap pour que
# npm ci et un ffmpeg x264 sur un gros fichier ne tombent jamais en OOM.
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# Utilisateur dédié sans login
useradd -m -d /opt/publishmyvideo -s /usr/sbin/nologin pmv

# Code (repo public = HTTPS sans credential ; si le repo repasse privé : deploy key en lecture seule)
git clone https://github.com/MYolf/PublishMyVideo.git /opt/publishmyvideo
cd /opt/publishmyvideo
npm ci

# Environnement : reprendre les valeurs du .env local, SANS WORKER_MAX_RUNTIME_MS
# (non défini = le worker tourne en continu ; s'il est défini, systemd le relance
# quand même — inoffensif mais inutile).
nano .env
chown -R pmv:pmv /opt/publishmyvideo
chmod 600 .env

# Service
cp deploy/pmv-worker.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now pmv-worker
```

## 3. Vérifier

```bash
systemctl status pmv-worker
journalctl -u pmv-worker -f
# → « Publish My Vidéo worker started; polling the durable PostgreSQL schedule »
```

Puis côté base : les lignes `media_upload` en `transcoding` passent en `ready`, les
posts `scheduled` dus partent en `publishing` (suivi dans `publication_history`).
Avec un polling à 5 s, la publication démarre quelques secondes après l'heure choisie.

## 4. Mettre à jour

```bash
cd /opt/publishmyvideo && git pull && npm ci
chown -R pmv:pmv /opt/publishmyvideo
systemctl restart pmv-worker
```

## 5. Notes

- **Transcodage AV1→H.264** : repli CPU x264 (pas de GPU sur un VPS). Le fit 1080p
  (`src/lib/transcode.ts`) garde la conversion rapide même sans NVENC.
- **Audit TikTok** : quand le client est accepté, passer `TIKTOK_CLIENT_AUDITED=true`
  dans le `.env` du VPS et `systemctl restart pmv-worker` — le cap de 5 créateurs/24 h
  cesse de s'appliquer (le flag est aussi codé en dur dans le yml Actions : penser aux
  deux endroits).
- **Après le passage au VPS**, si le repo repasse privé : le filet Actions consomme
  alors le quota privé (2 000 min/mois, ~66 runs de 30 min) — soit le garder public,
  soit retirer le trigger `schedule` du yml.
