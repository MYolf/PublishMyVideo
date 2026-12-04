# Publish My Vidéo

Application SaaS de préparation et de programmation de vidéos TikTok. Frontend Next.js 16 / React 19, API serveur Node, PostgreSQL, stockage privé compatible S3 et worker autonome.

## Fonctionnalités présentes

- Connexion Google ou TikTok via OAuth avec état signé et sessions opaques stockées en base.
- Connexion TikTok de publication distincte de la connexion à l’application. Access/refresh tokens chiffrés en AES-256-GCM et renouvelés côté serveur.
- Téléversement navigateur vers stockage privé par URL PUT présignée ; contrôle serveur de la taille et du type déclaré du fichier.
- Creator Info appelé côté serveur pour obtenir les options de confidentialité, réglages d’interaction, pseudo et durée maximum.
- Consentement explicite au moment de programmer et de modifier. Les déclarations TikTok de musique et de contenu de marque sont présentées.
- Limite de six publications actives, vérifiée côté serveur sous verrou PostgreSQL.
- Annulation, modification, historique, tentatives de reprise possibles, fuseau IANA et statut TikTok confirmé par polling.
- Worker persistant indépendant du navigateur. Les tâches sont les lignes PostgreSQL `scheduled_post`; plusieurs workers se partagent les tâches avec `FOR UPDATE SKIP LOCKED`.
- Direct Post avec `PULL_FROM_URL` via une route temporaire signée sur le domaine HTTPS de l’application. Le bucket de stockage reste privé. Les fichiers ne sont supprimés qu’après `PUBLISH_COMPLETE`; les échecs sont conservés jusqu’à 30 jours.
- Suppression de compte et nettoyage différé des vidéos si le stockage est temporairement indisponible.

Les intégrations réelles restent inactives tant que les comptes et secrets requis ne sont pas fournis. Le produit affiche des états de configuration au lieu de simuler une connexion ou une publication.

## Services à préparer

1. Une base PostgreSQL, par exemple Neon. Utiliser un endpoint accessible au runtime Node du site et du worker.
2. Un bucket privé Cloudflare R2 ou S3, avec endpoint S3, bucket, clé et secret. Ne pas rendre le bucket public.
3. Un nom de domaine HTTPS pour `APP_URL` (requis par l’OAuth TikTok pour les callbacks). La publication envoie la vidéo à TikTok en `FILE_UPLOAD` depuis le worker ; la vérification d’un préfixe d’URL n’est nécessaire que si tu repasses en `PULL_FROM_URL`.
4. Une application Google OAuth Web et une application TikTok Developer. Ajouter les produits Login Kit et Content Posting API, les redirect URI et scopes demandés.
5. Pour publier publiquement, l’application TikTok doit être approuvée puis auditée par TikTok. Jusqu’à l’audit, ce code limite les envois à `SELF_ONLY` et applique le plafond officiel de cinq créateurs distincts par fenêtre de 24 h.

TikTok Login Kit Web demande HTTPS. Pour le développement local, il faut un tunnel HTTPS stable configuré comme `APP_URL` et enregistré comme URI de callback ; `localhost` seul ne suffit pas pour TikTok.

## Configuration locale

Copier `.env.example` vers `.env.local` puis renseigner les valeurs réelles. Le fichier `.env.local` est ignoré par Git.

Générer deux secrets différents de 32 octets encodés en base64, par exemple avec `openssl rand -base64 32` : `SESSION_SECRET` et `TOKEN_ENCRYPTION_KEY`. Ne jamais les placer dans le navigateur, le dépôt ou une conversation.

Enregistrer ces redirect URI exactes auprès des fournisseurs :

- Google : `{APP_URL}/api/auth/callback/google`
- TikTok Login Kit : `{APP_URL}/api/auth/callback/tiktok`

