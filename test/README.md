# Campagne de tests FORTRANS — guide d'exécution manuelle

Ce dossier contient **un script par catégorie de tests**. Vous les lancez vous-même, un par un, depuis le terminal,
pour observer les résultats réels, les capturer et les reporter dans votre rapport. Aucun script ne lance les autres.

> **Règle de sûreté.** La base Supabase est la **production**. Aucun script ne s'y connecte : tout test qui a besoin
> d'une vraie base utilise la base locale `fortrans_test` (PostgreSQL 18, port 5433), après un double contrôle
> (adresse, puis identité du serveur). Au moindre doute, le test est **SKIP**, jamais lancé sur une autre base.

---

## 1. Arborescence

```
test/
├── README.md                     ce guide
├── package.json                  Playwright + axe-core (bout en bout, accessibilité) et raccourcis npm
├── .env.test                     VOS réglages de la base de test (à créer, jamais commité)
├── config/thresholds.json        seuils de réussite fixés AVANT l'exécution (performance, fiabilité, accessibilité)
├── db/
│   ├── setup_test_db.js          crée / met à jour la base de test (migrations, seed)
│   ├── hostGuard.js              contrôle de la base cible (adresse et serveur)
│   └── hostGuard.test.js         tests du contrôle (node:test)
├── lib/                          code commun (affichage, rapports, lancement des suites et des serveurs)
├── test_unit.js                  1. unitaires
├── test_integration.js           2. intégration
├── test_system.js                3. système
├── test_functional.js            4. fonctionnels
├── test_performance.js           5. performance
├── test_security.js              6. sécurité
├── test_reliability.js           7. fiabilité
├── test_accessibility.js         8. accessibilité
├── test_end_to_end.js            9. bout en bout
├── test_regression.js            10. non-régression
└── reports/
    ├── TEST_EXECUTION_RECORD.md  registre à remplir à la main
    ├── screenshots/              VOS captures d'écran
    ├── baseline/                 référence de non-régression (créée par --save-baseline)
    └── runs/                     rapports JSON + JUnit XML de chaque exécution (logs/ : journaux bruts, ignorés par git)
```

---

## 2. Préparation (une seule fois)

### 2.1 Dans VS Code

1. Ouvrir le dossier `D:\logisticApp` (Fichier → Ouvrir le dossier).
2. Ouvrir un terminal : **Terminal → Nouveau terminal** (ou `Ctrl+ù`). PowerShell convient ; toutes les commandes
   ci-dessous se tapent **depuis `D:\logisticApp`** sauf mention contraire.
3. Agrandir le panneau du terminal avant une capture (`Ctrl+Maj+ù` pour un second terminal si besoin).

### 2.2 Dépendances

| Quoi | Commande (depuis `D:\logisticApp`) | Pour |
|---|---|---|
| Backend | `cd backend; npm install; cd ..` | tous |
| Frontend | `cd frontend; npm install; cd ..` | unitaires, système, accessibilité, bout en bout, non-régression |
| Python (service IA) | `.venv\Scripts\python -m pip install -r ai-service\requirements-dev.txt` | unitaires, intégration, fiabilité, non-régression |
| Navigateur de test | `cd test; npm install; npx playwright install chromium; cd ..` | accessibilité, bout en bout |
| pip-audit (facultatif) | `.venv\Scripts\python -m pip install pip-audit` | sécurité (audit Python) |

### 2.3 Base de test locale

