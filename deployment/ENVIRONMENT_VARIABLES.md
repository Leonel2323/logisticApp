# Variables d'environnement — FORTRANS

Règles :
- **Aucune vraie valeur dans git** (dépôt public). Les exemples ci-dessous sont fictifs.
- Production : valeurs saisies dans Render (Service → **Environment**) et Netlify (Project configuration →
  **Environment variables**). Local : `backend/.env`, `ai-service/.env`, `frontend/.env` (ignorés par git).
- Toute variable `VITE_*` est **intégrée au JavaScript envoyé au navigateur** : publique, jamais de secret.
- Après modification d'une variable : Render redémarre le service ; Netlify exige un **nouveau build**
  (Deploys → Trigger deploy) car `VITE_*` est lue à la compilation.

## Backend (`backend/`, Render « fortrans-api »)

| Variable | Obligatoire en prod | Valeur en production | Où la trouver / remarque |
|---|---|---|---|
| `NODE_ENV` | oui | `production` | fixée par `render.yaml` ; active CORS strict, journal « combined » et le contrôle de démarrage |
| `PORT` | — | fournie par Render | ne pas la définir |
| `DATABASE_URL` | oui (secret) | `postgresql://postgres.<ref>:<mot-de-passe>@<hôte-pooler>:5432/postgres` | Supabase → **Connect** → **Session pooler** ; **sans** `?sslmode=…` (refusé au démarrage) |
| `JWT_SECRET` | oui (secret) | générée par Render | ≥ 32 caractères ; différente du poste ; la changer déconnecte tout le monde |
| `APP_PUBLIC_URL` | oui | `https://fortrans-sa.netlify.app` | imprimée dans les QR des documents : ne plus la changer après émission de documents réels |
| `CORS_ORIGINS` | conseillée | `https://fortrans-sa.netlify.app` | origines séparées par des virgules, https, sans chemin ; à défaut `APP_PUBLIC_URL` |
| `TRUST_PROXY` | conseillée | `1` | un relais (proxy Render) ; jamais `true` « tout relais » |
| `DB_POOL_MAX` | non | `5` | entier 1–50 ; 10 par défaut ; laisse des connexions au poste (même base) |
| `ASSISTANT_SHARED_SECRET` | pour l'assistant (secret) | générée par Render | identique côté service IA (`fromService` dans `render.yaml`) |
| `ASSISTANT_BRAIN_URL` | pour l'assistant | `https://<service-ia>.onrender.com` | à ajouter quand le service IA est en ligne ; sans elle : « Non configuré » |
| `AI_SERVICE_URL` | non | — | ancien nom, repli de `ASSISTANT_BRAIN_URL` |
| `ASSISTANT_DAILY_LIMIT` | non | `40` (défaut) | questions par personne et par jour |
| `ASSISTANT_GLOBAL_DAILY_CALLS` | non | `400` (défaut) | appels Gemini par jour, tous comptes |
| `JWT_EXPIRES_IN` | non | — | **sans effet** : la durée des sessions est fixée à 7 jours dans le code |

Poste local seulement (jamais sur Render) : `PG_DUMP`, `BACKUP_DIR` (sauvegardes `npm run backup:db`),
`ADMIN_EMAIL`, `ADMIN_PASSWORD` (seeds — ne jamais lancer de seed sur la base unique).

## Frontend (`frontend/`, Netlify « fortrans-sa »)

| Variable | Obligatoire | Valeur en production | Remarque |
|---|---|---|---|
| `VITE_API_URL` | oui | `https://<service>.onrender.com/api` | adresse du service Render **avec `/api`** ; publique |
| `NODE_VERSION` | — | `24` | fixée par `netlify.toml` |

Sans `VITE_API_URL`, le site appellerait `http://localhost:5000/api` : rien ne fonctionnerait en ligne.

## Service IA (`ai-service/`, Render « fortrans-ai », plus tard)

| Variable | Obligatoire | Valeur | Remarque |
|---|---|---|---|
| `GEMINI_API_KEY` | oui (secret) | — | Google AI Studio → **Get API key** ; jamais côté frontend |
| `GEMINI_MODEL` | non | `gemini-3.5-flash-lite` | modèle principal |
| `GEMINI_FALLBACK_MODEL` | non | `gemini-3.1-flash-lite` | essayé si le premier est saturé |
| `ASSISTANT_SHARED_SECRET` | oui (secret) | reprise du backend | identique au backend, sinon 401 entre les deux services |
| `PYTHON_VERSION` | oui | `3.11.14` (version complète) | sinon Render prend sa version par défaut (3.14) |
| `PORT` | — | fournie par Render | lue par la commande de démarrage (`--port $PORT`) |

## Fichiers `.env.example`

Les modèles `backend/.env.example`, `frontend/.env.example`, `ai-service/.env.example` sont suivis par git :
**valeurs fictives uniquement**. La copie locale de `backend/.env.example` a contenu de vrais secrets :
ne jamais l'ajouter à un commit tant qu'elle n'est pas nettoyée (`git update-index --skip-worktree` la protège).
