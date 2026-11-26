# CLAUDE.md

Guide pour Claude Code sur le dépôt de **FORTRANS**, application de l'entreprise **FORTRANS SARL**
(décision du 2026-11-01 : l'entreprise n'est pas « SOBRO SARL »). Les textes visibles disent FORTRANS ; les
identifiants techniques gardent leur nom historique (`sobro:*` du navigateur, `sobro.allow_history_reset`,
noms de paquets, migrations appliquées) : ne pas les renommer sans décision.

## Contexte métier

Plateforme logistique portuaire FORTRANS de FORTRANS SARL (Douala, Cameroun) : gestion des
réservations portuaires (bookings), conteneurs, clients/transitaires, flotte de
véhicules, chauffeurs, bons de sortie et **facturation des dossiers (DEB/FAC) en
cours de construction** (voir « Focus » plus bas), avec un service IA léger (ChatBrain) pour
l'assistant de consultation.

Le module carburant **a été retiré** le 2026-10-28 (code, écrans, API, service IA et table
`fuel_transactions`, migration `20261105000001`, sauvegarde faite avant) : ne pas le
réintroduire sans décision. La table `sales` sera remplacée plus tard par les factures
(décision à part).

## Stack

- **Frontend** : React + Vite + Tailwind CSS, JavaScript pur (pas de TypeScript)
- **Backend** : Node.js + Express, architecture MVC, Knex comme query builder
- **Base de données** : PostgreSQL hébergé sur Supabase
- **IA Lite** : FastAPI (Python), Docker
- **Chatbot** (construit le 2026-10-31, en attente d'une clé Gemini) : Gemini Flash (offre gratuite)
  avec tool calling, via FastAPI ; Render gratuit pour développer, tester et valider (voir
  « Assistant de consultation »)

## Structure du monorepo

```
frontend/      SPA React (routes: login, dashboard, bookings, containers,
                clients, vehicles, drivers, facturation)
backend/       API Express
  scripts/           import Excel, sauvegarde de la base (backupDb.js)
  src/config/        configuration (db, env)
  src/controllers/   logique des routes (fine, déléguée aux models)
  src/routes/        définition des endpoints Express
  src/middlewares/   auth JWT, validation Joi, gestion d'erreurs
  src/validations/   schémas Joi par ressource
  src/models/        accès aux données via Knex
  src/db/migrations/ migrations Knex
  src/db/seeds/      seeds Knex
ai-service/    FastAPI
  app/routers/       endpoints (/health, /chat/health, /chat/step)
  app/schemas/       modèles Pydantic (requêtes/réponses)
  app/services/      chat/ = ChatBrain (Gemini)
```

## Conventions de code

- **JavaScript pur** côté frontend/backend, pas de TypeScript pour l'instant.
- **async/await partout** côté backend — pas de callbacks ni de chaînes `.then`.
- **Validation Joi obligatoire** sur toutes les routes backend qui reçoivent un
  payload (body/query/params), via le middleware `validate` + un schéma dans
  `src/validations/`.
- Un contrôleur ne contient pas de logique SQL directe : il délègue à un model.
- Les migrations Knex sont la seule source de vérité du schéma — ne pas modifier
  la BDD manuellement.
- Réponses API au format `{ success, data, error }`.
- Les routes protégées utilisent le middleware `authMiddleware` (JWT Bearer).

## Conventions (module auth = référence)
- 1 fichier par responsabilité : service, controller, routes, validator
- async/await partout, try/catch → next(error)
- Validation Joi sur toutes les routes
- Messages d'erreur en français
- Réponses JSON : { data } ou { error }
- Pagination : ?page=1&limit=10 (10 lignes par défaut, 100 au maximum)
- Auth : JWT Bearer, middleware authenticate + requirePermission('ressource:action')

## Module IA Lite
- Alertes intelligentes (règles Node.js)
- Chatbot assistant : voir « Assistant de consultation » ci-dessous

## Assistant de consultation (chatbot) — construit le 2026-10-31

Conception complète : page « Assistant de consultation FORTRANS »
(https://claude.ai/artifact/NQHv7aoKnN3ugGATtxSN6D). Décisions de l'utilisateur : **100 % gratuit**
(Gemini Flash, offre gratuite ; Render gratuit pour développer, tester et valider, jamais en
production) ; pas de LangChain, pgvector ni RAG ; historique conservé ; transfert de données
hors du Cameroun accepté sous réserve d'un juriste (loi n° 2024/017).

**État** : code, tests et migration faits ; clé créée et essai réel fait le 2026-10-31 (9 questions : données,
refus hors sujet et écriture, anglais). Reste : Render. Sans clé, l'assistant
affiche « Non configuré » et les questions rapides fonctionnent.

- **Accès** : mascotte robot flottante en bas à droite (`AssistantLauncher`), qui s'agite à l'approche du pointeur ; plus d'entrée dans le menu.
- **Rôle** : répondre aux seules questions sur les données opérationnelles et commerciales de
  FORTRANS, en **lecture seule**, avec les droits de la personne connectée ; hors sujet refusé.
- **Parcours** : React (`components/assistant/`, `hooks/useAssistant.js`) → Express
  (`/api/assistant/*`, permission `assistant:read`, tous les rôles ; `services/assistantService.js`,
  `services/assistant/`) → FastAPI « ChatBrain » (`POST /chat/step`, `GET /chat/health`, en-tête
  `x-assistant-secret` ; seul détenteur de `GEMINI_API_KEY`, sans état) → Gemini. FastAPI n'appelle
  jamais Express et n'a ni JWT ni accès à la base.
- **Une fonction métier = une route GET existante** (`services/assistant/catalog.js`, 13 fonctions),
  exécutée en interne (boucle locale, `internalApi.js`) avec le JWT de l'utilisateur :
  authentification, permission, Joi et calculs identiques à l'écran ; jamais de SQL à part, jamais de
  route d'écriture. Les comparaisons de périodes (`evolution` : hausse / baisse / stable) sont
  calculées par le serveur.
- **Valeurs opaques** : les conditions de l'offre gratuite de Google interdisent d'y envoyer du
  confidentiel. Gemini ne reçoit que des jetons (`[CLIENT_1]`, `[M1]`, `[D1]`…, `tokenMap.js`) et des
  statuts ; seuls les champs déclarés partent (`projection.js`) ; téléphones et e-mails de la question
  sont masqués (`questionMasker.js`). Express remet les valeurs réelles après la réponse.
- **Aucun chiffre écrit par le modèle** : réponse obligatoirement par `rediger_reponse` (mode `ANY`) ;
  un chiffre hors jeton ou un jeton inconnu est rejeté (`answerCheck.js`). Chaque réponse porte ses
  sources et l'heure de consultation. Nom de client ambigu → choix proposé sans appel à Gemini.
- **Quotas** (`constants/assistant.js`) : 3 appels Gemini au plus par question, 4 fonctions par étape,
  `ASSISTANT_DAILY_LIMIT` questions par personne et par jour (40), `ASSISTANT_GLOBAL_DAILY_CALLS`
  appels au total (400, mode réduit à 80 %), 20 requêtes par minute ; compteurs en base. Questions
  rapides sans Gemini, non enregistrées. États de connexion visibles (réveil Render).
- **Historique** : migration `20261106000001` (`assistant_conversations`, `assistant_messages`,
  `assistant_usage`, RLS) ; 90 jours, lu par la personne seule, effaçable (une ou toutes).
- **Variables** : `ai-service/.env` → `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_FALLBACK_MODEL` (`gemini-3.1-flash-lite`, essayé si le premier
  est saturé : 503, 429 ou 12 s sans réponse ; le 2026-10-31, `gemini-3.8-flash` gratuit mettait jusqu'à 60 s ou refusait),
  `ASSISTANT_SHARED_SECRET` ; `backend/.env` → même `ASSISTANT_SHARED_SECRET`,
  `ASSISTANT_BRAIN_URL` (sinon `AI_SERVICE_URL`), quotas facultatifs. Jamais de clé côté frontend.
- **Tests** : Jest et Vitest comme ailleurs ; ChatBrain : `cd ai-service && ../.venv/Scripts/python -m pytest -q`.
- **Avant tout déploiement** : changer les secrets de `backend/.env.example` et les retirer du dépôt
  (dépôt GitHub **public**). En production (`NODE_ENV=production`, réglages dans `src/config/http.js`) :
  `CORS_ORIGINS` (origines autorisées, séparées par des virgules ; à défaut `APP_PUBLIC_URL`),
  `TRUST_PROXY=1` derrière Render ; contrôle de l'hébergeur sur `GET /api/health/ready` (base comprise).
  Hors production, CORS reste ouvert et aucun proxy n'est pris en compte (comportement d'origine).
- **CI** (`.github/workflows/ci.yml`) : Jest, ESLint + Vitest + build, pytest (Python 3.11 comme l'image
  Docker) à chaque push ; aucun secret ni base. Image du service IA : `.dockerignore` (jamais de `.env`),
  utilisateur non-root, HEALTHCHECK sur `/health`.
- Restes du projet pgvector (`chat_embeddings`, `embeddings:*`) : à retirer, sur décision.
- Prophet (`/predict/booking`, avec pandas et numpy) **retiré le 2026-10-31** (inutilisé et lourd) : ne pas
  le réintroduire sans décision.

## Frontend — Conventions
- React Router v6 pour le routing
- Axios avec interceptor pour le token JWT
- React Query pour le data fetching (cache + loading + erreurs)
- Tailwind CSS pour le styling (pas de CSS custom)
- Composants réutilisables : Table, Pagination, FilterBar, StatusBadge, Loader,
  ConfirmDialog, Modal, Combobox, FormInput/FormSelect/FormTextarea, icons
- Pages dans /pages, composants dans /components
- Formulaires : react-hook-form + validation côté client, le serveur reste juge
- Niveau premium : skeleton screens, tooltips, accessibilité, responsive

## Standard qualité UI — TOUS les modules (référence : module Clients)

Exigence : **aucune erreur**, rendu de logiciel premium (moderne, sobre, très
responsive, look & feel soigné), cohérent avec l'existant (palette slate, cartes
`rounded-xl`, cibles 44 px, anneaux de focus visibles). Chaque module doit être
**égal ou supérieur** au module Clients (`pages/Clients*.jsx`, `ClientForm`).

### Pages attendues par ressource
- **Liste** : en-tête (titre + compteur + bouton principal selon le rôle),
  FilterBar, tableau sur grand écran / cartes sur mobile, pagination.
  - **10 lignes par page par défaut** (sélecteur 10 / 20 / 50).
  - Filtres, page et taille **dans l'URL** (`useSearchParams`), valeurs nettoyées
    (une URL modifiée à la main ne provoque jamais un 400) ; page hors limites → dernière page.
  - Filtre sur une entité liée ou une liste longue (client, compagnie…) :
    **Combobox = recherche + liste déroulante** (recherche côté serveur si la
    liste n'est pas bornée), jamais un simple `<select>` de 100 éléments.
  - Squelette de chargement, page précédente conservée pendant le chargement
    (`keepPreviousData`), état vide contextuel (effacer les filtres / créer).
- **Détail** : fil d'Ariane, en-tête (avatar/titre, badges), actions Modifier /
  Supprimer selon le rôle, « Retour à la liste » qui conserve les filtres
  (`location.state.from`), écran « introuvable » (404 et id invalide sans appel API).
- **Création / modification** : un formulaire partagé (modèle `ClientForm`),
  validation à la sortie du champ, récapitulatif d'erreurs focalisable, erreurs
  API placées sous le bon champ, PUT partiel (champs modifiés seulement),
  confirmation avant d'abandonner une saisie, bouton désactivé pendant l'envoi.
- **Navigation des formulaires** (création et modification, toutes pages) :
  création réussie → page propriétaire de ce qui a été créé (sa fiche, sinon la liste du
  module) ; modification réussie → fiche ; annulation / abandon → page déclencheur telle
  qu'on l'a quittée (filtres compris), sinon page par défaut du module. Le déclencheur
  passe `state: { returnTo: useHereAsReturn() }` ; le formulaire utilise `useReturnTo(défaut)`
  (`hooks/useReturnTo.js`) — jamais l'URL (pas de redirection externe). **Reprise** : un formulaire
  ouvert pour compléter une opération en cours (le client depuis l'émission d'une facture) reçoit
  `resume: true` ; enregistré, il revient au déclencheur, qui rouvre l'opération.
- **Fiches liées** : chaque fiche montre ses entités liées et y mène, dans les deux sens (client ↔
  bookings ↔ dossiers ↔ factures ↔ encaissements) ; ce qu'un client ou un booking doit encore est
  affiché sur sa fiche.
- **Suppression** : ConfirmDialog (focus sur « Annuler »). Si elle est impossible,
  le dire **avant** (bouton désactivé + raison écrite), le serveur restant juge.

### Règles transverses
- Messages en français, jamais de message technique (« Network Error ») affiché.
- Accessibilité WCAG 2.2 AA : contraste ≥ 4,5:1, focus visible, noms accessibles
  sur les boutons-icônes, `aria-live` pour les compteurs, pas d'emoji comme icône
  (icônes SVG de `components/icons.jsx`), animations sous `motion-safe:`.
- React Query : clés normalisées (id en texte), invalidations croisées entre
  entités liées (ex. un booking modifié rafraîchit la fiche de son client).
- Téléphones au format E.164 (utils/phone), dates à l'heure de Douala.

### Définition de « terminé »
1. TDD : tests écrits avant le code (Vitest / Jest), suites complètes vertes,
   ESLint et build Vite sans erreur.
2. Skill `ui-ux-pro-max` chargé ; règles critiques vérifiées.
3. Vérification dans le vrai navigateur (Spector) + captures 375 / 768 / 1440 px,
   sans défilement horizontal, console sans erreur.
4. Aucune écriture en base pour « vérifier » (lecture seule ou transaction annulée).


## Commandes
- `npm run dev` (backend) / `npm run dev` (frontend)
- `npm test` (Jest backend / Vitest frontend)
- `npm run migrate` / `npm run seed`
- `npm run import:excel [-- [--dry-run] fichier.xlsx]` (backend) : import Excel ; sans
  chemin, prend l'unique .xlsx de `backend/data/` ; `--dry-run` = aperçu sans écriture
- `npm run backup:db [-- libellé]` (backend) : sauvegarde complète du schéma public
  (lecture seule, pg_dump ≥ 17 installé sous Windows : chemin dans `PG_DUMP` de
  `backend/.env`, sinon PATH ; pas de Docker, WSL absent) vers `../logisticApp-backups`, **obligatoire
  avant chaque lot qui ajoute une migration**. Refusée à l'intérieur du dépôt (données
  réelles). Restauration : `pg_restore` complète, jamais « données seules ».
- Lancer les suites Jest et Vitest **l'une après l'autre** : en parallèle, Vitest peut
  échouer en masse (« no tests ») faute de ressources, sans rapport avec le code.

## Statuts métier

### Booking
- en_cours : SOLDE > 0 et end_date >= today
- cloture : QTE_ENL = QTE_BK
- retard : end_date < today et SOLDE > 0

### Container
- PLEIN : conteneur chargé
- VIDE : conteneur sans marchandise
- IN : mouvement d'entrée (container_movements.movement_type)
- OUT : mouvement de sortie (container_movements.movement_type)

### Vehicle
- disponible : prêt à être affecté
- en_mission : actuellement en mission
- maintenance : en réparation

### Driver
- actif : en service
- inactif : hors service

### Facturation (en construction)
- Nature de ligne : `prestation` (TVA) | `debours` (sans TVA, justifié) | `caution`
- Dossier DEB (`billing_files.status`) : ouvert → facture · annule ; situation de
  paiement **calculée** : à régler / partiellement réglé / soldé / à rembourser
- Facture FAC (`invoices.status`) : emise · annulee (pas de brouillon : l'aperçu est calculé, rien n'est stocké) ; `kind` :
  principale | complement_debours ; `is_specimen` si émise avant la date de démarrage
- Encaissement (`client_receipts.kind`) : provision | reglement | remboursement

## Focus : Module de facturation (branche `feature/facturation`)

Référence complète : page de conception « Facturation SOBRO » (ancien nom de travail ; version simplifiée).
**Démarrage après le développement** (décision du 2026-10-27) : l'admin met la date de
démarrage des Paramètres au jour où le lot 3 est vérifié (la date du jour est acceptée,
jamais une date passée). Avant : mode test ; après : numéros réels (FAC2600001… ; remise à
1 chaque année). Pas de gel de décembre. Aucun système externe (ni DGI, ni logiciel comptable,
ni banque) ; bibliothèques déjà installées : pdfkit, qrcode, exceljs.

### Formule et calculs (serveur seul juge, module `billingMath`)
- **Prestations TTC + Débours (cautions comprises) − Provisions reçues = Net à payer** ;
  négatif → « À rembourser au client ».
- Le total est toujours la somme des lignes justifiées ; aucun total n'est saisi.
- Montants en entiers FCFA (`bigint`, convertis une seule fois avec `Number.isSafeInteger`).
- TVA lue dans les Paramètres (`app_settings`, versionnés et datés ; départ 19,25 % =
  17,5 % + 10 % de CAC) et arrondie **une fois sur le total HT** ; chaque facture
  garde le taux utilisé.

### Contrôles de cohérence (garantis par construction, testés)
1. **Nature = objet réel de la pièce** : la nature appartient au libellé du catalogue
   (`billing_items`), jamais à la ligne, et se verrouille à la première utilisation ;
   chaque libellé liste les types de pièce acceptés, le serveur refuse les autres.
2. **Homogénéité** : tiers choisis dans `third_parties` (pas de texte libre, doublons
   refusés, création réservée aux MANAGERS) ; débours et caution exigent un tiers,
   une prestation n'en a pas → même tiers + même libellé = même nature.
3. **Compte rattaché à la bonne entité** : CHECK en base prestation → 70x,
   débours → 47x, caution → 275 ; auxiliaire 411 = code du client du dossier,
   auxiliaire 401 = code du tiers, jamais saisis.
4. **Client du dossier = client du booking** (décision du 2026-11-01) : un dossier rattaché à un booking
   est à son nom (`billingFileService`, formulaire) ; le client d'un booking ne change plus tant qu'un
   dossier non annulé est au nom d'un autre client (`bookingModel.update`).

### Règles de sûreté
- Modèle technique copié de `exit_documents` : compteur annuel sans trou verrouillé
  dans la transaction d'émission, `snapshot` jsonb figé, ajout seul, annulation
  motivée (admin), PDF + QR + code de vérification.
- Débours ou caution facturable seulement avec montant réel, tiers, type et référence
  de pièce. Une ligne = une pièce.
- Une transaction par événement : ligne métier, compteur et audit réussissent ou échouent ensemble.
- **Mode de paiement d'un débours** (`paid_from` caisse | banque) : information seule, **rien n'est écrit
  dans la caisse** (décision du 2026-10-27 : l'opérateur n'a aucun droit sur la caisse, et un solde ou une
  correction ne doivent pas bloquer la saisie d'un dossier). La sortie reste saisie dans la Caisse par un
  responsable ; lien automatique éventuel en v2.
- **Base unique** (dev, test et prod) : sauvegarde `npm run backup:db` avant chaque
  migration. Vérifier par tests automatiques et transactions annulées, **jamais** en
  émettant un document d'essai. **Mode test** avant la date de démarrage : facture
  `is_specimen`, PDF « SPÉCIMEN — sans valeur », **série de numéros propre**
  (`SPC2600001…`, compteur `SPC` à ajouter au lot 3, distinct de `FAC` : la série FAC ne
  contient que de vraies factures, sans trou), rien n'est écrit dans la caisse (affiché
  « simulé »). Après le démarrage, tout document est réel ; une facture erronée s'annule
  avec un motif (numéro visible, aucun trou).
- **Identité légale de FORTRANS SARL** : toujours modifiable par l'admin (Paramètres, version
  datée). Une identité encore « d'exemple » **n'empêche pas** d'émettre une facture :
  l'émission affiche un avertissement à confirmer, jamais un refus (lot 3).
