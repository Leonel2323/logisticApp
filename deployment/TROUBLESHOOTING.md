# Dépannage — FORTRANS en production

Avant tout : Render → `fortrans-api` → **Logs** ; Netlify → **Deploys** → journal du build ; navigateur →
outils de développement → **Console** et **Réseau**.

| Symptôme | Cause probable | Correction |
|---|---|---|
| Logs Render : « Démarrage refusé : configuration de production incomplète » | variable manquante ou invalide (liste affichée, sans valeurs) | corriger dans **Environment**, puis **Save and deploy** |
| « DATABASE_URL contient « sslmode » » | adresse copiée avec `?sslmode=require` | retirer le paramètre : le SSL est déjà réglé par `knexfile.js` |
| `/api/health` 200 mais `/api/health/ready` 503 « Base de données injoignable » | adresse ou mot de passe faux ; pooler en mode « Direct » (IPv6) ; base en pause | Supabase → Connect → **Session pooler**, port 5432 ; vérifier le mot de passe ; projet actif |
| Erreurs « too many connections » / « max clients » | pool trop grand pour le pooler (poste + Render sur la même base) | baisser `DB_POOL_MAX` (ex. 3) ; arrêter les serveurs locaux inutiles |
| Navigateur : « blocked by CORS policy » | `CORS_ORIGINS` ne contient pas l'adresse exacte du site | `https://fortrans-sa.netlify.app` sans `/` final ni chemin ; redéployer |
| Navigateur : « Refused to connect … Content Security Policy » | l'API n'est plus sur `*.onrender.com` (domaine personnalisé) | ajouter l'adresse à `connect-src` dans `netlify.toml`, commit, nouveau build |
| Rechargement d'une page → 404 Netlify | `netlify.toml` absent du build | vérifier qu'il est à la racine du dépôt et que la base du projet est `frontend` |
| Toutes les requêtes partent vers `localhost:5000` | `VITE_API_URL` absent au moment du build | définir la variable dans Netlify puis **Trigger deploy** |
| Premier écran très lent, message « Le serveur démarre… » | réveil de l'offre gratuite Render (15 min sans trafic) | attendre ~1 min ; comportement normal |
| Tout le monde est déconnecté après un déploiement | `JWT_SECRET` modifié | normal si changé volontairement ; sinon remettre l'ancienne valeur |
| QR des documents vers `localhost` | `APP_PUBLIC_URL` faux au moment de l'émission | corriger la variable ; les documents déjà émis gardent leur adresse (copie figée) |
| Limite de connexion atteinte pour tous les utilisateurs | `TRUST_PROXY` absent : tout le monde semble venir du proxy Render | `TRUST_PROXY=1` |
| Assistant « Non configuré » | `ASSISTANT_BRAIN_URL` absent ou service IA non créé | voir le guide, étape 5 |
| Assistant : erreur d'autorisation entre services | `ASSISTANT_SHARED_SECRET` différent des deux côtés | reprendre la valeur du backend (`fromService`) |
| Build Render : `npm ci` échoue | `package-lock.json` désynchronisé de `package.json` | `npm install` en local, commit du lock, CI verte |
| Build Netlify : mauvaise version de Node | `NODE_VERSION` remplacée dans l'interface Netlify | supprimer la variable de l'interface : `netlify.toml` fixe Node 24 |
| Service Render en échec juste après « Apply » | région ou offre modifiée à la main | région `frankfurt`, offre `free` (non modifiables après création : recréer si besoin) |

## Commandes de vérification sans compte (aucune écriture)

```bash
curl -s https://<service>.onrender.com/api/health
curl -s https://<service>.onrender.com/api/health/ready
curl -si -X OPTIONS https://<service>.onrender.com/api/health \
  -H "Origin: https://fortrans-sa.netlify.app" -H "Access-Control-Request-Method: GET" | grep -i access-control
curl -sI https://fortrans-sa.netlify.app/bookings | grep -iE "^(HTTP|content-security-policy)"
```

Ne jamais « tester » `POST /api/auth/login` avec un compte : chaque essai est enregistré dans le journal d'audit
(ajout seul) de la base unique.