PostgreSQL 18 est installé (service `postgresql-x64-18`, port **5433** ; le port 5432 appartient au PostgreSQL d'Odoo).

1. Créer le fichier `test\.env.test` :

   ```ini
   # Base de test LOCALE uniquement (localhost, port 5433, base fortrans_test).
   # Mot de passe avec @ : / # ? → l'encoder (@ devient %40).
   TEST_DATABASE_URL=postgres://postgres:VOTRE_MOT_DE_PASSE@localhost:5433/fortrans_test
   # Administrateur créé par le seed dans la base de test (jamais celui de la production).
   TEST_ADMIN_EMAIL=test.admin@example.com
   TEST_ADMIN_PASSWORD=un-mot-de-passe-de-12-caracteres-minimum
   # Facultatif : mot de passe des comptes de test supervisor / operator / viewer (12 caractères minimum).
   # TEST_ROLE_PASSWORD=
   ```

2. Vérifier le contrôle de la base, puis créer la base :

   ```powershell
   node --test test/db/hostGuard.test.js       # 13 tests du contrôle, sans base
   node test/db/setup_test_db.js --check       # contrôles seuls, aucune écriture
   node test/db/setup_test_db.js               # création, migrations, seed
   ```

   Résultat attendu à la fin : `[OK] Migrations : N / N appliquées, aucune en attente` puis `Base de test prête.`

   Les comptes de test `test.supervisor@example.com`, `test.operator@example.com` et `test.viewer@example.com`
   sont créés **dans la base de test** au premier lancement d'un script qui en a besoin.
   Domaine `example.com` : réservé à la documentation (RFC 2606), aucun courrier n'y arrive, et il passe la validation
   des adresses du serveur (Joi n'accepte que les domaines officiels de l'IANA : `.test` y est refusé).

   Repartir d'une base propre (avant une campagne « officielle ») : `node test/db/setup_test_db.js --reset`.

---

## 3. Lire les résultats

Chaque script affiche un bandeau (date à Douala, commit, version de Node), une ligne par test, puis le bilan :

```text
----------------------------------------
TOTAL TESTS       : 42
PASSED            : 40
FAILED            : 1
SKIPPED           : 1
ERRORS            : 0
SUCCESS RATE      : 97.6%
                    (réussis / exécutés ; les SKIP ne comptent pas)
DURATION          : 31.4 s
----------------------------------------
Rapport JSON  : test/reports/runs/system_20261102-153012.json
Rapport JUnit : test/reports/runs/system_20261102-153012.xml

Execution completed.
```

| Statut | Signification | Que faire |
|---|---|---|
| **PASS** | L'assertion a été exécutée et elle est vraie. | Rien. |
| **FAIL** | L'assertion a été exécutée et elle est **fausse** : l'application ne se comporte pas comme attendu. Le détail (attendu / obtenu) est affiché dessous. | Corriger l'application (ou, si l'exigence a changé, le test, en le justifiant), puis relancer. |
| **SKIP** | Le test **n'a pas été exécuté** : un prérequis manque (base de test, Playwright, service arrêté, pas d'Internet). La raison est affichée. | Installer ou démarrer ce qui manque, puis relancer. Un SKIP n'est jamais une réussite. |
| **ERROR** | Le test n'a pas pu aller au bout : exception imprévue, fichier de test qui ne se charge pas, serveur qui ne démarre pas. | Lire le message et le journal cité (`test/reports/runs/logs/…`), corriger, relancer. |

- Pour les suites existantes (Jest, Vitest, pytest), une ligne = **un fichier de test** avec son nombre de cas ;
  les cas en échec sont toujours détaillés. `--verbose` affiche chaque cas.
- **Code de sortie** : 0 si aucun FAIL ni ERROR, 1 sinon (`echo $LASTEXITCODE` dans PowerShell).
- **Preuve sans capture** : chaque exécution écrit un rapport JSON (commit, branche, fichiers non commités, versions,
  durée, chaque résultat) et un rapport JUnit XML lisible par tout outil d'intégration continue.
- **Test sentinelle** : pour prouver qu'un échec s'affiche bien, lancer n'importe quel script avec
  `$env:TEST_SENTINEL='1'` (PowerShell) ; un test « [SENTINELLE] échec volontaire » doit apparaître en **FAIL**.
  Remettre ensuite `Remove-Item Env:TEST_SENTINEL`.
- Couleurs : désactivables avec `--no-color` (utile pour une capture en noir et blanc).

### Captures d'écran

Enregistrer les captures dans **`test/reports/screenshots/`**, nommées `<catégorie>_<AAAAMMJJ-HHMM>.png`
(ex. `security_20261102-1530.png`), puis remplir une ligne de `test/reports/TEST_EXECUTION_RECORD.md`.
Sous Windows : `Win+Maj+S` (Outil Capture), zone = le terminal avec le bandeau ET le bilan.

---

## 4. Les scripts, un par un

