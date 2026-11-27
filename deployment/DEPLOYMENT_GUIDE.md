# Guide de déploiement — FORTRANS (Render + Netlify, offres gratuites)

Ordre : **base → API (Render) → frontend (Netlify) → vérifications → assistant (plus tard)**.
Rien n'est déployé automatiquement depuis une branche de développement : Render et Netlify suivent `main`,
et Render attend que la CI GitHub soit verte (`autoDeployTrigger: checksPass`).

Variables détaillées : [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md). En cas de problème :
[TROUBLESHOOTING.md](TROUBLESHOOTING.md). Retour arrière : [ROLLBACK_GUIDE.md](ROLLBACK_GUIDE.md).

## 0. Prérequis

- `main` à jour sur GitHub et CI verte (onglet **Actions** du dépôt).
- Comptes Render et Netlify reliés au compte GitHub qui possède le dépôt.
- Poste local : `backend/.env` fonctionnel (même base que la production).

## 1. Base de données (Supabase)

La base existe déjà : **ne pas en créer une autre, ne jamais lancer de seed ni de réinitialisation.**

1. Sauvegarde : `cd backend && npm run backup:db -- avant-mise-en-ligne`.
2. Vérifier que toutes les migrations sont appliquées : `npx knex migrate:status` (aucune « pending »).
   S'il en reste : sauvegarde faite, puis `npm run migrate` **depuis le poste**. Render ne lance jamais de migration.
3. Récupérer l'adresse de connexion : Supabase → projet → bouton **Connect** → onglet **Session pooler**
   (port **5432** ; le mode « Direct » est en IPv6, inaccessible depuis Render). Remplacer `[YOUR-PASSWORD]`
   par le mot de passe de la base. **Retirer tout `?sslmode=…`** : l'API refuserait de démarrer.
   Précaution : ne coller cette adresse que dans Render ; ne l'envoyer ni par e-mail ni dans un ticket.

## 2. API sur Render

1. Render → **New** → **Blueprint** → choisir le dépôt `logisticApp`, branche `main`.
2. Render lit `render.yaml` et propose le service **fortrans-api** (Frankfurt, Free). Il demande la valeur de
   **DATABASE_URL** (étape 1.3). `JWT_SECRET` et `ASSISTANT_SHARED_SECRET` sont générés par Render.
3. **Apply**. Le premier build (`npm ci --omit=dev`) prend quelques minutes.
4. Noter l'adresse du service, en haut de sa page : `https://<service>.onrender.com`.
5. Vérifier (seulement ces deux adresses — jamais d'essai de connexion avec un vrai compte pour « tester ») :
   - `https://<service>.onrender.com/api/health` → `{"success":true,"data":{"status":"ok"}…}`
   - `https://<service>.onrender.com/api/health/ready` → `"database":"ok"` (statut 200)
6. Si le service ne démarre pas, l'onglet **Logs** affiche « Démarrage refusé » et la liste des variables à corriger.

## 3. Frontend sur Netlify

1. Netlify → **Add new project** → **Import an existing project** → GitHub → dépôt `logisticApp`.
2. Branche à déployer : `main`. Les réglages de build sont lus dans `netlify.toml` (dossier `frontend`,
   commande `npm run build`, publication `dist`, Node 24) : ne rien changer dans l'écran.
3. Avant le premier déploiement, ajouter la variable : **Project configuration → Environment variables →
   Add a variable** : `VITE_API_URL` = `https://<service>.onrender.com/api` (avec `/api`).
4. Nom du site : **Project configuration → General → Project details → Change project name** → `fortrans-sa`
   (adresse `https://fortrans-sa.netlify.app`, déjà déclarée dans `APP_PUBLIC_URL` et `CORS_ORIGINS`).
5. **Deploys → Trigger deploy → Deploy project** (nouveau build avec `VITE_API_URL`).

## 4. Vérifications après déploiement

Suivre [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md), notamment :
- `https://fortrans-sa.netlify.app/bookings` rechargé → page de connexion (pas de 404 Netlify).
- Contrôle CORS sans compte :
  `curl -i -X OPTIONS https://<service>.onrender.com/api/health -H "Origin: https://fortrans-sa.netlify.app" -H "Access-Control-Request-Method: GET"`
  → en-tête `Access-Control-Allow-Origin: https://fortrans-sa.netlify.app`.
- Première vraie connexion par l'administrateur (action réelle, enregistrée dans le journal d'audit).
- Après 15 min sans activité, le premier écran affiche « Le serveur démarre… » puis se charge.

## 5. Assistant (après vérification de l'API)

1. Dans `render.yaml`, décommenter le bloc **fortrans-ai** ; commit sur `main` (CI verte).
2. Render → Blueprint → **Sync** : le service est créé ; saisir `GEMINI_API_KEY` (Google AI Studio).
3. Vérifier `https://<service-ia>.onrender.com/health`.
4. Service **fortrans-api** → **Environment** → ajouter `ASSISTANT_BRAIN_URL` = `https://<service-ia>.onrender.com`
   → **Save and deploy**. L'assistant passe de « Non configuré » à disponible.

## 6. Changement planifié du mot de passe de la base

1. Supabase → **Database → Settings → Reset database password**.
2. Mettre à jour `backend/.env` (poste) **et** `DATABASE_URL` sur Render (Environment → Save and deploy).
3. Vérifier `/api/health/ready` en ligne et `npm run dev` en local.

## Mises en ligne suivantes

- Code : fusion dans `main` → CI verte → Render et Netlify déploient seuls.
- Nouvelle migration : `npm run backup:db`, puis `npm run migrate` depuis le poste **avant** de fusionner le code
  qui en dépend (migrations compatibles avec la version en ligne).
