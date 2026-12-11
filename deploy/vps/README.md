# Déployer Publish My Vidéo 24/7 sur un VPS OVH

Web (Next.js) + worker (publications TikTok planifiées) tournent sur le même VPS.
Caddy fait la terminaison HTTPS devant `next start` (port 3000, local uniquement).

## 1. Achat

- **Modèle** : VPS **KVM Starter** (1 vCPU / 2 Go / 40 Go) — suffisant pour des vidéos TikTok ;
  l'option de confort est le **Value** (2 vCPU / 4 Go / 80 Go) si le transcodage ffmpeg est trop lent.
- **Image** : **Ubuntu 24.04**.
- **Localisation** : datacenter le plus proche (Gravelines, Roubaix, Strasbourg…).
- **Engagement** : 1 mois (pas 12/24) le temps de valider ; refuser les options payantes
  (IP failover, backups, Veeam). L'IP du VPS est fixe : OAuth et DNS ne cassent pas.
- **Clé SSH** : importer la clé publique à la commande si proposé ; sinon OVH envoie le mot de
  passe root par e-mail et on installe la clé à la première connexion.

## 2. Provisionnement (une seule fois)

```bash
ssh root@IP_DU_VPS

# Envoyer le code : soit cloner (dépôt privé → token fin GitHub), soit copier depuis Windows :
#   scp -r C:\Users\zouzd\Documents\GitHub\publishmyvideo root@IP_DU_VPS:/tmp/pmv
mv /tmp/pmv /opt/publishmyvideo

# Configuration : reprendre le .env.local local en changeant APP_URL vers
# https://VOTRE-DOMAINE (les redirect URI Google/TikTok doivent pointer dessus).
scp .env.local root@IP_DU_VPS:/tmp/env.local   # depuis Windows
sudo mv /tmp/env.local /opt/publishmyvideo/.env.local

bash /opt/publishmyvideo/deploy/vps/provision.sh
```

Le script installe Node 22, caddy et ufw, le swap 4 Go (indispensable pour `next build`
avec 2 Go de RAM), l'utilisateur `pmv`, les dépendances (ffmpeg-static télécharge le
binaire linux-x64), le build Next, le pare-feu (22/80/443 uniquement), puis installe et
démarre les services. Sans `.env.local` il s'arrête proprement avec les commandes à exécuter.

Vérification :

```bash
systemctl status pmv-web pmv-worker
journalctl -u pmv-worker -f      # « worker started; polling the durable PostgreSQL schedule »
curl -I http://localhost         # caddy répond (certificat après l'étape DNS)
```

## 3. DNS et HTTPS

Faire pointer un A record (ton domaine, ou un sous-domaine gratuit type DuckDNS) vers l'IP
du VPS, puis :

```bash
nano /etc/caddy/Caddyfile        # remplacer votre-domaine.example par le vrai domaine
systemctl reload caddy
```

Caddy obtient le certificat Let's Encrypt automatiquement. Mettre `APP_URL=https://VOTRE-DOMAINE`
dans `.env.local`, enregistrer les redirect URI correspondants (`/api/auth/callback/google`,
`/api/auth/callback/tiktok`) chez Google et TikTok, puis `systemctl restart pmv-web pmv-worker`.

## Mises à jour

```bash
bash /opt/publishmyvideo/deploy/vps/update.sh
```

Éviter de redémarrer le worker pendant une publication en cours. Un restart reste sans
risque de doublon : le worker est crash-safe (`FOR UPDATE SKIP LOCKED`, `recoverStale`,
garde `INIT_OUTCOME_UNKNOWN`).

## Exploitation

- Logs : `journalctl -u pmv-worker -u pmv-web -f`
- État des unités : `systemctl status pmv-worker pmv-web caddy`
- Le port 3000 n'est pas ouvert (ufw) ; les services tournent sous `pmv`, pas en root.
- Sauvegardes : côté Neon (points de restauration) ; le stockage R2 garde les vidéos.