La configuration CORS du bucket doit autoriser l’origine `APP_URL`, la méthode `PUT` et l’en-tête `Content-Type`. Garder le bucket privé ; le worker télécharge le fichier depuis le stockage et le transmet directement à TikTok en `FILE_UPLOAD` (morçaux séquentiels de 64 Mo maximum).

Appliquer le schéma et lancer l’application :

```bash
npm install
npm run db:migrate
npm run dev
```

Dans un second terminal, lancer le worker persistant :

```bash
npm run worker
```

En production, déployer `npm run start` et `npm run worker` comme deux processus Node séparés, tous deux avec les mêmes variables d’environnement et l’accès à PostgreSQL. Le worker doit rester actif ; il vérifie les tâches toutes les cinq secondes. Ne pas utiliser uniquement un hébergement de fonctions à durée courte pour le worker.

## Variables d’environnement TikTok

- `TIKTOK_CLIENT_KEY` / `TIKTOK_CLIENT_SECRET` : identifiants de l’application serveur.
- `TIKTOK_LOGIN_SCOPES` : scope de base pour s’identifier.
- `TIKTOK_PUBLISH_SCOPES` : ajouter `video.publish` après son approbation par TikTok.
- `TIKTOK_CLIENT_DOMAIN_VERIFIED=true` uniquement après vérification du préfixe HTTPS de diffusion des vidéos dans TikTok Developer.
- `TIKTOK_CLIENT_AUDITED=true` uniquement après réussite de l’audit TikTok. Avant cela, le code force `SELF_ONLY` et le plafond cinq créateurs/24 h.

Ne pas activer les deux derniers réglages pour contourner l’audit. TikTok peut refuser le scope ou l’audit ; sans cette autorisation, la publication Direct Post n’est pas disponible. L’API Upload vers brouillon avec notification TikTok est l’alternative officielle qui demande au créateur de terminer la publication dans l’application TikTok, mais elle n’est pas intégrée dans cette première version.

## Structure de données

Le schéma SQL versionné est dans `database/migrations/`. Il sépare `app_user`, `auth_identity`, `tiktok_account`, `app_session`, `media_upload`, `scheduled_post` et `publication_history`. Les routes limitent chaque requête à l’utilisateur de la session.

La première migration s’applique une fois avec :

```bash
npm run db:migrate
```

## Documentation officielle utilisée

- [Login Kit Web](https://developers.tiktok.com/docs/en/login-kit-web)
- [Gestion des tokens utilisateur](https://developers.tiktok.com/docs/en/login-kit-manage-user-access-tokens)
- [Direct Post](https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post)
- [Creator Info](https://developers.tiktok.com/docs/en/content-posting-api-reference-query-creator-info)
- [Content Sharing Guidelines](https://developers.tiktok.com/docs/en/content-sharing-guidelines)
- [Statut de publication](https://developers.tiktok.com/docs/en/content-posting-api-reference-get-video-status)

Les guides TikTok actuels indiquent notamment : consentement explicite avant l’envoi, Creator Info au moment d’afficher l’export, choix manuel de confidentialité sans valeur présélectionnée, contrôles d’interactions désactivés selon le compte, déclaration de contenu commercial, durée fondée sur Creator Info, polling de statut et audit requis pour les publications non privées. Ils demandent aussi l’usage de `PULL_FROM_URL` lorsque la vidéo est déjà sur le stockage serveur et la vérification du domaine de l’URL source.

## Avant ouverture au public

- Ajouter une politique de confidentialité et des conditions d’utilisation qui décrivent précisément les fournisseurs, lieux d’hébergement, durées et contacts RGPD définitifs.
- Obtenir et conserver les approbations Google/TikTok, compléter les écrans de consentement et réaliser l’audit TikTok.
- Configurer alertes du worker, sauvegardes PostgreSQL, rétention, rotation de secrets et règles de disponibilité du stockage.
- Vérifier le formulaire de suppression de compte, les tâches en échec et les procédures de restauration sur l’environnement déployé.

La publication automatique doit être activée uniquement après avoir terminé ces actions et vérifié la configuration HTTPS réelle.
