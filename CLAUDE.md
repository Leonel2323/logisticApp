# CLAUDE.md

Guide pour Claude Code sur le dépôt **SOBRO Logistics Platform**.

## Contexte métier

Plateforme logistique portuaire pour SOBRO SARL (Douala, Cameroun) : gestion des
réservations portuaires (bookings), conteneurs, clients/transitaires, flotte de
véhicules, chauffeurs, bons de sortie et **facturation des dossiers (DEB/FAC) en
cours de construction** (voir « Focus » plus bas), avec un service IA léger pour
la prédiction de bookings.

Le module carburant (`fuel_transactions`, `/fuel`, détection d'anomalies de
consommation) **est condamné** : retrait prévu en janvier 2027, avec la table
`sales` remplacée par les factures. Ne plus l'étendre ; ne pas le retirer avant.

## Stack

- **Frontend** : React + Vite + Tailwind CSS, JavaScript pur (pas de TypeScript)
- **Backend** : Node.js + Express, architecture MVC, Knex comme query builder
- **Base de données** : PostgreSQL hébergé sur Supabase
- **IA Lite** : FastAPI (Python) + Prophet (prévision) + Isolation Forest
  (détection d'anomalies), déployé sur HuggingFace Spaces via Docker + Chatbot RAG (HuggingFace Spaces)

## Structure du monorepo

```
frontend/      SPA React (routes: login, dashboard, bookings, containers,
                clients, vehicles, drivers, fuel [retrait janv. 2027])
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
- Facture FAC (`invoices.status`) : brouillon → emise · annulee ; `kind` :
  principale | complement_debours ; `is_specimen` si émise avant la date de démarrage
- Encaissement (`client_receipts.kind`) : provision | reglement | remboursement

## Focus : Module de facturation (branche `feature/facturation`)

Référence complète : page de conception « Facturation SOBRO » (version simplifiée).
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
- **Identité légale de SOBRO** : toujours modifiable par l'admin (Paramètres, version
  datée). Une identité encore « d'exemple » **n'empêche pas** d'émettre une facture :
  l'émission affiche un avertissement à confirmer, jamais un refus (lot 3).
- Nouvelles migrations datées **après `20261101000001`** (dernière appliquée, lot 32 : dossiers DEB).
- Exports en **PDF et Excel** par « Mes téléchargements » (`user_exports`).

### Périmètre et lots
| Lot | Dates | Contenu |
|---|---|---|
| 0 | fait (27 oct.) | Branche, relevé de départ, sauvegarde |
| 1 | fait (27 oct.) | `app_settings`, `document_counters`, champs légaux clients, comptes 47x/275, `billing_items`, `third_parties` ; Paramètres, catalogue, tiers |
| 2 | fait (27 oct.) | `billing_files`, `billing_file_containers`, `billing_file_lines` ; dossiers (liste, fiche Prévu / Réel / Écart, formulaire, lignes) ; reste la saisie des dossiers en cours par SOBRO |
| 3 | 16–24 nov. | `invoices`, `invoice_lines` ; émission, PDF, vérification publique ; série SPC des spécimens ; **puis démarrage** (date du jour) |
| 4 | 25 nov.–1er déc. | `client_receipts` ; situation de paiement, tableau de bord, 3 alertes, exports |

**Reporté (v2)** : journal en partie double, avances au personnel, double validation
des décaissements, forfait, rapprochement par facture / balance âgée, appel de
provision. Ne pas les réintroduire sans décision.

### Permissions
- `billing:read`, `invoices:read` : tous ; `billing:create|update` : STAFF (lignes comprises ; retirer une ligne
  d'un dossier ouvert est une correction de saisie) ; `billing:cancel` (annulation motivée d'un dossier) : MANAGERS
- `invoices:issue`, `receipts:create`, `exports:accounting`, `third_parties:create|update`,
  `settings:read` : MANAGERS
- `invoices:cancel`, `receipts:reverse`, `billing_items:manage`, `settings:update` : ADMIN

### Économie de tokens
- MCP Supabase pour vérifier les données
- Spector MCP pour l'UI
- `git status` et `git diff` pour les modifications
- Prompts ciblés, un prompt = une tâche
- Ne pas régénérer les composants existants (StatCard, Loader)