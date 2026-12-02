# Plan de finalisation de Publish My Vidéo

## Objectif

Faire évoluer la maquette actuelle vers une application multi-utilisateur sécurisée qui prépare et programme des publications TikTok, respecte les validations de TikTok et reste utilisable quand le navigateur de l'utilisateur est fermé.

## État de départ

- Application Next.js 16 / React 19, interface principale existante.
- La file de programmation actuelle est stockée dans `localStorage` : elle n'est ni partagée entre appareils ni exécutée côté serveur.
- Aucun fournisseur d'identité, base de données, stockage vidéo, worker ou compte développeur TikTok n'est configuré.
- Le typage et le lint passent. Le build de production n'aboutit pas sur ce poste : Next reçoit `EPERM` en créant des sous-dossiers de sortie dans `.next`, y compris avec un dossier de sortie neuf. Le résultat de compilation production reste donc à confirmer sur une machine ou un environnement de déploiement où Next peut écrire dans ses dossiers générés.

## Contraintes TikTok vérifiées

- Login Kit Web demande une URI HTTPS statique enregistrée et un échange de code côté serveur. Les scopes et l'usage des données dépendent de l'approbation de l'application.
- Les tokens doivent rester côté serveur et être renouvelés avec les endpoints OAuth actuels.
- Direct Post demande `video.publish`, une lecture récente de Creator Info, des réglages conformes aux options retournées et le consentement explicite de l'utilisateur avant l'envoi.
- TikTok confirme le résultat via l'API de statut ou les webhooks ; un succès d'initialisation n'est pas une publication confirmée.
- Un client non audité ne peut publier qu'en visibilité privée. Il faut passer l'audit TikTok pour ouvrir la visibilité publique.
- Les guides actuels limitent aussi un client non audité à cinq créateurs distincts par fenêtre de 24 h. Le worker applique cette limite et reporte la sixième personne au prochain créneau disponible.
- Direct Post UX exige un choix manuel de confidentialité sans valeur présélectionnée, les cases « Autoriser » décochées par défaut, le nom du créateur, la déclaration de contenu commercial, et le texte de consentement TikTok concernant la musique.
- L'API peut aussi envoyer un brouillon au flux TikTok afin que le créateur finisse la publication dans l'application. Cette voie est l'alternative de repli conforme.
- La durée maximale doit suivre `max_video_post_duration_sec` retourné par Creator Info, et les options de confidentialité, commentaires, Duet et Stitch doivent reprendre les choix effectivement autorisés.
- Quand la vidéo est déjà sur le stockage serveur, TikTok demande `PULL_FROM_URL` depuis un domaine ou préfixe vérifié. Le worker diffuse donc le fichier privé par une URL signée HTTPS temporaire sous le domaine de l'application.

## Plan de réalisation

### 1. Produit utilisable sans services externes

- Préserver le style actuel et transformer le stockage navigateur en appels serveur authentifiés.
- Ajouter les états vides, chargement, erreur, limites et parcours mobile.
- Garder un mode configuration explicite : aucune connexion ou publication simulée.

### 2. Identité, données et isolation

- Authentification Google et TikTok, comptes d'identité distincts des comptes destinés à publier.
- Sessions sécurisées, protection CSRF/OAuth state, suppression de compte et séparation stricte des données par utilisateur.
- PostgreSQL/Neon et modèle évolutif : User, AuthIdentity, TikTokAccount, ScheduledPost, PublicationAttempt/History.
- Chiffrement applicatif des access/refresh tokens au repos.

### 3. Fichiers et programmation durable

- Téléversement direct vers stockage privé compatible S3 avec URL présignée, validation côté serveur et suppression selon la rétention.
- File persistante, worker indépendant, fuseau IANA, idempotence, reprises et surveillance du statut TikTok.
- Limite de six éléments actifs appliquée atomiquement côté serveur.
- Ne supprimer le média qu'après confirmation de publication réussie ; conserver temporairement les échecs.

### 4. TikTok Content Posting