- Nouvelles migrations datées **après `20261105000001`** (dernière : retrait du carburant).
- Exports en **PDF et Excel** par « Mes téléchargements » (`user_exports`).

### Périmètre et lots
| Lot | Dates | Contenu |
|---|---|---|
| 0 | fait (27 oct.) | Branche, relevé de départ, sauvegarde |
| 1 | fait (27 oct.) | `app_settings`, `document_counters`, champs légaux clients, comptes 47x/275, `billing_items`, `third_parties` ; Paramètres, catalogue, tiers |
| 2 | fait (27 oct.) | `billing_files`, `billing_file_containers`, `billing_file_lines` ; dossiers (liste, fiche Prévu / Réel / Écart, formulaire, lignes) ; reste la saisie des dossiers en cours par FORTRANS |
| 3 | fait (27 oct.) | `invoices`, `invoice_lines` ; émission, PDF, vérification publique ; série SPC des spécimens ; reste : vérification par FORTRANS (spécimens), **puis démarrage** (date du jour) |
| 4 | fait (28 oct.) | `client_receipts` ; situation de paiement, 3 alertes et chiffres de facturation dans le tableau de bord principal (plus de page à part), exports ; fiches liées (client, booking, facture ↔ dossiers) |

**Reporté (v2)** : journal en partie double, avances au personnel, double validation
des décaissements, forfait, rapprochement par facture / balance âgée, appel de
provision. Ne pas les réintroduire sans décision.

### Permissions
- `billing:read`, `invoices:read` : tous ; `billing:create|update` : STAFF (lignes comprises ; retirer une ligne
  d'un dossier ouvert est une correction de saisie) ; `billing:cancel` (annulation motivée d'un dossier) : MANAGERS
- `invoices:issue`, `receipts:create`, `exports:accounting`, `third_parties:create|update`,
  `settings:read` : MANAGERS
- `invoices:cancel`, `receipts:reverse`, `billing_items:manage`, `settings:update` : ADMIN
- `assistant:read` (assistant de consultation : questions et son propre historique) : tous

### Économie de tokens
- MCP Supabase pour vérifier les données
- Spector MCP pour l'UI
- `git status` et `git diff` pour les modifications
- Prompts ciblés, un prompt = une tâche
- Ne pas régénérer les composants existants (StatCard, Loader)