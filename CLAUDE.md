# CLAUDE.md

Guide pour Claude Code sur le dépôt **SOBRO Logistics Platform**.

## Contexte métier

Plateforme logistique portuaire pour SOBRO SARL (Douala, Cameroun) : gestion des
réservations portuaires (bookings), conteneurs, clients/transitaires, flotte de
véhicules, chauffeurs et transactions de carburant, avec un service IA léger
pour la prédiction de bookings et la détection d'anomalies de consommation.

## Stack

- **Frontend** : React + Vite + Tailwind CSS, JavaScript pur (pas de TypeScript)
- **Backend** : Node.js + Express, architecture MVC, Knex comme query builder
- **Base de données** : PostgreSQL hébergé sur Supabase
- **IA Lite** : FastAPI (Python) + Prophet (prévision) + Isolation Forest
  (détection d'anomalies), déployé sur HuggingFace Spaces via Docker + Chatbot RAG (HuggingFace Spaces)

## Structure du monorepo

```
frontend/      SPA React (routes: login, dashboard, bookings, containers,
                clients, vehicles, drivers, fuel)
backend/       API Express
  src/config/        configuration (db, env)
  src/controllers/   logique des routes (fine, déléguée aux models)
  src/routes/        définition des endpoints Express
  src/middlewares/   auth JWT, validation Joi, gestion d'erreurs
  src/validations/   schémas Joi par ressource
  src/models/        accès aux données via Knex
  src/db/migrations/ migrations Knex
  src/db/seeds/      seeds Knex
ai-service/    FastAPI
  app/routers/       endpoints (/health, /predict, /detect)
  app/schemas/       modèles Pydantic (requêtes/réponses)
  app/services/      logique de prédiction / détection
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
- Prédiction épuisement booking (Prophet)
- Alertes intelligentes (règles Node.js)
- Chatbot assistant (LangChain + HuggingFace + pgvector)

## Frontend — Conventions
- React Router v6 pour le routing
- Axios avec interceptor pour le token JWT
- React Query pour le data fetching (cache + loading + erreurs)
- Tailwind CSS pour le styling (pas de CSS custom)
- Composants réutilisables : Table, Pagination, FilterBar, StatusBadge, Loader,
  ConfirmDialog, Modal, Combobox, FormInput/FormSelect/FormTextarea, icons
- Pages dans /pages, composants dans /components
- Formulaires : react-hook-form + validation côté client, le serveur reste juge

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
  (`hooks/useReturnTo.js`) — jamais l'URL (pas de redirection externe).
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
5. Relecture indépendante (agent) pour les modules importants, puis correction.

## Commandes
- `npm run dev` (backend) / `npm run dev` (frontend)
- `npm test` (Jest backend / Vitest frontend)
- `npm run migrate` / `npm run seed`
- `npm run import:excel [-- [--dry-run] fichier.xlsx]` (backend) : import Excel ; sans
  chemin, prend l'unique .xlsx de `backend/data/` ; `--dry-run` = aperçu sans écriture

## Règles
- Numérotation : code client `CLI0001…` (plus grand + 1) ; numéro de booking créé dans
  l'application `BK0001…` tiré de la séquence `booking_number_seq` (refusé s'il est envoyé à
  l'API) ; un booking importé (Excel) garde son numéro. Numéro et code non modifiables dans l'UI.
- Ne jamais exposer password_hash ni erreurs SQL brutes
- Toujours vérifier les FK avant insertion
- Toujours ajouter les index sur les colonnes filtrées
- TDD : tests avant code pour les nouveaux modules
- Un endpoint par responsabilité métier. Pas de doublon.

## Module Conteneurs — référence (reprise terminée)

Reprise faite en 6 phases sans casse (branche `feature/rbac`) : le module est au standard du
module Clients. Ce qui suit décrit l'état réel ; API.md détaille chaque route.

### Table containers
- id, container_number UNIQUE, type, state, category, merchandise, booking_id FK (NOT NULL),
  client_id FK (facultatif), is_processed (NOT NULL), arrival_datetime, departure_datetime,
  created_by FK users, created_at, updated_at
- Pas de `deleted_at` : la suppression est définitive (refusée s'il existe un historique ou
  une vente liée).
- Contraintes en base : `containers_type_check`, `containers_state_check`,
  `containers_category_check`, `containers_number_format_check` (`^[A-Z0-9]{4,50}$`).
- Index : booking, client, type+état, is_processed, category, created_by ; trigram (GIN) sur
  container_number, merchandise et bookings.booking_number (recherche).

### Valeurs (source unique)
- `backend/src/constants/containers.js` ↔ `frontend/src/utils/containerTypes.js` (un test de
  chaque côté vérifie l'alignement, avec la migration côté backend).
- type : 40HC, 40FT, 20FT, 10FT (ordre des lignes de stats d'un booking)
- state : PLEIN, VIDE
- category : standard (défaut), reefer, open_top, flat_rack, conteneur_citerne — indépendante
  du type : chaque catégorie existe dans chaque type.

### Endpoints
- GET /api/containers : pagination (10 par défaut) + filtres type, state, category,
  booking_id, client_id (client **effectif** : celui du conteneur, sinon celui du booking),
  is_processed, search (n° conteneur, marchandise, n° booking ; ≤ 100 caractères). Chaque
  ligne porte booking_number, client et client du booking, `has_movements`.
- GET /api/containers/:id : booking résumé (statut, client ; un booking supprimé reste nommé),
  client, mouvements nommés (véhicule, chauffeur, auteurs — jamais users.*)
- POST /api/containers · PUT /api/containers/:id (partiel, corps vide → 400)
- DELETE /api/containers/:id (409 si mouvement ou vente liée)
- POST /api/containers/:id/mark-processed : transaction, crée le mouvement IN (409 si déjà
  traité, y compris en concurrence : index unique « un seul IN actif »)
- POST /api/containers/:id/cancel-processing : motif obligatoire ; le mouvement IN est
  **marqué annulé** (qui, quand, pourquoi), jamais supprimé ; 409 si le booking est supprimé.
  Pas de route `unmark` ni de mouvement OUT pour une annulation (OUT = sortie physique, à venir).
- GET /api/containers/:id/movements · GET /api/container-movements(/:id) : lecture seule.

### Règles métier
- container_number : normalisé (majuscules, sans espace ni tiret) par Joi ET par le modèle
  (l'import Excel passe par le modèle) ; unique ; 4 à 50 lettres et chiffres.
- booking_id obligatoire et actif ; client_id facultatif (à renseigner seulement s'il diffère
  du client du booking) ; FK véhicule / chauffeur vérifiées au traitement.
- operator : ne modifie que les conteneurs qu'il a créés et qui ne sont pas traités
  (`containers:update_any` pour admin et supervisor).
- Import Excel : « 40'HC » → 40HC ; numéro hors format refusé avec un message lisible.

### Historique des mouvements (ajout seul)
- Trigger `trg_container_movements_append_only` : DELETE, TRUNCATE et réécriture refusés ; seules
  l'annulation d'un mouvement actif et la remise à NULL d'un véhicule / chauffeur supprimé
  passent ; un mouvement naît actif.
- Le seed de démo vide l'historique en le déclarant dans sa transaction :
  `SELECT set_config('sobro.allow_history_reset', 'on', true)`.

### Permissions
- GET : tous connectés (`containers:read`, `movements:read`)
- POST/PUT : admin + supervisor + operator (operator restreint, voir ci-dessus)
- DELETE : admin uniquement
- mark-processed : admin + supervisor + operator (`containers:process`)
- cancel-processing : admin + supervisor (`containers:unprocess`)

### Frontend
- Pages : `Containers` (liste), `ContainerDetail` (fiche + chronologie des mouvements),
  `ContainerNew` / `ContainerEdit` (formulaire partagé `ContainerForm`).
- Partagés : `ContainerBadges`, `utils/containerAccess` (droits alignés sur le serveur),
  `hooks/useBookingSearch`, `FilterBar` (`collapsible` : filtres repliés sous 1024 px),
  `CopyButton` (`compact`).
- Dates : `utils/date` (`doualaLocalToISO`, `isoToDoualaLocal`, `formatDateTime`), toujours à
  l'heure de Douala.
- Cache : `containerKey(id)` en texte ; une mutation rafraîchit listes, stats et fiches de
  booking, liste des bookings et fiches clients.

### Pièges à éviter
- Ne pas casser les fichiers existants (vérifier git diff avant commit)
- Ne jamais indexer `backend/.env.example` (il contient localement de vraies valeurs)
- Toute migration : répétition aller-retour sur la vraie base dans un bloc qui se termine par
  une exception (rien n'est validé), puis `npm run migrate` ; jamais d'annulation enchaînée
- Ne pas créer de mouvement à la main : il naît de mark-processed, change par cancel-processing
- Ne pas recopier les listes de valeurs : passer par les constantes
- Une URL modifiée à la main ne doit jamais provoquer un 400 (valeurs nettoyées, recherche
  coupée à 100 caractères)
- Tester avec Spector / CDP à 320, 375, 768, 1440 px et en paysage, sans aucune écriture en base

### Économie de tokens
- Ne pas relire tout le projet : `git status` et MCP Supabase suffisent
- Utiliser Spector MCP pour l'UI
- Prompts ciblés : « dans containerModel » plutôt que « dans le backend »
- Un prompt = une tâche
- Ne pas régénérer les composants existants (Table, FormInput, etc.)
