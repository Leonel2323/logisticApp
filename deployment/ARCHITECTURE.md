# Architecture de production — FORTRANS

Version pilote sur offres gratuites (décision du 2026-11-20) : Netlify, Render, Supabase.

## Vue d'ensemble

```
Navigateur (bureau, téléphone, QR scanné)
   │  HTTPS
   ├──────────► Netlify — https://fortrans-sa.netlify.app
   │              frontend/dist (React + Vite), fichiers statiques
   │              netlify.toml : renvoi SPA vers index.html, en-têtes de sécurité (CSP), cache des assets
   │
   └──────────► Render (Frankfurt) — https://<service>.onrender.com/api
                  Web service Node « fortrans-api » (backend/, Express)
                  render.yaml : build, démarrage, contrôle /api/health/ready, variables
                    │
                    ├──► Supabase PostgreSQL 17 (eu-west-1)
                    │      pooler en mode session, port 5432 (Render n'a que l'IPv4), SSL
                    │
                    └──► (plus tard) Render, web service Python « fortrans-ai » (ChatBrain, FastAPI)
                           └──► Google Gemini (seul détenteur de GEMINI_API_KEY)
```

Le navigateur appelle l'API **directement** (CORS), sans relais par Netlify.

## Composants

| Composant | Dossier | Hébergement | Démarrage | Contrôle de santé |
|---|---|---|---|---|
| Frontend | `frontend/` | Netlify | fichiers statiques (`npm run build` → `dist`) | page d'accueil |
| API | `backend/` | Render, web service Node, offre gratuite | `node server.js` | `GET /api/health/ready` (base comprise) |
| Base | migrations `backend/src/db/migrations` | Supabase | — | `/api/health/ready` |
| Assistant (plus tard) | `ai-service/` | Render, web service Python | `uvicorn main:app --host 0.0.0.0 --port $PORT` | `GET /health` |

## Flux principaux

- **Connexion** : le frontend envoie l'e-mail et le mot de passe à `POST /api/auth/login` ; l'API renvoie un JWT
  (signé avec `JWT_SECRET`, valable 7 jours), gardé dans le navigateur et envoyé en `Authorization: Bearer`.
- **Documents** (factures, bons de sortie) : PDF produits par l'API ; leur QR code pointe vers
  `APP_PUBLIC_URL/verification/…` (page publique Netlify, qui interroge l'API sans compte).
- **Imports / exports** : fichiers importés gardés en mémoire ; exports enregistrés en base (`user_exports`).
  Rien ne dépend du disque de Render (effacé à chaque redémarrage).
- **Assistant** : React → API (`/api/assistant/*`, droits de la personne connectée) → ChatBrain (secret partagé
  `x-assistant-secret`) → Gemini. ChatBrain n'a ni accès à la base ni JWT.

## Sécurité

- Secrets seulement dans les tableaux de bord Render / Netlify et dans les `.env` locaux (jamais dans git, dépôt public).
- `JWT_SECRET` de production propre à Render (généré par Render), différent du poste.
- Démarrage refusé en production si la configuration est incomplète (`src/config/productionEnv.js`).
- CORS limité à `CORS_ORIGINS` ; `TRUST_PROXY=1` (vraie adresse du client pour les limites de connexion).
- helmet côté API ; CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` côté Netlify.
- Base : RLS activé sur toutes les tables publiques, ce qui ferme l'accès direct par l'API de données Supabase.
  L'API Express se connecte avec le rôle de `DATABASE_URL` (propriétaire, non soumis à RLS) : les droits des
  utilisateurs sont appliqués par l'API (JWT + permissions), d'où l'importance de garder `DATABASE_URL` secrète.
- Variables `VITE_*` : **publiques** (intégrées au code envoyé au navigateur) — jamais de secret.

## Limites connues (offres gratuites)

| Limite | Effet | Mesure prise |
|---|---|---|
| Render s'endort après 15 min sans trafic | premier appel ~1 min | message « Le serveur démarre… » (frontend) |
| Une seule instance Render | limites de débit en mémoire remises à zéro au redémarrage | acceptable en pilote |
| 750 h/mois Render (espace de travail) | un seul service toujours éveillé tiendrait | pas de ping de maintien (décision) |
| Base unique (dev = prod) | toute écriture locale touche les vraies données | sauvegarde avant migration, aucun essai par écriture |
| Pooler Supabase limité en connexions | erreurs « too many connections » | `DB_POOL_MAX=5` sur Render |