Toutes les commandes se lancent **depuis `D:\logisticApp`**. Équivalent depuis `test\` : `npm run test:<nom>`.
Les scripts qui ont besoin du backend ou du frontend **les démarrent eux-mêmes** sur un port libre et les arrêtent à
la fin : ne lancez pas `npm run dev` à côté (inutile, et le backend lancé à la main vise la production).

### 4.1 Tests unitaires — `test_unit.js`

| | |
|---|---|
| **Objectif** | Vérifier chaque module isolément, sans base, sans réseau, sans serveur. |
| **Fonctionnalités vérifiées** | Backend (156 fichiers Jest) : calculs de facturation (`billingMath`), règles (factures, lignes, catalogue), statuts, modèles sur Knex simulé, validations Joi, middlewares, SQL des migrations. Frontend (Vitest) : composants, hooks, utilitaires. Service IA (17 tests pytest au 2026-11-02) : ChatBrain, Gemini simulé. |
| **Prérequis** | `npm install` dans `backend/` et `frontend/` ; `.venv` avec `requirements-dev.txt`. |
| **Services à démarrer** | Aucun. |
| **Variables d'environnement** | Aucune (les tests simulent la base et Gemini). |
| **Commande** | `node test/test_unit.js` — options : `--backend`, `--frontend`, `--ai` (une partie seulement), `--verbose`. |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Toutes les lignes en `[PASS]`, `FAILED : 0`, `ERRORS : 0`. Durée : quelques minutes (Jest puis Vitest, l'un après l'autre). |
| **Erreurs possibles** | `[ERROR] Backend (Jest) — Jest introuvable` : `npm install` manquant. `[SKIP] Service IA — .venv introuvable` : environnement Python absent. `[ERROR] … (chargement du fichier)` : un fichier de test ne se charge plus (erreur de syntaxe, import cassé). `[FAIL]` : une règle du code n'est plus respectée (détail affiché). **Pas une erreur** : des traces `Error: boum` ou `Error: rendu impossible` dans le journal Vitest viennent de tests qui provoquent volontairement un plantage pour vérifier que l'écran de secours (`ErrorBoundary`) s'affiche ; seul le résumé (`[PASS]` / `[FAIL]`, rapport JSON) fait foi. |
| **Relancer** | Après correction : `node test/test_unit.js --backend` (ou la partie concernée), puis la commande complète pour la capture finale. |

### 4.2 Tests d'intégration — `test_integration.js`

| | |
|---|---|
| **Objectif** | Vérifier que les composants fonctionnent ensemble. |
| **Fonctionnalités vérifiées** | (1) 19 fichiers Jest + supertest : routes → JWT → permissions → Joi → contrôleur → service. (2) 16 tests pytest de l'application FastAPI (au 2026-11-02) (secret partagé, routes exposées, schémas). (3) **Base réelle** : migrations toutes appliquées ; journal d'audit en ajout seul (modification, suppression, vidage refusés) ; caisse non vidable ; CHECK nature ↔ compte du catalogue (prestation sur 47x refusée) et pièces des débours ; compteur de documents sans trou (numéro rendu après annulation) et sans doublon (20 émissions simultanées). |
| **Prérequis** | Ceux des tests unitaires ; pour la partie base : `test\.env.test` et `node test/db/setup_test_db.js` fait. |
| **Services à démarrer** | PostgreSQL 18 (service Windows `postgresql-x64-18`, normalement automatique). |
| **Variables d'environnement** | `TEST_DATABASE_URL`, `TEST_ADMIN_PASSWORD` (dans `test\.env.test`). |
| **Commande** | `node test/test_integration.js` — options : `--backend`, `--ai`, `--db`. |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Tout en `[PASS]`. Partie base : chaque essai est annulé (transaction), seul le compteur fictif de l'année 2099 est utilisé puis effacé. |
| **Erreurs possibles** | `[SKIP] Base réelle — test/.env.test absent` ou `base de test injoignable` : PostgreSQL arrêté ou base non créée. `[FAIL] … ajout seul` : un déclencheur de protection manque dans la base. `[FAIL] Migrations … en attente` : relancer `setup_test_db.js`. |
| **Relancer** | `node test/test_integration.js --db` (partie base seule), puis la commande complète. |

### 4.3 Tests système — `test_system.js`

| | |
|---|---|
| **Objectif** | Vérifier l'application assemblée et démarrée comme en vrai, en boîte noire. |
| **Fonctionnalités vérifiées** | Démarrage du backend (`node server.js`) sur la base de test ; `/api/health` et `/api/health/ready` ; enveloppe `{ success, data, error }` ; 404 en français ; 401 sans jeton et sur mauvais mot de passe ; connexion, `/auth/me` sans hachage de mot de passe ; pagination (10 par défaut, 100 accepté, 101 refusé, page 0 refusée) ; en-têtes helmet ; démarrage du frontend Vite branché sur ce backend ; service IA s'il tourne. |
| **Prérequis** | Base de test prête ; `npm install` dans `frontend/`. |
| **Services à démarrer** | PostgreSQL 18. Facultatif : le service IA, dans un second terminal : `cd ai-service; ..\.venv\Scripts\python -m uvicorn main:app --port 8000` (sinon ce seul test est SKIP). |
| **Variables d'environnement** | `test\.env.test`. Facultatif : `TEST_AI_URL` (défaut `http://127.0.0.1:8000`). |
| **Commande** | `node test/test_system.js` |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Tout en `[PASS]` (service IA : PASS s'il tourne, SKIP sinon). |
| **Erreurs possibles** | `[ERROR] Le backend démarre…` : voir le journal cité (variable manquante dans `backend/.env`, port…). `[FAIL] GET /api/health/ready` : le backend ne joint pas la base. `[ERROR] Le frontend (Vite) démarre…` : `npm install` manquant dans `frontend/`. |
| **Relancer** | `node test/test_system.js` |

### 4.4 Tests fonctionnels — `test_functional.js`

| | |
|---|---|
| **Objectif** | Vérifier les exigences métier par l'API réelle, avec des valeurs attendues calculées **à la main**. |
| **Fonctionnalités vérifiées** | Clients : création (code généré), nom obligatoire, nom unique, téléphone « 69… » enregistré en `+237…`, modification partielle, recherche, 404. Bookings : statut `en_cours` (fin future) et `retard` (fin passée, heure de Douala), dates incohérentes refusées, `created_by` non saisissable. Facturation : TVA 17,5 % + 10 % de CAC ; dossier `DEB…` ; montant d'une prestation non saisissable ; **1 234 567 F HT → TVA 237 654 F, TTC 1 472 221 F, net 1 472 221 F**. Rôles : viewer / operator / supervisor / admin selon la matrice des permissions. Suppression réservée à l'admin. |
| **Prérequis** | Base de test prête. |
| **Services à démarrer** | PostgreSQL 18 (le backend est démarré par le script). |
| **Variables d'environnement** | `test\.env.test` (`TEST_ROLE_PASSWORD` facultatif). |
| **Commande** | `node test/test_functional.js` |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Tout en `[PASS]`. Les données créées restent dans la base de test (noms suffixés par l'heure). |
| **Erreurs possibles** | `[FAIL] Aperçu de facture …` : écart entre le calcul du serveur et la référence manuelle. `[FAIL] TVA en vigueur` : le taux de la base de test a été changé. `[ERROR] Comptes de test … existe avec un autre mot de passe` : `TEST_ROLE_PASSWORD` modifié → `setup_test_db.js --reset`. `[SKIP] … dépend d'un test précédent` : voir le premier FAIL de la section. |
| **Relancer** | `node test/test_functional.js` (avant la capture finale : `node test/db/setup_test_db.js --reset` pour partir d'une base propre). |

### 4.5 Tests de performance — `test_performance.js`

| | |
|---|---|
| **Objectif** | Mesurer temps de réponse et débit sous charge, et les comparer à des seuils fixés à l'avance. |
| **Fonctionnalités vérifiées** | 8 routes (santé, listes clients / bookings / conteneurs / dossiers, recherche, tableau de bord) : p50, p95, p99, max, req/s, taux d'erreur, avec 10 clients simultanés pendant 60 s par route (après 50 requêtes d'échauffement) ; le backend reste en marche après la charge. |
| **Prérequis** | Base de test prête (le volume de données est affiché : lancer après le seed de démonstration). Fermer les applications lourdes pendant la mesure. |
| **Services à démarrer** | PostgreSQL 18. |
| **Variables d'environnement** | `test\.env.test`. |
| **Commande** | `node test/test_performance.js` — options : `--duration=30`, `--concurrency=50` (essai de résistance : mesure d'information, hors critères). |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Une ligne `[PASS]` par route avec ses mesures, puis un tableau récapitulatif. Durée ≈ 9 minutes (8 routes × 60 s). |
| **Erreurs possibles** | `[FAIL] … p95 312 ms > 200 ms` : seuil dépassé (route lente : index, requête). `erreurs 0.40 % > 0 %` : au moins une réponse en erreur sous charge (aucune n'est tolérée) (voir le journal du backend). Les seuils sont dans `test/config/thresholds.json` : ne les modifier **qu'avant** une campagne, en le justifiant. |
| **Relancer** | `node test/test_performance.js` (mesures variables d'une exécution à l'autre : en lancer 3 et garder les 3 rapports). |

> Les mesures sont faites sur un seul poste (backend, base et générateur de charge ensemble) : elles comparent des
> versions entre elles, elles ne prédisent pas les temps de production (Render, Supabase).

### 4.6 Tests de sécurité — `test_security.js`

| | |
|---|---|
| **Objectif** | Vérifier la résistance aux attaques courantes (OWASP API Security Top 10 2023) et l'absence de secrets dans le dépôt public. |
| **Fonctionnalités vérifiées** | (1) 19 fichiers Jest de sécurité (JWT, permissions, limites, erreurs, CORS de production, masquage de l'assistant). (2) Sur le backend réel : jeton `alg: none`, jeton signé avec un faux secret, rôle modifié dans le jeton, jeton expiré ; élévation de privilèges (viewer → admin, operator → TVA, profil) ; affectation de masse (`password_hash`) ; mot de passe trop court ; injections SQL ; JSON mal formé et corps de 2 Mo sans fuite technique ; aucun hachage de mot de passe dans les réponses ; en-têtes CSP / HSTS / X-Frame-Options ; même message pour e-mail inconnu et mauvais mot de passe ; **429 au 11e essai** de connexion. (3) Fichiers suivis par git : aucun `.env`, fichiers de secrets ignorés, aucun secret (valeurs jamais affichées). (4) `npm audit` backend / frontend, `pip-audit`. |
| **Prérequis** | Base de test prête ; Internet pour les audits de dépendances (sinon SKIP) ; pip-audit facultatif. |
| **Services à démarrer** | PostgreSQL 18. |
| **Variables d'environnement** | `test\.env.test`. Le test du jeton expiré lit `JWT_SECRET` dans `backend/.env` (jamais affiché). |
| **Commande** | `node test/test_security.js` — options : `--jest`, `--live`, `--static`, `--deps`. |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Tout en `[PASS]`, audits en SKIP si hors ligne. |
| **Erreurs possibles** | `[FAIL] Aucun secret dans les … fichiers suivis` : la liste `fichier:ligne — type` montre où un secret est écrit en clair. **Attendu tant que `backend/.env.example` contient de vrais secrets** (voir CLAUDE.md : à changer et retirer avant déploiement). `[FAIL] npm audit … haute` : mettre à jour la dépendance citée. `[FAIL] Force brute` : la limite de connexion ne s'applique plus. |
| **Relancer** | `node test/test_security.js --static` après correction des secrets ; commande complète pour la capture. |

> L'historique git (anciens commits, dont `2dbd6c0`) n'est pas analysé par ce script. Pour cela : gitleaks
> (`gitleaks detect --source . --log-opts="--all"`), à installer séparément.

### 4.7 Tests de fiabilité — `test_reliability.js`

| | |
|---|---|
| **Objectif** | Vérifier le comportement en cas de panne, dans la durée et sous concurrence. |
| **Fonctionnalités vérifiées** | (1) Tests existants : client du service IA (indisponible, délai, modèle de secours), santé, compteur ; tests pytest « fallback / unavailable / saturated ». (2) **Base injoignable** (port fermé) : le backend démarre, `/health` 200, `/health/ready` 503 « Base de données injoignable. », erreurs propres, 50 requêtes sans arrêt. **Service IA arrêté** : état `indisponible` / `non_configure`, question libre refusée proprement, questions rapides toujours servies. (3) 5 000 requêtes d'affilée sans erreur serveur ni dérive du p95 (fin ≤ 1,5 × début) ; 20 créations simultanées sans code client en double ; données et jetons conservés après redémarrage du backend. |
| **Prérequis** | Base de test prête ; `.venv` pour la partie pytest. |
| **Services à démarrer** | PostgreSQL 18. Ne PAS démarrer le service IA (la panne est simulée). |
| **Variables d'environnement** | `test\.env.test`. |
| **Commande** | `node test/test_reliability.js` — options : `--existing`, `--faults`, `--endurance`. |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Tout en `[PASS]`. |
| **Erreurs possibles** | `[FAIL] … 503` : le contrôle de santé ne signale pas la panne. `[FAIL] 20 créations simultanées` : codes clients en double (concurrence). `[FAIL] … p95 fin` : ralentissement progressif (fuite de mémoire, connexions). |
| **Relancer** | `node test/test_reliability.js --faults` (ou la partie concernée). |

### 4.8 Tests d'accessibilité — `test_accessibility.js`

| | |
|---|---|
| **Objectif** | Vérifier la conformité WCAG 2.2 AA exigée par le projet, dans un vrai navigateur. |
| **Fonctionnalités vérifiées** | Analyse axe-core de 10 pages (connexion, tableau de bord, clients, formulaire client, bookings, conteneurs, véhicules, chauffeurs, dossiers de facturation, profil) : FAIL à la moindre violation, quel que soit son impact (critical, serious, moderate, minor). Pointeur hors de la page pendant l'analyse ; sur chaque liste, une ligne est ensuite survolée exprès et analysée (contraste à l'état de survol). Langue `fr` et titre ; navigation au clavier sur la connexion avec focus visible ; affichage à 320 px sans défilement horizontal (4 pages). |
| **Prérequis** | `cd test; npm install; npx playwright install chromium` ; base de test prête ; `npm install` dans `frontend/`. |
| **Services à démarrer** | PostgreSQL 18 (backend et frontend démarrés par le script). |
| **Variables d'environnement** | `test\.env.test`. |
| **Commande** | `node test/test_accessibility.js` — `--headed` pour voir le navigateur. |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Tout en `[PASS]` ; les remarques mineures éventuelles sont listées sur la ligne PASS. |
| **Erreurs possibles** | `[SKIP] Playwright non installé` / `Chromium absent` : voir prérequis. `[FAIL] … color-contrast (serious)` : contraste insuffisant, élément cité. `[FAIL] … focus invisible` : anneau de focus manquant. |
| **Relancer** | `node test/test_accessibility.js` |

> axe-core ne détecte qu'une partie des problèmes. Compléter par les contrôles manuels du registre
> (`TEST_EXECUTION_RECORD.md`, section accessibilité) : clavier seul, NVDA, zoom 200 %.

### 4.9 Tests de bout en bout — `test_end_to_end.js`

| | |
|---|---|
| **Objectif** | Rejouer les parcours d'un utilisateur dans le navigateur, à travers toute la chaîne. |
| **Fonctionnalités vérifiées** | Page protégée → `/login` ; mauvais mot de passe → message en français ; connexion → retour à la page demandée avant la connexion (`/clients`) ; création d'un client par le formulaire → fiche ; recherche dans la liste ; déconnexion → pages de nouveau protégées ; console du navigateur sans erreur ; un viewer ne voit pas le formulaire de création. |
| **Prérequis** | Comme l'accessibilité. |
| **Services à démarrer** | PostgreSQL 18. |
| **Variables d'environnement** | `test\.env.test`. |
| **Commande** | `node test/test_end_to_end.js` — `--headed` pour regarder le parcours. |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Tout en `[PASS]`. |
| **Erreurs possibles** | `[FAIL] … waitForURL` / `Timeout` : la page attendue n'est pas venue (lancer avec `--headed` pour voir). `[FAIL] Console … erreur(s)` : la liste des erreurs JavaScript est affichée. |
| **Relancer** | `node test/test_end_to_end.js` |

### 4.10 Tests de non-régression — `test_regression.js`

| | |
|---|---|
| **Objectif** | Prouver qu'une modification n'a rien cassé : toutes les suites automatiques comparées, cas par cas, à une référence enregistrée sur un commit validé. |
| **Fonctionnalités vérifiées** | Toutes les suites Jest, Vitest et pytest ; régressions (réussi → échoue), tests disparus, tests corrigés, nouveaux tests. |
| **Prérequis** | Ceux des tests unitaires. Une référence : la première fois, sur un commit validé (tout vert) : `node test/test_regression.js --save-baseline`. |
| **Services à démarrer** | Aucun. |
| **Variables d'environnement** | Aucune. |
| **Commande** | `node test/test_regression.js` |
| **Répertoire** | `D:\logisticApp` |
| **Résultat attendu** | Suites en `[PASS]`, puis `[PASS] Aucune régression` et `[PASS] Aucun test de la référence n'a disparu`. Sans référence : ces deux lignes sont SKIP avec la commande à lancer. |
| **Erreurs possibles** | `[FAIL] Aucune régression` : liste `fichier :: test` des tests cassés depuis la référence. `[FAIL] … disparu` : test supprimé ou renommé, ou fichier qui ne se charge plus ; si c'est voulu, enregistrer une nouvelle référence. |
| **Relancer** | `node test/test_regression.js` ; nouvelle référence après validation : `node test/test_regression.js --save-baseline`. |

---

## 5. Relancer un seul type de test

| Catégorie | Commande | Partie seulement |
|---|---|---|
| Unitaires | `node test/test_unit.js` | `--backend` · `--frontend` · `--ai` |
| Intégration | `node test/test_integration.js` | `--backend` · `--ai` · `--db` |
| Système | `node test/test_system.js` | — |
| Fonctionnels | `node test/test_functional.js` | — |
| Performance | `node test/test_performance.js` | `--duration=N` · `--concurrency=N` |
| Sécurité | `node test/test_security.js` | `--jest` · `--live` · `--static` · `--deps` |
| Fiabilité | `node test/test_reliability.js` | `--existing` · `--faults` · `--endurance` |
| Accessibilité | `node test/test_accessibility.js` | `--headed` |
| Bout en bout | `node test/test_end_to_end.js` | `--headed` |
| Non-régression | `node test/test_regression.js` | `--save-baseline` |

Options communes : `--verbose` (chaque cas), `--no-color`.

## 6. Ce qui demande une installation ou une infrastructure supplémentaire

| Besoin | Catégories concernées | Sans lui |
|---|---|---|
| Base `fortrans_test` (PostgreSQL 18 local, `setup_test_db.js`) | intégration (partie base), système, fonctionnels, performance, sécurité (partie réelle), fiabilité (partie base), accessibilité, bout en bout | SKIP avec la raison |
| Playwright + Chromium (`test/`) | accessibilité, bout en bout | SKIP |
| Environnement Python `.venv` | unitaires, intégration, fiabilité, non-régression (partie IA) | SKIP |
| Accès Internet | sécurité (`npm audit`, `pip-audit`) | SKIP |
| Service IA démarré (port 8000) | système (une ligne) | SKIP |
| gitleaks | historique git (hors scripts) | non vérifié |

## 7. Vérification indépendante des résultats

- **Rejouer ailleurs** : la CI GitHub Actions lance les mêmes suites (unitaires, intégration simulée) à chaque push ;
  comparer avec vos rapports pour le même commit.
- **Test sentinelle** : `TEST_SENTINEL=1` prouve qu'un échec est bien affiché en FAIL.
- **Références externes** : les montants de facturation attendus sont calculés à la main (taux du CGI), pas copiés du code ;
  axe-core, npm audit et pip-audit sont des outils tiers.
- **Aucune écriture en production** : comparer, en lecture seule, le nombre de lignes de `audit_logs` de Supabase avant
  et après la campagne : il ne doit pas bouger du fait des tests.
- **Relecture** : une autre personne suit ce guide sur un clone propre et doit obtenir les mêmes résultats.
