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


## Commandes
- `npm run dev` (backend) / `npm run dev` (frontend)
- `npm test` (Jest backend / Vitest frontend)
- `npm run migrate` / `npm run seed`
- `npm run import:excel [-- [--dry-run] fichier.xlsx]` (backend) : import Excel ; sans
  chemin, prend l'unique .xlsx de `backend/data/` ; `--dry-run` = aperçu sans écriture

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

## Focus : Frontend Dashboard avec Graphiques

### Objectif
Créer la page /dashboard complète avec KPIs, graphiques (Chart.js), alertes 
et activité récente. Niveau premium : skeleton screens, animations subtiles,
responsive, accessibilité.

### Endpoints backend disponibles (J18)
- GET /api/dashboard/stats (KPIs globaux)
- GET /api/dashboard/charts (données graphiques)
- GET /api/dashboard/alerts (alertes actives)
- GET /api/dashboard/recent (activité récente)

### Structure de la page /dashboard
1. **Header** : titre « Tableau de bord » + sélecteur de période (7j, 30j, 90j) + bouton rafraîchir
2. **Section KPIs** (8 StatCards) :
   - Bookings total (+ en cours)
   - Containers total (+ traités)
   - Clients total
   - Vehicles total (+ disponibles)
   - Drivers total (+ actifs)
   - CA du jour (+ CA mois)
   - Solde trésorerie
   - Carburant total (L + FCFA)
3. **Section Graphiques** (4 graphiques) :
   - Évolution CA 30j (line chart)
   - Containers par type (pie chart)
   - Mouvements IN/OUT 30j (bar chart)
   - Top 5 clients CA (horizontal bar chart)
4. **Section Alertes** :
   - Bookings en retard
   - Permis expirés
   - Anomalies carburant
   - Liste avec badges de sévérité
5. **Section Activité récente** :
   - 10 derniers containers traités
   - 10 derniers ravitaillements

### Composants à créer
- `KpiCard` (variante de StatCard avec icône + trend)
- `ChartLine`, `ChartPie`, `ChartBar` (wrappers Chart.js)
- `AlertList` (liste d'alertes avec badges)
- `RecentActivity` (liste d'activité)
- `PeriodSelector` (7j, 30j, 90j)

### Pièges à éviter 
- Ne pas oublier d'installer chart.js et react-chartjs-2
- Ne pas oublier de gérer le responsive des graphiques (mobile)
- Ne pas oublier les skeleton screens pendant le chargement
- Ne pas oublier les filtres de période (7j, 30j, 90j)
- Ne pas oublier d'invalider le cache après rafraîchissement manuel
- Ne pas oublier de gérer les périodes vides (graphiques avec zéros)
- Ne pas oublier l'accessibilité (aria-labels sur les graphiques)
- Ne pas oublier de tester avec Spector MCP
- Ne pas oublier le bouton rafraîchir avec feedback visuel
- Ne pas oublier de formater les nombres (FCFA, litres, %)
- Ne pas casser la page /dashboard existante (placeholder depuis J4)

### Économie de tokens
- MCP Supabase pour vérifier les données
- Spector MCP pour l'UI
- `git status` et `git diff` pour les modifications
- Prompts ciblés, un prompt = une tâche
- Ne pas régénérer les composants existants (StatCard, Loader)