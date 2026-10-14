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

## Reprise Module Conteneurs — Focus

### Objectif
Refaire le module Conteneurs complet (backend + frontend + tests) 
en suivant EXACTEMENT les conventions des modules auth, bookings, clients pour atteindre un niveau premium.
NE RIEN CASSER dans le projet existant.

### Stratégie de reprise sans casse
1. Inspecter l'existant (routes, contrôleur, modèle, pages, hooks)
2. Identifier ce qui fonctionne vs ce qui est cassé/incomplet
3. Créer les fichiers manquants (sans toucher aux fichiers OK)
4. Corriger les fichiers cassés en préservant les signatures publiques tout en restant coherent.
5. Tester chaque couche avant de passer à la suivante

### Table containers (existante)
- id, container_number UNIQUE, type, state, merchandise, 
  booking_id FK, client_id FK, is_processed, 
  arrival_datetime, departure_datetime, created_at, deleted_at

### Endpoints cibles
- GET /api/containers (pagination + filtres : type, state, booking_id, 
  client_id, is_processed, search)
- GET /api/containers/:id (avec booking + client + mouvements)
- POST /api/containers
- PUT /api/containers/:id
- DELETE /api/containers/:id (si aucun mouvement associé)
- POST /api/containers/:id/mark-processed (crée mouvement IN)
- POST /api/containers/:id/unmark (admin + supervisor)
- GET /api/containers/:id/movements (historique)
- Ajoute les endpoints si manquants

### Règles métier
- container_number : unique, format alphanumérique
- type : enum (40HC, 40FT, 20FT, 10FT)
- state : enum (PLEIN, VIDE)
- booking_id : FK obligatoire, doit exister
- client_id : FK optionnel, doit exister si fourni
- markAsProcessed : transaction (is_processed=true + mouvement IN)
- unmark : transaction (is_processed=false + mouvement OUT)
- delete interdit si mouvements associés
- Aucune troncature de phone
- Ajoute categorie de conteneur: standard, reefer, open_top, flat_rack, conteneur_citerne et chacune de ces categories a un type( 40HC, 40FT, 20FT, 10FT )

### Permissions
- GET : tous connectés
- POST/PUT : admin + supervisor + operator
- DELETE : admin uniquement
- mark-processed : admin + supervisor + operator
- unmark : admin + supervisor

### Pièges à éviter
- Ne pas casser les fichiers existants (vérifier git diff avant commit)
- Ne pas oublier la transaction sur markAsProcessed
- Ne pas oublier de créer le mouvement IN/OUT
- Ne pas oublier la vérification booking_id existe
- Ne pas oublier la vérification client_id existe si fourni
- Ne pas oublier la vérification container_number unique
- Ne pas oublier la pagination et les filtres
- Ne pas oublier le loader dans la liste
- Ne pas oublier la modal de confirmation avant suppression
- Ne pas oublier d'invalider le cache React Query
- Ne pas oublier de tester avec Spector MCP
- Ne pas oublier de tester l'idempotence de markAsProcessed

### Économie de tokens
- Ne pas relire tout le projet : `git status` et MCP Supabase suffisent
- Utiliser Spector MCP pour l'UI
- Prompts ciblés : « dans containerModel » plutôt que « dans le backend »
- Un prompt = une tâche
- Ne pas régénérer les composants existants (Table, FormInput, etc.)