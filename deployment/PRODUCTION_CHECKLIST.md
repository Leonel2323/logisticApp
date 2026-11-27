# Liste de contrôle de production — FORTRANS

Cocher chaque ligne. Aucune vérification ne doit écrire en base : seules les adresses de santé et la première
vraie connexion de l'administrateur sont utilisées en ligne.

## Avant la mise en ligne

- [ ] `main` à jour sur GitHub, CI verte (Jest, ESLint + Vitest + build, pytest).
- [ ] Aucun secret dans git : `backend/.env.example` local jamais commité ; `git status` propre hors fichiers locaux.
- [ ] Sauvegarde de la base faite (`npm run backup:db -- avant-mise-en-ligne`), fichier présent dans `../logisticApp-backups`.
- [ ] `npx knex migrate:status` : aucune migration en attente.
- [ ] Adresse du pooler Supabase en **mode session**, port **5432**, **sans** `sslmode`.
- [ ] Mot de passe de la base changé (prévu) ou date du changement fixée.
- [ ] Identité légale de FORTRANS SARL complétée dans Paramètres (sinon avertissement « identité d'exemple » sur les factures).

## Render (API)

- [ ] Service `fortrans-api` créé depuis `render.yaml` : région Frankfurt, offre Free, branche `main`.
- [ ] Variables : `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (généré), `APP_PUBLIC_URL`, `CORS_ORIGINS`,
      `TRUST_PROXY=1`, `DB_POOL_MAX=5`.
- [ ] Logs : « FORTRANS backend listening on port … [production] », aucun « Démarrage refusé ».
- [ ] `GET /api/health` → 200.
- [ ] `GET /api/health/ready` → 200 et `"database":"ok"`.

## Netlify (frontend)

- [ ] Projet relié au dépôt, branche `main`, réglages lus dans `netlify.toml`.
- [ ] `VITE_API_URL` = `https://<service>.onrender.com/api`, puis nouveau build.
- [ ] Adresse : `https://fortrans-sa.netlify.app` (identique à `APP_PUBLIC_URL`).
- [ ] Recharger `https://fortrans-sa.netlify.app/bookings` → page de connexion, pas de 404.
- [ ] En-têtes présents (outils du navigateur → Réseau → document) : `Content-Security-Policy`, `X-Frame-Options: DENY`.
- [ ] Console du navigateur sans erreur ni violation CSP sur la page de connexion.

## Après la mise en ligne

- [ ] Contrôle CORS (`curl -X OPTIONS …`, voir le guide) → `Access-Control-Allow-Origin` correct.
- [ ] Première connexion de l'administrateur réussie ; tableau de bord chargé.
- [ ] Un PDF existant ouvert et imprimé (aucune émission de document d'essai).
- [ ] QR d'un document existant scanné → page `fortrans-sa.netlify.app/verification/…` (jamais localhost).
- [ ] Après 15 min d'inactivité : « Le serveur démarre… » puis chargement normal (~1 min).
- [ ] Assistant : « Non configuré » tant que le service IA n'est pas en ligne (attendu).
- [ ] Le poste local fonctionne toujours (`npm run dev` backend et frontend).

## Avertissements acceptés (offres gratuites)

- Réveil de l'API ~1 min après 15 min sans trafic.
- Une seule instance : limites de connexion en mémoire, remises à zéro à chaque redémarrage.
- Base unique pour le développement et la production.