- Connexion du compte de publication, Creator Info au moment du consentement/export, choix des paramètres TikTok réellement retournés.
- Flux d'export Direct Post uniquement après confirmation explicite ; brouillon TikTok si le parcours planifié ne peut pas respecter l'audit ou le consentement requis.
- Confirmation par statut/webhook et gestion des tokens expirés/révoqués.

### 5. Sécurité, conformité et exploitation

- Rate limiting, validation de fichiers, journalisation sans secrets, contrôles d'accès, CSRF, politiques de conservation, suppression RGPD.
- Guide de déploiement, variables d'environnement, migrations et procédures de sauvegarde/suppression.
- Vérification lint/typecheck réussie ; vérification build production et parcours manuel restent à faire dans un runtime où Next peut écrire ses dossiers générés.

## Ce que je fais dans cette session

Je vais préparer les fondations de code, schéma, routes et documentation jusqu'à ce qu'une étape dépende réellement de secrets, services ou décisions qui doivent venir de toi. Les vrais essais OAuth, les uploads cloud et la publication TikTok ne peuvent pas être exercés sans les comptes, identifiants, domaines HTTPS et autorisations développeur correspondants.

## Actions qui resteront à ta charge

Le moment venu, je te fournirai une liste courte et précise : créer/configurer les comptes fournisseur et développeur, fournir les identifiants via `.env.local` (jamais dans le dépôt), renseigner les URI de callback et effectuer les consentements ou soumissions d'audit demandés par Google/TikTok. Je ne demanderai aucun secret directement dans le chat.

## Progression — 1 décembre 2026

Fondations de code réalisées dans ce passage :

- Schéma PostgreSQL, migration SQL et script d'application.
- OAuth Google/TikTok, sessions serveur, protection `state`, chiffrement des tokens, rafraîchissement TikTok et déconnexion.
- Routes privées pour upload présigné, validation d'upload, programmation, modification, annulation et reprise manuelle des échecs récupérables.
- Limite de six posts atomique côté serveur ; limitation de requêtes PostgreSQL.
- Worker durable PostgreSQL avec Creator Info au départ, Direct Post, URL source signée au domaine du produit, idempotence conservatrice, statut TikTok, nettoyage différé après réussite et rétention des échecs.
- Suppression du compte, consentements TikTok affichés, règles non-auditées et expérience connectée à l'API.
- `.env.example`, instructions d'exploitation et liste de configuration dans le README.

### Ce qu'il reste avant un vrai essai de bout en bout

1. Ajouter les clés PostgreSQL, R2, Google et TikTok dans `.env.local` après avoir créé ces comptes.
2. Déployer ou exposer l'application sous le domaine HTTPS que tu contrôles, puis enregistrer les deux callbacks OAuth et le préfixe `/api/tiktok/media` dans les portails fournisseurs.
3. Configurer CORS PUT sur le bucket R2 et vérifier le domaine source auprès de TikTok Developer.
4. Appliquer la migration et lancer le site et le worker. Effectuer un premier essai TikTok : un client non audité ne publiera qu'en `SELF_ONLY`, avec un maximum de cinq créateurs par 24 h.
5. Soumettre l'application à TikTok et attendre l'approbation de `video.publish`/l'audit avant d'activer `TIKTOK_CLIENT_AUDITED=true`.
6. Faire valider la politique de confidentialité, les conditions, la rétention et l'information RGPD après le choix définitif des régions et fournisseurs d'hébergement.

Les API externes et la file réelle ne peuvent pas être exercées depuis ce dépôt tant que ces identifiants, domaine et approbations n'existent pas. Le code refuse les actions qui en dépendent au lieu d'afficher une réussite simulée.

## Sources TikTok officielles

- [Login Kit Web](https://developers.tiktok.com/docs/en/login-kit-web)
- [Gestion des tokens utilisateur](https://developers.tiktok.com/docs/en/login-kit-manage-user-access-tokens)
- [Démarrer Direct Post](https://developers.tiktok.com/docs/en/content-posting-api-get-started)
- [Règles de partage](https://developers.tiktok.com/docs/en/content-sharing-guidelines)
- [Statut de publication](https://developers.tiktok.com/docs/en/content-posting-api-reference-get-video-status)
