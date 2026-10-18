# API SOBRO Logistics

Référence des endpoints du backend Express : auth, comptes, permissions, bookings, conteneurs,
import Excel, caisse et journal d'audit.
Les exemples de réponses ont la forme exacte renvoyée par l'API. Les valeurs
métier (numéros, compagnies, clients) sont fictives.

- [Généralités](#généralités)
- [Permissions](#permissions)
- [Santé](#santé)
- [Auth](#auth)
- [Comptes utilisateurs](#comptes-utilisateurs)
- [Bookings](#bookings)
- [Clients](#clients)
- [Conteneurs](#conteneurs)
- [Mouvements de conteneurs](#mouvements-de-conteneurs)
- [Véhicules](#véhicules)
- [Import Excel](#import-excel)
- [Caisse](#caisse)
- [Journal d'audit](#journal-daudit)
- [Récapitulatif des routes](#récapitulatif-des-routes)

## Généralités

### URL de base

```
http://localhost:5000/api
```

Le port se règle avec `PORT` dans `backend/.env`. Le frontend lit l'URL dans `VITE_API_URL`.

### Format des réponses

Toutes les réponses JSON ont la même enveloppe :

```json
{ "success": true, "data": { "...": "..." }, "error": null }
```

```json
{ "success": false, "data": null, "error": "Réservation introuvable." }
```

Une suppression réussie renvoie `204 No Content`, sans corps.

### Authentification

Toutes les routes sauf `/health` et `/auth/login` exigent un token JWT :

```
Authorization: Bearer <token>
```

Le token est obtenu avec [`POST /auth/login`](#post-authlogin) et reste valable 7 jours.
Il n'y a pas d'inscription publique : les comptes sont créés par un administrateur.

### Rôles

Quatre rôles. Pour les bookings et les conteneurs :

| Rôle | Lecture | Création | Modification | Suppression | « Marquer traité » | Import Excel |
|---|---|---|---|---|---|---|
| `admin` | oui | oui | oui | oui | oui | oui |
| `supervisor` | oui | oui | oui | non | oui | si délégué par l'admin |
| `operator` | oui | conteneurs seulement | non | non | non | non |
| `viewer` | oui | non | non | non | non | non |

Chaque route exige une permission nommée (par exemple `bookings:create` ou `cash:read`) ;
sans elle, la réponse est **403** `"Accès refusé : permissions insuffisantes."`, avant toute
validation du payload. Les autres ressources suivent la matrice de CLAUDE.md : en particulier,
un `operator` ne lit ni la caisse ni les dépenses, un `viewer` n'écrit jamais, et personne ne
modifie ni ne supprime une écriture de caisse.

Le rôle, le statut actif et les délégations sont **relus en base** à chaque requête (cache de
30 secondes au plus) : un compte désactivé ou rétrogradé perd ses droits sans attendre
l'expiration de son token. La liste des permissions effectives de l'utilisateur est renvoyée par
`POST /auth/login` et `GET /auth/me` (champ `permissions`) pour adapter l'interface.

Les droits sont contrôlés par le backend, quel que soit l'affichage du frontend. Détail complet : [Permissions](#permissions).

### Pagination

Les listes acceptent `?page=1&limit=10`. `limit` vaut **10 par défaut** (clients, bookings, conteneurs) et au
maximum 100. Elles renvoient :

```json
"pagination": { "page": 1, "limit": 10, "total": 114, "totalPages": 12 }
```

Le tri est stable : à valeur égale du critère de tri, l'id départage, si bien qu'une ligne
n'apparaît jamais sur deux pages ni ne disparaît entre deux pages.

### Codes d'erreur

Les messages sont en français. Une erreur SQL brute n'est jamais renvoyée.

| Code | Cas |
|---|---|
| 400 | Payload, query ou identifiant invalide (validation Joi). Tous les problèmes sont listés dans une seule phrase. |
| 401 | Token absent, mal formé, expiré ou invalide ; compte désactivé ; identifiants de connexion incorrects. |
| 403 | Permission manquante pour ce rôle ; connexion à un compte désactivé. |
| 404 | Ressource introuvable, ou référence (booking, client) inexistante. |
| 409 | Conflit : numéro déjà utilisé, suppression bloquée, conteneur déjà traité, import déjà en cours. |
| 500 | Erreur inattendue : toujours `"Erreur interne du serveur."`. Le détail n'apparaît que dans les logs du serveur. |

Exemple de 400 :

```json
{
  "success": false,
  "data": null,
  "error": "Le numéro de conteneur est requis. Le type doit être 40HC, 40FT, 20FT ou 10FT. L'état est requis. Le booking est requis."
}
```

Les champs inconnus d'un payload sont ignorés sans erreur. Seule exception : `status` sur un booking, refusé avec un 400.

### Dates

- En entrée : format ISO 8601 (`2026-10-01` ou `2026-10-01T08:30:00+01:00`).
- En sortie, deux formats selon le type de colonne :
  - **Jours** (`start_date`, `end_date` d'un booking) : `"YYYY-MM-DD"`, exactement la valeur en base,
    sans fuseau horaire (`"2026-10-06"`). Pour les afficher, découper la chaîne plutôt que de passer
    par `new Date()`, qui l'interpréterait en UTC et pourrait afficher la veille.
  - **Instants** (`created_at`, `arrival_datetime`, `movement_datetime`...) : horodatages ISO en UTC
    (`"2026-10-08T18:40:47.609Z"`).

## Permissions

### Principes

- **Refus par défaut.** Chaque route, lecture comprise, exige une permission nommée
  `ressource:action`. Sans elle : **403** `"Accès refusé : permissions insuffisantes."`, renvoyé
  avant toute validation du payload. Seules exceptions : `GET /health` et `POST /auth/login`
  (publiques), `GET /auth/me`, `PATCH /auth/me`, `POST /auth/logout` et `POST /auth/change-password`
  (tout compte connecté, même avec un mot de passe temporaire).
- **Le compte fait foi, pas le token.** Le rôle, le statut actif et les délégations sont relus
  en base à chaque requête (cache de 30 secondes au plus). Un compte désactivé reçoit **401**
  `"Compte désactivé ou introuvable."`, même avec un token encore valide.
- **Délégation.** Un `supervisor` reçoit `imports:create` seulement si l'admin lui a délégué
  l'import (`can_import`). Le flag n'a aucun effet sur un autre rôle, et la base le refuse.
- **Permissions effectives** : renvoyées dans le champ `permissions` de `POST /auth/login` et
  `GET /auth/me`. Le frontend s'en sert pour adapter l'affichage ; le backend reste seul juge.

### Matrice

C = créer, R = lire, U = modifier, D = supprimer, — = aucun accès.

| Ressource (permissions) | admin | supervisor | operator | viewer |
|---|---|---|---|---|
| Comptes (`users:*`) | CRU + désactivation | R | — | — |
| Journal d'audit (`audit:read`) | R | — | — | — |
| Bookings (`bookings:*`) | CRUD | CRU | R | R |
| Conteneurs (`containers:*`) | CRUD | CRU | CRU\* | R |
| Marquer traité (`containers:process`) | ✓ | ✓ | ✓ | — |
| Annuler le traitement (`containers:unprocess`) | ✓ | ✓ | — | — |
| Import Excel (`imports:create`) | ✓ | ✓ si délégué | — | — |
| Clients (`clients:*`) | CRUD | CRU | R | R |
| Véhicules (`vehicles:*`) | CRUD | CRU | R | R |
| Affecter / retirer un chauffeur (`vehicles:assign`) | ✓ | ✓ | — | — |
| Terminer la mission d'un véhicule (`vehicles:end_mission`) | ✓ | ✓ | ✓ | — |
| Chauffeurs (`drivers:*`) | CRUD | CRU | R | R |
| Affecter / retirer un véhicule (`drivers:assign`) | ✓ | ✓ | — | — |
| Carburant (`fuel:*`) | CRUD | CRU | CR | R |
| Anomalies de carburant (`fuel:anomalies`) | ✓ | ✓ | — | — |
| Ventes (`sales:*`) | CRUD | CRU | R | R |
| Caisse (`cash:read`, `cash:create`) | CR | CR | — | R |
| Contre-écriture de caisse (`cash:reverse`) | ✓ | ✓ | — | — |
| Dépenses (`expenses:*`) | CRUD | CRU | — | R |
| Mouvements de conteneurs (`movements:read`) | R | R | R | R |
| Plan comptable (`accounts:*`) | CRUD | R | R | R |
| Embeddings du chatbot (`embeddings:*`) | CRUD | R | R | R |

\* L'`operator` ne modifie que les conteneurs **qu'il a créés** et qui ne sont **pas encore traités**
(sinon **403**). Il peut en revanche marquer traité n'importe quel conteneur. Techniquement :
`containers:update` ouvre la route, et seule `containers:update_any` (admin, supervisor) lève la
restriction de propriété.

Caisse : aucune modification ni suppression, pour personne (les routes n'existent pas et la base
les refuse) ; une erreur se corrige par une [contre-écriture](#caisse). Mouvements de conteneurs :
**historique en lecture seule** pour tous ; un mouvement est créé par « Marquer traité » et ne
change que par « Annuler le traitement » (voir [Mouvements de conteneurs](#mouvements-de-conteneurs)).
Plan comptable et embeddings ne s'écrivent pas depuis l'exploitation.

### Correspondance méthode → permission

| Méthode | Action | Exemple |
|---|---|---|
| `GET` | `read` | `GET /clients/:id` → `clients:read` |
| `POST` | `create` | `POST /fuel` → `fuel:create` |
| `PUT`, `PATCH` | `update` | `PUT /bookings/:id` → `bookings:update` |
| `DELETE` | `delete` | `DELETE /expenses/:id` → `expenses:delete` |

Exceptions : `POST /containers/:id/mark-processed` → `containers:process` ;
`POST /containers/:id/cancel-processing` → `containers:unprocess` ;
`PATCH /users/:id` et `POST /users/:id/reset-password` → `users:update` ;
`POST /vehicles/:id/assign-driver` et `POST /vehicles/:id/unassign-driver` → `vehicles:assign` ;
`POST /vehicles/:id/end-mission` → `vehicles:end_mission` ;
`POST /vehicles/:id/maintenance`, `/end-maintenance` et `/attach-to-tractor` → `vehicles:update` ;
`POST /drivers/:id/assign-vehicle` et `POST /drivers/:id/unassign-vehicle` → `drivers:assign` ;
`GET /fuel/anomalies` → `fuel:anomalies`.

Cette matrice est vérifiée automatiquement : un test envoie une requête réelle sur chaque route
pour chaque profil (admin, supervisor avec et sans délégation, operator, viewer, sans token).

## Santé

### `GET /health`

Pas d'authentification.

```json
{ "success": true, "data": { "status": "ok" } }
```

## Auth

### `POST /auth/login`

| Champ | Type | Règle |
|---|---|---|
| `email` | string | requis, adresse valide |
| `password` | string | requis |

```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"<mot de passe>"}'
```

**200**

```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": 4,
      "email": "admin@example.com",
      "full_name": "Administrateur SOBRO",
      "role": "admin",
      "is_active": true,
      "can_import": false,
      "must_change_password": false,
      "created_at": "2026-10-09T10:12:00.000Z",
      "updated_at": "2026-10-09T10:12:00.000Z",
      "permissions": ["accounts:create", "accounts:delete", "...", "vehicles:update"]
    }
  },
  "error": null
}
```

**Erreurs**
- **401** `"Email ou mot de passe incorrect."` : même message pour un email inconnu et pour un mauvais mot de passe.
- **403** `"Ce compte est désactivé. Contactez un administrateur."` (seulement si le mot de passe est correct).
- **400** `"L'email doit être une adresse valide. Le mot de passe est requis."`

### `GET /auth/me`

Renvoie l'utilisateur connecté tel qu'il est en base (rôle, statut, délégation), avec ses
permissions effectives, sans `password_hash`.

**200**

```json
{
  "success": true,
  "data": {
    "id": 4,
    "email": "admin@example.com",
    "full_name": "Administrateur SOBRO",
    "role": "admin",
    "is_active": true,
    "can_import": false,
    "must_change_password": false,
    "created_at": "2026-10-09T10:12:00.000Z",
    "updated_at": "2026-10-09T10:12:00.000Z",
    "permissions": ["accounts:create", "accounts:delete", "...", "vehicles:update"]
  },
  "error": null
}
```

**Erreurs** (valables pour toutes les routes protégées)
- **401** `"En-tête Authorization manquant ou invalide."` (pas de token)
- **401** `"Token invalide ou expiré."`
- **401** `"Compte désactivé ou introuvable."` (token valide, mais compte désactivé ou supprimé)

### `POST /auth/logout`

**200** `{ "message": "Déconnexion réussie." }`

Le JWT est sans état : la déconnexion consiste, côté client, à supprimer le token.

### `PATCH /auth/me`

Mon profil : chaque utilisateur connecté, quel que soit son rôle, modifie **son propre nom**. Le
rôle, le statut, la délégation et l'e-mail ne se modifient pas ici (réservés à l'admin) : envoyés,
ils sont ignorés. Changement journalisé (`user.profile_update`, avant/après).

| Champ | Type | Règle |
|---|---|---|
| `full_name` | string | requis, 2 à 255 caractères (espaces de début et de fin retirés) |

**200** : le compte, avec ses `permissions` (même forme que `GET /auth/me`).

**Erreurs** : **400** `"Le nom complet est requis."` ; **401** sans session valide.

### `POST /auth/change-password`

Ouverte à tout compte connecté, y compris avec un mot de passe temporaire. Lève l'obligation de
changer de mot de passe (`must_change_password` repasse à `false`).

| Champ | Type | Règle |
|---|---|---|
| `current_password` | string | requis |
| `new_password` | string | requis, 12 caractères minimum, 72 octets maximum, différent de l'actuel |

**200** `{ "message": "Mot de passe modifié." }`

**Erreurs**
- **400** `"Le mot de passe actuel est incorrect."`
- **400** `"Le nouveau mot de passe doit être différent de l'actuel."`, `"Le nouveau mot de passe doit contenir au moins 12 caractères."`, `"Le nouveau mot de passe ne doit pas dépasser 72 octets."`

### Mot de passe temporaire

Un compte créé ou réinitialisé par un admin a `must_change_password: true`. Il peut se connecter,
mais **toute route protégée répond 403** `"Vous devez changer votre mot de passe avant de continuer."`
tant qu'il n'a pas appelé `POST /auth/change-password`. Seules `GET /auth/me`, `POST /auth/logout`
et `POST /auth/change-password` restent accessibles.

## Comptes utilisateurs

Il n'y a pas d'inscription publique : seul un admin crée les comptes. Un compte ne se supprime pas,
il se **désactive** (`is_active: false`), pour garder l'historique. Les e-mails sont enregistrés en
minuscules ; la connexion ignore la casse.

Un compte renvoyé par l'API a cette forme (jamais de `password_hash`) :

```json
{
  "id": 7,
  "email": "lecteur@example.com",
  "full_name": "Test Exemple",
  "role": "viewer",
  "is_active": true,
  "can_import": false,
  "must_change_password": true,
  "created_at": "2026-10-11T08:00:00.000Z",
  "updated_at": "2026-10-11T08:00:00.000Z"
}
```

### `GET /users`

Rôles : `admin`, `supervisor`. Filtres facultatifs : `role`, `is_active` (`true` ou `false`),
`must_change_password` (`true` : mot de passe temporaire à changer), `search` (nom ou adresse
e-mail, casse ignorée, 100 caractères au plus), `page`, `limit` (10 par défaut, 100 au plus).
Tri par nom.

**200** `{ "users": [ … ], "pagination": { "page": 1, "limit": 10, "total": 7, "totalPages": 1 } }`

### `GET /users/stats`

Rôles : `admin`, `supervisor`. Indicateurs de la page Comptes, sur tous les comptes :

```json
{ "total": 5, "active": 3, "inactive": 2, "temporary_password": 0, "import_delegated": 1,
  "by_role": { "admin": 2, "supervisor": 1, "operator": 1, "viewer": 1 } }
```

Chaque rôle figure, même à zéro.

### `GET /users/:id`

Rôles : `admin`, `supervisor`. **404** `"Utilisateur introuvable."`

### `POST /users`

Rôle : `admin`. Le compte devra changer son mot de passe à la première connexion.

| Champ | Type | Règle |
|---|---|---|
| `full_name` | string | requis, 2 à 255 caractères |
| `email` | string | requis, adresse valide, unique (casse ignorée) |
| `role` | string | requis : `admin`, `supervisor`, `operator` ou `viewer` |
| `can_import` | booléen | facultatif ; `true` seulement pour un `supervisor` |
| `temporary_password` | string | requis, 12 caractères minimum, 72 octets maximum |

Le mot de passe temporaire est choisi par l'admin et transmis par lui à l'utilisateur ; l'API ne le
renvoie jamais.

**201** : le compte créé, avec `"must_change_password": true`.

**Erreurs**
- **400** : validation, ou `"La délégation de l'import Excel est réservée aux supervisors."`
- **409** `"Cet email est déjà utilisé."`

### `PATCH /users/:id`

Rôle : `admin`. Champs facultatifs, au moins un : `full_name`, `role`, `can_import`, `is_active`.
L'e-mail et le mot de passe ne se modifient pas par cette route.

La modification s'applique **immédiatement** : le compte concerné voit ses nouveaux droits (ou est
déconnecté, s'il est désactivé) dès sa requête suivante. Un `supervisor` qui change de rôle perd
la délégation de l'import.

**200** : le compte modifié.

**Erreurs**
- **400** : modification vide (`"Indiquez au moins un champ à modifier."`), délégation à un autre rôle que `supervisor`.
- **404** `"Utilisateur introuvable."`
- **409** `"Vous ne pouvez pas désactiver votre propre compte."`, `"Vous ne pouvez pas modifier votre propre rôle."`
- **409** `"Impossible : c'est le dernier administrateur actif."` : la plateforme garde toujours au moins un admin actif (vérifié sous verrou, même si deux admins agissent en même temps).

### `POST /users/:id/reset-password`

Rôle : `admin`. Pour un utilisateur qui a oublié son mot de passe.

| Champ | Type | Règle |
|---|---|---|
| `temporary_password` | string | requis, 12 caractères minimum, 72 octets maximum |

**200** : le compte, avec `"must_change_password": true`. **404** si le compte n'existe pas.

## Bookings

Un booking (réservation portuaire) regroupe des conteneurs. Son **statut est calculé**, jamais saisi :

| Statut | Règle |
|---|---|
| `cloture` | au moins un conteneur, tous traités, et autant que prévu (restants = 0) |
| `retard` | des conteneurs restent à enlever et `end_date` est dépassée (date du jour à Douala) |
| `en_cours` | tous les autres cas, dont un booking vide sans quantité prévue |

**Quantités.** `planned_quantity` est le nombre de conteneurs **prévus** (QTE_BK), saisi à la
création. Les **rattachés** sont les conteneurs enregistrés sur le booking, les **enlevés** ceux qui
sont traités. Restants = max(prévus, rattachés) − enlevés. Un booking ancien ou importé sans
`planned_quantity` garde l'ancienne règle (prévus = rattachés). Plus de rattachés que de prévus est
signalé (`alerts.is_over_planned`), jamais corrigé en détachant des conteneurs.

Chaque booking renvoyé par la liste et la fiche porte aussi `planned_quantity`, `created_by` (auteur,
`null` pour un import), `attached_count` (rattachés) et `days_past_end` (jours écoulés depuis
`end_date` à Douala, 0 si elle n'est pas dépassée ou absente).

Une suppression est **logique** : `deleted_at` est renseigné et le booking disparaît des listes et
des stats. Son numéro reste réservé.

### `GET /bookings`

Paramètres de query, tous facultatifs :

| Paramètre | Règle |
|---|---|
| `status` | `en_cours`, `cloture` ou `retard` |
| `shipping_company` | égalité exacte |
| `client_id` | entier positif |
| `search` | contenu dans le numéro de booking, la compagnie **ou le nom du client** (sans tenir compte de la casse ; `%` et `_` sont cherchés tels quels) |
| `page`, `limit` | voir [Pagination](#pagination) |

Les bookings les plus récents sont renvoyés en premier. Chaque booking est accompagné du nom et du
code de son client (`client_name`, `client_code`) : inutile de charger la liste des clients pour les afficher.

```bash
curl "http://localhost:5000/api/bookings?status=retard&page=1&limit=20" -H "Authorization: Bearer <token>"
```

**200**

```json
{
  "success": true,
  "data": {
    "bookings": [
      {
        "id": 199,
        "booking_number": "BK9900001",
        "shipping_company": "MAERSK",
        "client_id": 90,
        "start_date": "2026-10-01",
        "end_date": "2026-10-15",
        "created_at": "2026-10-09T08:00:00.000Z",
        "updated_at": "2026-10-09T08:00:00.000Z",
        "deleted_at": null,
        "status": "retard",
        "client_name": "PULLMAN TRANSIT",
        "client_code": "CLI0090"
      }
    ],
    "pagination": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 }
  },
  "error": null
}
```

**Erreur 400** : `"status doit être l'une des valeurs suivantes : en_cours, cloture, retard."`

### `GET /bookings/shipping-companies`

Liste triée des compagnies maritimes des bookings actifs, sans doublon. Elle sert aux filtres.

**200**

```json
{ "success": true, "data": ["CMA CGM", "MAERSK", "MSC"], "error": null }
```

### `GET /bookings/stats`

Indicateurs de la liste (cartes de filtrage) : bookings actifs par statut calculé, sur le même
périmètre que `GET /bookings` sans filtre. Chaque statut figure, même à zéro.

**200**

```json
{
  "success": true,
  "data": {
    "total": 114,
    "by_status": { "en_cours": 47, "retard": 44, "cloture": 23 },
    "remaining_containers": 323,
    "late_containers": 109
  },
  "error": null
}
```

`remaining_containers` : conteneurs non traités de tous les bookings actifs ;
`late_containers` : ceux des bookings en retard.

### `GET /bookings/:id`

Le booking, son statut, son client (`client_name`, `client_code`) et **tous** ses conteneurs.

**200**

```json
{
  "success": true,
  "data": {
    "id": 199,
    "booking_number": "BK9900001",
    "shipping_company": "MAERSK",
    "client_id": 90,
    "start_date": "2026-10-01",
    "end_date": "2026-10-15",
    "created_at": "2026-10-09T08:00:00.000Z",
    "updated_at": "2026-10-09T08:00:00.000Z",
    "deleted_at": null,
    "status": "en_cours",
    "containers": [
      {
        "id": 1003,
        "container_number": "TCNU0000001",
        "type": "40FT",
        "state": "PLEIN",
        "merchandise": null,
        "booking_id": 199,
        "client_id": null,
        "is_processed": false,
        "arrival_datetime": null,
        "departure_datetime": null,
        "created_by": 3,
        "created_at": "2026-10-09T08:05:00.000Z",
        "updated_at": "2026-10-09T08:05:00.000Z"
      }
    ]
  },
  "error": null
}
```

**Erreurs**
- **400** `"L'identifiant doit être un nombre."`
- **404** `"Réservation introuvable."`, aussi pour un booking supprimé.

### `GET /bookings/:id/stats`

Quantités par type de conteneur. Les quatre types (40HC, 40FT, 20FT, 10FT, dans cet ordre) sont toujours présents, même à 0 :

- par type, `qte_bk` : conteneurs **rattachés** de ce type ; `qte_enl` : enlevés (traités) ;
  `solde` : à enlever ;
- au total, `qte_bk` est la quantité **prévue** (`planned_quantity`, à défaut les rattachés),
  `attached` les rattachés, et `solde` = max(prévus, rattachés) − enlevés.

**200**

```json
{
  "success": true,
  "data": {
    "booking": {
      "id": 199,
      "booking_number": "BK9900001",
      "shipping_company": "MAERSK",
      "client": { "id": 90, "name": "CLIENT ALPHA" },
      "start_date": "2026-10-01",
      "end_date": "2026-10-15",
      "status": "en_cours",
      "planned_quantity": 8,
      "created_by": 3,
      "days_past_end": 0,
      "days_late": 0
    },
    "details": [
      { "type": "40HC", "qte_bk": 0, "qte_enl": 0, "solde": 0, "pct": 0 },
      { "type": "40FT", "qte_bk": 4, "qte_enl": 3, "solde": 1, "pct": 75 },
      { "type": "20FT", "qte_bk": 3, "qte_enl": 3, "solde": 0, "pct": 100 },
      { "type": "10FT", "qte_bk": 0, "qte_enl": 0, "solde": 0, "pct": 0 }
    ],
    "total": { "qte_bk": 8, "attached": 7, "qte_enl": 6, "solde": 2, "pct": 75 },
    "alerts": { "is_late": false, "is_almost_done": false, "is_empty": false, "is_over_planned": false }
  },
  "error": null
}
```

| Champ | Règle |
|---|---|
| `pct` | enlevés / max(prévus, rattachés) × 100, arrondi ; 0 sans conteneur prévu ni rattaché |
| `client` | `null` si le booking n'a pas de client |
| `booking.days_past_end` | jours écoulés depuis `end_date` (Douala), 0 si elle n'est pas dépassée |
| `booking.days_late` | `days_past_end` si le booking est en retard, sinon 0 (un booking clôturé n'est jamais en retard) |
| `alerts.is_late` | `total.solde > 0` et `end_date` dépassée |
| `alerts.is_almost_done` | `total.solde > 0` et `total.pct >= 80` |
| `alerts.is_empty` | aucun conteneur rattaché |
| `alerts.is_over_planned` | plus de conteneurs rattachés que prévus |

**Erreurs** : **404** `"Réservation introuvable."` ; **400** pour un identifiant invalide.

### `POST /bookings`

Rôles : `admin` ou `supervisor`.

| Champ | Type | Règle |
|---|---|---|
| `booking_number` | string | **requis**, saisi par l'utilisateur (jamais attribué ni incrémenté) : 2 à 50 caractères, lettres, chiffres, `-` et `/`, mis en majuscules ; unique, bookings supprimés compris |
| `shipping_company` | string | requis, 2 à 100 caractères |
| `client_id` | entier | requis, le client doit exister |
| `start_date` | date ISO | requise |
| `end_date` | date ISO | **requise**, postérieure ou égale à `start_date` |
| `planned_quantity` | entier | **requis**, conteneurs prévus, de 1 à 9999 |
| `status`, `created_by` | | **interdits** : le statut est calculé, l'auteur est le compte connecté |

Une saisie incomplète se garde en brouillon ([`POST /drafts`](#brouillons-de-création)) : la
création, elle, exige tous ces champs.

```bash
curl -X POST http://localhost:5000/api/bookings \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"booking_number":"ZU1400003","shipping_company":"MSC","client_id":90,"start_date":"2026-10-10","end_date":"2026-10-31","planned_quantity":12}'
```

**201** : le booking créé, avec `"status": "en_cours"` (il n'a encore aucun conteneur) et son auteur
(`created_by`). Les champs sont ceux de [`GET /bookings`](#get-bookings).

Les bookings **importés** (Excel) gardent le numéro du fichier ; leur date de fin et leur quantité
prévue restent facultatives.

**Erreurs**
- **400** `"Le numéro de booking est requis."`, `"La date de fin est requise."`, `"Le nombre de conteneurs prévus est requis."`
- **400** `"Le numéro de booking ne peut contenir que des lettres, des chiffres, « - » et « / »."`
- **400** `"Le statut est calculé automatiquement à partir des conteneurs et des dates."`
- **403** `"Accès refusé : permissions insuffisantes."`
- **404** `"Le client #90 n'existe pas."`
- **409** `"Le numéro de booking "ZU1400003" est déjà utilisé."`

### `PUT /bookings/:id`

Rôles : `admin` ou `supervisor`. Mêmes champs que la création, tous facultatifs ; au moins un champ
(`"Aucune modification fournie."` sinon). Les textes sont débarrassés de leurs espaces de bord
(« MSC » et « MSC  » ne font pas deux compagnies). Une date envoyée seule est comparée à l'autre date
enregistrée : la fin ne peut jamais précéder le début. La date de fin ne peut pas être effacée
(`"La date de fin est requise."`). Le numéro reste corrigeable (erreur de saisie), unicité vérifiée.

Le journal d'audit garde l'**ancienne valeur** de chaque champ modifié et l'auteur du booking : quand
un autre compte modifie le booking, son auteur reçoit une notification `booking_modifie`
(champ, ancienne → nouvelle valeur, auteur, date ; plusieurs modifications du même booking
regroupées).

**200** : le booking modifié, avec son statut recalculé et son client (`client_name`, `client_code`).
Une nouvelle `end_date` peut le faire passer en `retard`.

**Erreurs** : 400 (dont `"La date de fin doit être postérieure ou égale à la date de début."`), 403,
404 (booking ou client introuvable), 409 (numéro déjà utilisé par un autre booking).

### `DELETE /bookings/:id`

Rôle : `admin`. C'est une suppression logique.

**204** sans corps.

**Erreurs**
- **409** `"Impossible de supprimer cette réservation : 7 conteneur(s) non traité(s)."`
- **404** `"Réservation introuvable."`, aussi si le booking est déjà supprimé.
- **403**

## Brouillons de création

« Continuer plus tard » : la saisie d'un formulaire de création, gardée en base pour son auteur et
retrouvée après une déconnexion ou sur un autre appareil. Aucune règle métier n'y est vérifiée ; la
fiche n'existe qu'une fois créée par sa propre route, et l'écran supprime alors le brouillon.

Toutes les routes exigent un utilisateur connecté. Chacun ne voit et ne modifie **que ses
brouillons** (un brouillon d'un autre compte répond 404), et seulement pour les formulaires qu'il a le
droit d'utiliser :

| `resource` | Permission exigée |
|---|---|
| `bookings` | `bookings:create` |
| `containers` | `containers:create` |
| `clients` | `clients:create` |
| `vehicles` | `vehicles:create` |
| `drivers` | `drivers:create` |
| `fuel` | `fuel:create` |

### `GET /drafts`

Query : `resource` (facultatif, une des valeurs ci-dessus). Sans `resource`, les brouillons de tous
les formulaires autorisés. Les plus récents d'abord, **sans** leur saisie.

**200**

```json
{
  "success": true,
  "data": [
    { "id": 12, "resource": "bookings", "label": "ZU1400003 · MAERSK", "created_at": "2026-10-16T09:40:00.000Z", "updated_at": "2026-10-16T09:42:00.000Z" }
  ],
  "error": null
}
```

**Erreurs** : **400** `"Formulaire inconnu."` ; **403** formulaire non autorisé.

### `GET /drafts/:id`

Le brouillon avec sa saisie (`data`). **404** `"Brouillon introuvable."` (inexistant ou d'un autre
compte) ; **403** si le compte ne peut plus utiliser ce formulaire.

### `POST /drafts`

| Champ | Type | Règle |
|---|---|---|
| `resource` | string | requis, une des valeurs ci-dessus |
| `label` | string | titre, 120 caractères au plus ; vide → `"Brouillon sans titre"` |
| `data` | objet | requis : au plus 60 champs (`snake_case`), valeurs texte (2000 caractères au plus), nombre, booléen ou `null` ; 64 Ko au plus |

```bash
curl -X POST http://localhost:5000/api/drafts \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"resource":"bookings","label":"ZU1400003 · MAERSK","data":{"booking_number":"ZU1400003","end_date":""}}'
```

**201** : le brouillon, saisie comprise.

**Erreurs** : **400** (`"Le contenu du brouillon est invalide."`, `"Un brouillon compte au plus 60 champs."`…) ;
**403** ; **409** `"Vous avez déjà 20 brouillons pour ce formulaire : terminez-en ou supprimez-en un avant d'en garder un autre."`

### `PUT /drafts/:id`

`label` et/ou `data` (même règles), au moins un des deux. **200** : le brouillon mis à jour.
**404** pour le brouillon d'un autre compte.

### `DELETE /drafts/:id`

**204**. Possible même sans le droit de création (ménage de ses propres données). **404** sinon.

## Clients

Un client est identifié par un **code** `CLI` + 4 chiffres. Le code est
**généré** à la création s'il n'est pas fourni : plus grand numéro existant + 1 (`CLI0052` après
`CLI0051`). Le **nom** est obligatoire et unique.

**Catégories** (`type`) :

| Valeur | Libellé | Définition |
|---|---|---|
| `intermediaire` | Intermédiaire | entreprise ou opérateur qui organise le transport pour le compte de tiers |
| `imp_exp` | IMP/EXP | importateur / exportateur : entreprise industrielle ou commerciale aux volumes importants |
| `hinterland` | Hinterland | client présentant des spécificités douanières ou opérationnelles particulières |
| `particulier` | Particulier | client individuel |

Elles remplacent les anciens types (migration `20261022000002`), sans supprimer aucun client :
`client` → `imp_exp`, `fournisseur` → `intermediaire`, `salarie` → `particulier`.

| Champ | Type | Règle |
|---|---|---|
| `code` | string | facultatif à la création (généré), 2 à 20 caractères, unique ; ne peut pas être vidé en modification |
| `name` | string | requis à la création, 2 à 255 caractères, unique **sans tenir compte de la casse** (`Sobro` = `SOBRO`) |
| `type` | string | `intermediaire`, `imp_exp`, `hinterland` ou `particulier` ; `imp_exp` par défaut à la création (l'écran fait choisir la catégorie) |
| `phone`, `phone_2` | string | saisie libre (30 caractères maximum), **enregistrée au format international E.164** (`+237699001122`) ; sans indicatif, le numéro est camerounais ; une chaîne vide est enregistrée `null` ; `phone_2` exige `phone` et doit en être un numéro différent |
| `email` | string | adresse e-mail valide |
| `country`, `region`, `city` | string | 100 caractères maximum |
| `street` | string | 255 caractères maximum |

Les champs inconnus (`id`, `created_at`…) sont ignorés.

**Téléphones.** Toutes ces saisies donnent `+237699001122` : `699001122`, `699 00 11 22`,
`699-00-11-22`, `+237 699 00 11 22`, `00237 699 00 11 22`, `237699001122`. Un numéro étranger garde
son indicatif (`+33 6 12 34 56 78` → `+33612345678`). Un numéro impossible (longueur, préfixe) est
refusé ; la base l'impose aussi (contraintes `clients_phone_e164_check`, `clients_phone_2_e164_check`).

### `GET /clients`

Paramètres de query, tous facultatifs :

| Paramètre | Règle |
|---|---|
| `type` | `intermediaire`, `imp_exp`, `hinterland` ou `particulier` |
| `search` | contenu dans le nom **ou** le code (sans tenir compte de la casse ; `%` et `_` sont cherchés tels quels) |
| `page`, `limit` | voir [Pagination](#pagination) |

Les clients sont triés par code.

```bash
curl "http://localhost:5000/api/clients?type=client&search=PULLMAN&page=1&limit=20" -H "Authorization: Bearer <token>"
```

**200**

```json
{
  "success": true,
  "data": {
    "clients": [
      {
        "id": 90,
        "code": "CLI0090",
        "name": "PULLMAN TRANSIT",
        "type": "imp_exp",
        "phone": "+237699000000",
        "phone_2": null,
        "email": null,
        "country": "Cameroun",
        "region": "Littoral",
        "city": "Douala",
        "street": null,
        "created_at": "2026-10-09T08:00:00.000Z",
        "updated_at": "2026-10-09T08:00:00.000Z"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
  },
  "error": null
}
```

**Erreur 400** : `"La catégorie doit être Intermédiaire, IMP/EXP, Hinterland ou Particulier."`

### `GET /clients/stats`

Indicateurs de la liste (cartes de filtrage) : clients par catégorie. `total` est celui de
`GET /clients` sans filtre ; chaque type figure, même à zéro.

**200**

```json
{ "success": true, "data": { "total": 52, "by_type": { "intermediaire": 15, "imp_exp": 18, "hinterland": 0, "particulier": 19 } }, "error": null }
```

### `GET /clients/:id`

Le client et ses compteurs de bookings :
- `bookings_count` : tous ses bookings, supprimés compris. Au-delà de 0, le client ne peut pas être supprimé ;
- `deleted_bookings_count` : combien sont supprimés. Ils n'apparaissent pas dans
  [`GET /bookings?client_id=:id`](#get-bookings), qui liste les bookings actifs du client.

**200** : les champs de `GET /clients`, plus `"bookings_count": 3, "deleted_bookings_count": 1`.

**Erreurs** : **404** `"Client introuvable."` ; **400** pour un identifiant invalide ou supérieur à 2147483647 (`"L'identifiant est trop grand."`, valable pour toutes les routes `/:id`).

### `POST /clients`

Rôles : `admin` ou `supervisor`.

```bash
curl -X POST http://localhost:5000/api/clients \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"name":"PULLMAN TRANSIT","phone":"699000000","city":"Douala"}'
```

**201** : le client créé, avec son code généré et sa catégorie (`"type": "imp_exp"` si elle n'est pas fournie).

**Erreurs**
- **400** : validation, par exemple `"Le nom du client est requis. L'adresse e-mail n'est pas valide."`
- **400** `"Numéro de téléphone invalide : "12". Formats acceptés : +237 699 00 11 22, 699 00 11 22 ou 00237 699 00 11 22."`
- **400** `"Le second numéro nécessite un premier numéro."`
- **403** `"Accès refusé : permissions insuffisantes."`
- **409** `"Le nom de client "PULLMAN TRANSIT" est déjà utilisé."`
- **409** `"Le code client "CLI0090" est déjà utilisé."`
- **409** `"Cette valeur existe déjà."` : deux créations simultanées ont obtenu le même code ou le même nom ; réessayer.

### `PUT /clients/:id`

Rôles : `admin` ou `supervisor`. Mêmes champs que la création, tous facultatifs ; au moins un champ.
La catégorie n'est jamais remise à sa valeur par défaut.

**200** : le client modifié.

Les numéros non envoyés gardent leur valeur : on ne peut pas vider `phone` tant que `phone_2` est renseigné.

**Erreurs** : **400** (dont `"Aucune modification fournie."` et `"Le code client ne peut pas être vide."`),
403, **404** `"Client introuvable."` (vérifié avant l'unicité), **409** (nom ou code déjà utilisé par un autre client).

### `DELETE /clients/:id`

Rôle : `admin`. La suppression est définitive.

**204** sans corps.

**Erreurs**
- **409** `"Impossible de supprimer le client "PULLMAN TRANSIT" : 3 booking(s), 2 conteneur(s), 1 vente(s) associé(s)."` : seuls les types présents sont cités ; les bookings supprimés comptent, et un conteneur compte que le client en soit l'expéditeur ou le destinataire.
- **404** `"Client introuvable."`
- **403**

## Conteneurs

| Champ | Valeurs |
|---|---|
| `type` | `40HC` (High Cube), `40FT`, `20FT`, `10FT` |
| `state` | `PLEIN`, `VIDE` |
| `category` | `standard` (par défaut), `reefer`, `open_top`, `flat_rack`, `conteneur_citerne` |
| `is_processed` | `true` une fois le conteneur traité (enlevé) |

### `GET /containers`

Paramètres de query, tous facultatifs : `type`, `state`, `category`, `booking_id`, `client_id`,
`is_processed` (`true` ou `false`), `search` (1 à 100 caractères : numéro de conteneur, marchandise
ou numéro de booking, sans tenir compte de la casse), `page`, `limit` (10 par défaut). Les conteneurs
les plus récents sont renvoyés en premier (départage par `id`, pour des pages stables).

Chaque ligne ajoute `booking_number`, `booking_deleted_at` (date de suppression du booking, sinon
`null`), `client_name` et `client_code` (expéditeur propre du conteneur, `null` sans),
`booking_client_id` et `booking_client_name` (client du booking), `consignee_name` et
`consignee_code` (client destinataire, `null` sans) et `has_movements` (`true` si le conteneur a un
historique de mouvements, même annulé : sa suppression sera refusée).

**Expéditeur et destinataire.** `client_id` est le client **expéditeur** : facultatif, par défaut
celui du booking. `consignee_client_id` est le client **destinataire**, à qui la marchandise est
destinée : facultatif, sans valeur par défaut.

`client_id` filtre sur l'**expéditeur effectif** : celui du conteneur s'il en a un, sinon celui de son
booking (un conteneur ne reçoit un expéditeur propre que s'il diffère de celui du booking).

**200**

```json
{
  "success": true,
  "data": {
    "containers": [
      {
        "id": 1018,
        "container_number": "TCNU0000002",
        "type": "20FT",
        "state": "VIDE",
        "merchandise": "CIMENT",
        "booking_id": 216,
        "client_id": 102,
        "is_processed": true,
        "arrival_datetime": "2026-10-02T07:00:00.000Z",
        "departure_datetime": "2026-10-03T09:30:00.000Z",
        "created_at": "2026-10-02T07:00:00.000Z",
        "updated_at": "2026-10-03T09:30:00.000Z",
        "booking_number": "BK0216",
        "booking_deleted_at": null,
        "client_name": "SOCIETE EXEMPLE",
        "client_code": "CLI0102"
      }
    ],
    "pagination": { "page": 1, "limit": 10, "total": 514, "totalPages": 52 }
  },
  "error": null
}
```

Pour obtenir seulement le total, utiliser `?limit=1` et lire `pagination.total`.

### `GET /containers/stats`

Indicateurs de la liste (cartes de filtrage) : conteneurs par état, sur le même périmètre que
`GET /containers` sans filtre. `pending` : conteneurs non traités. Chaque état figure, même à zéro.

**200**

```json
{ "success": true, "data": { "total": 516, "by_state": { "PLEIN": 423, "VIDE": 93 }, "pending": 323 }, "error": null }
```

### `GET /containers/:id`

Le conteneur, avec :
- `booking` : le booking avec son statut calculé et son client (`client_name`, `client_code`), sans
  la liste de ses conteneurs. Un booking supprimé reste nommé : `id`, `booking_number`,
  `shipping_company` et `deleted_at` renseigné. `null` sans booking ;
- `client` : le client expéditeur propre, ou `null` (l'expéditeur est alors celui du booking) ;
- `consignee` : le client destinataire, ou `null` ;
- `movements` : ses mouvements, du plus récent au plus ancien (voir
  [`GET /containers/:id/movements`](#get-containersidmovements)).

```json
{
  "success": true,
  "data": {
    "id": 1003,
    "container_number": "TCNU0000001",
    "type": "40FT",
    "state": "PLEIN",
    "booking_id": 199,
    "is_processed": false,
    "...": "...",
    "booking": { "id": 199, "booking_number": "BK9900001", "status": "en_cours", "client_name": "SOCIETE EXEMPLE", "deleted_at": null, "...": "..." },
    "client": null,
    "movements": []
  },
  "error": null
}
```

**Erreurs** : **404** `"Conteneur introuvable."` ; **400** pour un identifiant invalide.

### `GET /containers/:id/movements`

Du plus récent au plus ancien. Un traitement annulé reste dans l'historique (`cancelled_at`
renseigné). Chaque mouvement nomme son véhicule (`vehicle_plate`), son chauffeur (`driver_name`), son
auteur (`user_full_name`) et l'auteur de l'annulation (`cancelled_by_full_name`) ; `null` si absent.

**200**

```json
{
  "success": true,
  "data": [
    {
      "id": 195,
      "container_id": 563,
      "movement_type": "IN",
      "movement_datetime": "2026-10-03T09:30:00.000Z",
      "vehicle_id": null,
      "driver_id": null,
      "user_id": 3,
      "cancelled_at": null,
      "cancelled_by": null,
      "cancel_reason": null,
      "created_at": "2026-10-03T09:30:00.000Z",
      "vehicle_plate": null,
      "driver_name": null,
      "user_full_name": "Awa Opératrice",
      "cancelled_by_full_name": null
    }
  ],
  "error": null
}
```

**404** `"Conteneur introuvable."`

### `POST /containers`

Rôles : `admin`, `supervisor` ou `operator` (saisie terrain).

| Champ | Type | Règle |
|---|---|---|
| `container_number` | string | requis, alphanumérique, 4 à 50 caractères, unique. Normalisé : majuscules, espaces et tirets retirés (`mscu 123456-7` → `MSCU1234567`) |
| `type` | string | requis : `40HC`, `40FT`, `20FT` ou `10FT` |
| `category` | string | facultatif : `standard` (par défaut), `reefer`, `open_top`, `flat_rack` ou `conteneur_citerne` |
| `state` | string | requis : `PLEIN` ou `VIDE` |
| `booking_id` | entier | requis, booking existant et non supprimé |
| `client_id` | entier ou `null` | client **expéditeur** existant ; absent : celui du booking |
| `consignee_client_id` | entier ou `null` | client **destinataire** existant |
| `merchandise` | string ou `null` | 255 caractères maximum |
| `arrival_datetime` | date ISO ou `null` | l'écran propose la date et l'heure de l'ouverture du formulaire (Douala) |

```bash
curl -X POST http://localhost:5000/api/containers \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"container_number":"TCNU0000003","type":"40FT","state":"PLEIN","booking_id":199}'
```

**201** : le conteneur créé, avec `"is_processed": false`. Les champs sont ceux de la liste.

**Erreurs**
- **400** `"Le type doit être 40HC, 40FT, 20FT ou 10FT."`, `"L'état doit être PLEIN ou VIDE."`, `"Le numéro de conteneur doit être alphanumérique."`...
- **403**
- **404** `"Le booking #199 n'existe pas."` (booking inexistant ou supprimé)
- **404** `"Le client #12 n'existe pas."` (expéditeur), `"Le client destinataire #14 n'existe pas."`
- **409** `"Le numéro de conteneur "TCNU0000003" est déjà utilisé."`

### `PUT /containers/:id`

Rôles : `admin` ou `supervisor` sur tout conteneur ; `operator` sur **ses** conteneurs non traités.
Mêmes champs que la création, tous facultatifs, mais **au moins un** : un corps vide (ou fait
seulement de champs inconnus) est refusé. Les mêmes contrôles d'unicité et d'existence
s'appliquent. Le contrôle de propriété se fait sous verrou : un conteneur ne peut pas être traité
entre le contrôle et la modification.

**200** : le conteneur modifié.

**Erreurs**
- **403** `"Vous ne pouvez modifier que les conteneurs que vous avez créés et qui ne sont pas encore traités."`
- **400** `"Aucune modification à enregistrer."` (corps vide), et les erreurs de la création.
- 404 (conteneur, booking ou client introuvable), 409.

### `DELETE /containers/:id`

Rôle : `admin`. C'est une suppression **définitive**.

**204** sans corps.

**Erreurs**
- **409** `"Impossible de supprimer un conteneur ayant des mouvements associés."` : l'historique est conservé.
- **409** `"Impossible de supprimer un conteneur lié à une vente."`
- **404**
- **403**

### `POST /containers/:id/mark-processed`

Rôles : `admin`, `supervisor` ou `operator`, sur tout conteneur non traité. Marque le conteneur
comme traité et enregistre un mouvement `IN`, dans une seule transaction. La date du traitement est
**celle du serveur**, et l'auteur du mouvement (`user_id`) est **l'utilisateur connecté** : une date
ou un auteur envoyés par le client sont ignorés.

| Champ | Type | Règle |
|---|---|---|
| `vehicle_id` | entier ou `null` | facultatif, véhicule existant, non supprimé et **disponible** |
| `driver_id` | entier ou `null` | facultatif, chauffeur existant ; à défaut, le chauffeur affecté au véhicule |

Avec un véhicule, le traitement ouvre sa **mission** (table `vehicle_missions`) et le véhicule passe
`en_mission` ; elle se termine par [`end-mission`](#post-vehiclesidend-mission). Un véhicule ne
porte qu'**une mission à la fois** (index unique partiel en base). Un camion porteur (`PORTEUR`)
ne transporte que des conteneurs `20FT` ou `10FT`.

**200** : le conteneur, avec `"is_processed": true` et `departure_datetime` renseignée.

Les stats du booking (`QTE_ENL`, `SOLDE`, statut) en tiennent compte immédiatement.

**Erreurs**
- **409** `"Ce conteneur est déjà marqué comme traité."`, y compris si deux requêtes arrivent en même
  temps : un seul mouvement `IN` actif peut exister par conteneur (garanti aussi par la base).
- **409** `"Le véhicule TRSRLT0018 est déjà en mission : terminez-la avant de lui confier un autre conteneur."` ;
  `"Le véhicule TRSRLT0018 est en maintenance : il ne peut pas partir en mission."` ;
  `"Le camion porteur CMSRLT0001 transporte des conteneurs de 20 pieds au plus : ce conteneur est un 40FT. Choisissez un tracteur + semi-remorque."` ;
  `"SRCE0007 est une remorque seule (ancien type) : choisissez le tracteur qui la tire, ou un camion porteur."`
- **404** `"Conteneur introuvable."`, `"Le véhicule #7 n'existe pas."`, `"Le chauffeur #8 n'existe pas."`
- **403**

### `POST /containers/:id/cancel-processing`

Rôles : `admin` ou `supervisor`. Annule un traitement fait par erreur : le conteneur redevient « à
traiter » (`is_processed: false`, `departure_datetime: null`) et son mouvement `IN` est **marqué
annulé** (`cancelled_at`, `cancelled_by`, `cancel_reason`), jamais supprimé. Les stats du booking
reculent aussitôt, et le conteneur peut être traité de nouveau.

| Champ | Type | Règle |
|---|---|---|
| `reason` | string | requis, 3 à 500 caractères |

La mission née de ce traitement est annulée ; si elle était en cours, le véhicule redevient
`disponible`.

**200** : le conteneur, avec `cancelled_movement_id` (le mouvement annulé) et `freed_vehicle_id`
(le véhicule libéré, sinon `null`).

**Erreurs**
- **400** `"Le motif de l'annulation est requis."`
- **404** `"Conteneur introuvable."`
- **409** `"Ce conteneur n'est pas marqué comme traité."`
- **409** `"Impossible : le booking de ce conteneur a été supprimé."`
- **403** pour l'`operator` et le `viewer`.

## Mouvements de conteneurs

Historique **en ajout seul**, en lecture pour tous les utilisateurs connectés (`movements:read`).
Il n'existe aucune route de création, de modification ni de suppression (**404**, y compris pour
l'admin) : un mouvement `IN` naît de [`mark-processed`](#post-containersidmark-processed) et ne
change que par son annulation ([`cancel-processing`](#post-containersidcancel-processing)).

La base le garantit aussi, même en SQL direct (trigger `trg_container_movements_append_only`) :
suppression et `TRUNCATE` refusés ; aucune colonne descriptive modifiable ; une annulation est
définitive ; un mouvement est créé actif. Seules exceptions : le véhicule ou le chauffeur retiré
quand il est supprimé (clé étrangère `ON DELETE SET NULL`), et la remise à zéro des données de démo
par le seed, qui le déclare dans sa transaction. Un véhicule n'est plus supprimé physiquement
(suppression logique, `deleted_at`) : l'historique garde sa plaque.

### `GET /container-movements`

Paramètres de query, tous facultatifs : `container_id`, `movement_type` (`IN` ou `OUT`),
`is_cancelled` (`true` ou `false`), `page`, `limit` (10 par défaut, 100 au maximum). Du plus récent
au plus ancien. Chaque mouvement porte les mêmes noms que l'historique d'un conteneur
(`vehicle_plate`, `driver_name`, `user_full_name`, `cancelled_by_full_name`), plus
`container_number`.

**200** `{ "movements": [ … ], "pagination": { "page": 1, "limit": 10, "total": 194, "totalPages": 20 } }`

**400** pour un filtre invalide.

### `GET /container-movements/:id`

**200** : le mouvement, nommé comme dans la liste. **404** `"Mouvement introuvable."`

## Véhicules

| Champ | Valeurs |
|---|---|
| `plate_number` | immatriculation (du tracteur pour un tracteur + semi-remorque), enregistrée en majuscules sans espace ni tiret (`trsr lt-0018` → `TRSRLT0018`) ; 4 à 50 lettres et chiffres |
| `trailer_plate_number` | immatriculation de la semi-remorque : **obligatoire** pour `TRACTEUR_SEMI`, **interdite** pour `PORTEUR` ; même format, différente de `plate_number` |
| `type` | `TRACTEUR_SEMI` (tracteur + semi-remorque), `PORTEUR` (camion porteur, conteneurs de 20 pieds au plus) ; `REMORQUE` = ancien type, en lecture seule |
| `status` | `disponible`, `en_mission`, `maintenance` — **jamais saisi** : il suit les missions et la maintenance (création : `disponible`) |
| `brand`, `model` | texte facultatif, 100 caractères au plus |
| `year` | année de mise en circulation, de 1950 à l'année prochaine (heure de Douala), facultative |
| `mileage` | kilométrage, entier positif ou nul, facultatif |
| `driver_id` | chauffeur affecté, ou `null` ; un chauffeur conduit **un seul** véhicule actif |

**Suppression logique** : un véhicule supprimé garde sa ligne (`deleted_at`) pour que l'historique
des missions conserve sa plaque. Il disparaît de toutes les routes (404), libère son chauffeur, et sa
plaque peut être réutilisée. Une plaque (de tracteur ou de semi-remorque) n'appartient qu'à **un**
véhicule actif : les deux colonnes sont vérifiées l'une contre l'autre.

**Mission** (`vehicle_missions`) : ouverte par le traitement d'un conteneur avec ce véhicule
(`en_cours`), terminée par [`end-mission`](#post-vehiclesidend-mission) (`terminee`), annulée avec
le traitement (`annulee`). Une seule mission en cours par véhicule.

**Ancien type `REMORQUE`** : une remorque seule n'est plus créée ni affectée à une mission ; elle se
rattache au tracteur qui la tire ([`attach-to-tractor`](#post-vehiclesidattach-to-tractor)).

### `GET /vehicles`

Paramètres de query, tous facultatifs : `type` (`TRACTEUR_SEMI`, `PORTEUR` ou `REMORQUE`), `status`,
`driver_id`, `has_driver` (`true` : avec chauffeur, `false` : sans chauffeur), `search` (100
caractères au plus : plaque du tracteur ou de la semi-remorque — espaces et tirets ignorés —,
marque, modèle ou nom du chauffeur, sans tenir compte de la casse), `page`, `limit`
(10 par défaut, 100 au maximum). Les véhicules les plus récents sont renvoyés en premier
(départage par `id`, pour des pages stables).

Chaque ligne ajoute `driver` (`id`, `first_name`, `last_name`, `full_name`, `phone` au format
E.164, jamais tronqué ; `null` sans chauffeur), `missions_count` (missions non annulées),
`last_mission_at`, `open_mission_id` (la mission en cours, sinon `null`), `has_movements` et
`has_fuel_transactions` (`true` : la suppression sera refusée).

**200**

```json
{
  "success": true,
  "data": {
    "vehicles": [
      {
        "id": 7,
        "plate_number": "TRSRLT0018",
        "trailer_plate_number": "SRCE0122",
        "type": "TRACTEUR_SEMI",
        "status": "disponible",
        "brand": "Mercedes",
        "model": "Actros",
        "year": 2019,
        "mileage": 250000,
        "driver_id": 12,
        "created_at": "2026-02-01T08:00:00.000Z",
        "updated_at": "2026-10-01T08:00:00.000Z",
        "deleted_at": null,
        "driver": { "id": 12, "first_name": "Jean", "last_name": "Mbarga", "full_name": "Jean Mbarga", "phone": "+237699001122" },
        "missions_count": 3,
        "last_mission_at": "2026-10-01T08:00:00.000Z",
        "open_mission_id": null,
        "has_movements": true,
        "has_fuel_transactions": false
      }
    ],
    "pagination": { "page": 1, "limit": 10, "total": 37, "totalPages": 4 }
  },
  "error": null
}
```

**Erreurs** : **400** filtre invalide (`"Le statut doit être disponible, en_mission ou maintenance."`).

### `GET /vehicles/stats`

Indicateurs des véhicules actifs, calculés à la demande.

```json
{
  "success": true,
  "data": {
    "total": 37,
    "by_type": { "TRACTEUR_SEMI": 22, "PORTEUR": 7, "REMORQUE": 8 },
    "by_status": { "disponible": 22, "en_mission": 7, "maintenance": 8 },
    "available": 22,
    "in_mission": 7,
    "in_maintenance": 8,
    "with_driver": 20,
    "without_driver": 17,
    "top_vehicles": [
      { "id": 7, "plate_number": "TRSRLT0018", "type": "TRACTEUR_SEMI", "status": "disponible", "missions_count": 9, "last_mission_at": "2026-10-01T08:00:00.000Z" }
    ]
  },
  "error": null
}
```

`top_vehicles` : les 5 véhicules ayant le plus de missions (puis par plaque), sans ceux qui n'en
ont aucune. Chaque statut et les types `TRACTEUR_SEMI` et `PORTEUR` figurent, même à zéro ;
`REMORQUE` seulement s'il reste d'anciennes remorques.

### `GET /vehicles/:id`

Le véhicule (mêmes champs qu'une ligne de la liste), avec un `driver` complété de
`permit_number`, `permit_category` et `permit_expiry`, et `recent_missions` : ses 5 dernières
missions (même format que [`GET /vehicles/:id/missions`](#get-vehiclesidmissions)).

**Erreurs** : **404** `"Véhicule introuvable."` (inexistant ou supprimé) ; **400** identifiant invalide.

### `GET /vehicles/:id/missions`

Missions du véhicule, annulées comprises. Query : `order` (`desc` par défaut : les plus récentes
d'abord ; `asc` : ordre chronologique), `page`, `limit` (10 par défaut).

```json
{
  "success": true,
  "data": {
    "missions": [
      {
        "id": 40,
        "status": "terminee",
        "started_at": "2026-10-01T08:00:00.000Z",
        "ended_at": "2026-10-01T15:30:00.000Z",
        "cancelled_at": null,
        "cancel_reason": null,
        "container": { "id": 5, "container_number": "MSCU1234567", "type": "40HC", "state": "PLEIN" },
        "booking": { "id": 3, "booking_number": "ZU1400003", "is_deleted": false },
        "client": { "id": 9, "name": "TRANSIT SARL" },
        "driver": { "id": 12, "full_name": "Jean Mbarga" },
        "recorded_by": "Awa Ndiaye",
        "ended_by": "Paul Etoa"
      }
    ],
    "pagination": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 }
  },
  "error": null
}
```

`status` : `en_cours`, `terminee` ou `annulee` (l'annulation prime). `client` : client **effectif**
(celui du conteneur, sinon celui du booking). `recorded_by` : qui a traité le conteneur (ouverture
de la mission) ; `ended_by` : qui l'a terminée. `cancel_reason` : motif de l'annulation du traitement.
Les missions d'avant le suivi (traitements historiques) sont terminées à leur date de traitement.

### `POST /vehicles`

Rôles : `admin`, `supervisor`. Corps : `plate_number` et `type` obligatoires ;
`trailer_plate_number` obligatoire pour `TRACTEUR_SEMI` ; `brand`, `model`, `year`, `mileage`,
`driver_id` facultatifs. Les autres champs sont ignorés ; `status` est refusé. Le véhicule est créé
`disponible`.

**201** : le véhicule créé. Journal d'audit : `vehicle.create`.

**Erreurs**
- **400** données invalides, tous les messages à la suite
  (`"L'immatriculation doit contenir au moins 4 lettres ou chiffres. Le type de véhicule est requis."`) ;
  `"Le statut ne se saisit pas : il change par les missions et la maintenance du véhicule."` ;
  `"L'immatriculation de la semi-remorque est obligatoire pour un tracteur + semi-remorque."` ;
  `"Un camion porteur n'a qu'une immatriculation : retirez celle de la semi-remorque."` ;
  `"Les immatriculations du tracteur et de la semi-remorque doivent être différentes."`
- **404** `"Le chauffeur #12 n'existe pas."`
- **409** `"L'immatriculation « TRSRLT0018 » est déjà utilisée par un autre véhicule."` ;
  `"L'immatriculation de semi-remorque « SRCE0122 » est déjà utilisée par un autre véhicule."` ;
  `"Jean Mbarga conduit déjà le véhicule CMSRLT0001. Retirez-le de ce véhicule avant de l'affecter ici."`
  — y compris si deux requêtes arrivent en même temps (index uniques en base).

### `PUT /vehicles/:id`

Rôles : `admin`, `supervisor`. Modification partielle : seuls les champs envoyés sont écrits
(`"Aucune modification à enregistrer."` pour un corps vide). L'unicité de la plaque n'est vérifiée
que si elle change ; les règles du type s'appliquent à l'état obtenu (passer en `PORTEUR` impose
`trailer_plate_number: null`). Le statut ne change pas ici (**400**, voir plus haut). Le chauffeur ne change **pas** ici : un `driver_id` différent répond **400**
`"Pour changer de chauffeur, utilisez « Affecter un chauffeur » : chaque changement est tracé."`

**200** : le véhicule. Journal d'audit : `vehicle.update`. **404** `"Véhicule introuvable."`

### `DELETE /vehicles/:id`

Rôle : `admin`. Suppression logique (voir plus haut) ; le chauffeur est libéré.

**204**. Journal d'audit : `vehicle.delete` (plaque, chauffeur libéré).

**Erreurs**
- **409** `"Ce véhicule est en mission : terminez la mission avant de le supprimer."`
- **409** `"Impossible de supprimer ce véhicule : il figure dans 3 mouvement(s) de conteneur, dont l'historique doit être conservé."`
- **409** `"Impossible de supprimer ce véhicule : il a 2 transaction(s) de carburant enregistrée(s)."`
- **404** `"Véhicule introuvable."`

### `POST /vehicles/:id/assign-driver`

Rôles : `admin`, `supervisor` (`vehicles:assign`). Corps : `driver_id` (obligatoire), `reason`
(note facultative, 500 caractères au plus, gardée au journal). Le chauffeur déjà présent sur le
véhicule est remplacé. Transaction : véhicule et chauffeur verrouillés, puis affectation et entrée
d'audit enregistrées ensemble.

**200** : le véhicule, avec `driver` et `previous_driver_id`. Journal d'audit :
`vehicle.assign_driver` (qui, quand, chauffeur, chauffeur précédent, note).

**Erreurs**
- **400** `"Le chauffeur est requis."`
- **404** `"Véhicule introuvable."`, `"Le chauffeur #12 n'existe pas."`
- **409** `"Jean Mbarga est déjà affecté à ce véhicule."` ; `"Jean Mbarga conduit déjà le véhicule CMSRLT0001. …"` ;
  `"Une remorque seule (ancien type) ne reçoit pas de chauffeur : rattachez-la au tracteur qui la tire."` ;
  `"Ce véhicule est en mission : son chauffeur ne peut pas être remplacé avant la fin de la mission."`

### `POST /vehicles/:id/unassign-driver`

Rôles : `admin`, `supervisor` (`vehicles:assign`). Corps facultatif : `reason`.

**200** : le véhicule sans chauffeur, avec `previous_driver_id` et `previous_driver`. Journal
d'audit : `vehicle.unassign_driver`.

**Erreurs**
- **404** `"Véhicule introuvable."`
- **409** `"Aucun chauffeur n'est affecté à ce véhicule."` ;
  `"Ce véhicule est en mission : son chauffeur ne peut pas être retiré avant la fin de la mission."`

### `POST /vehicles/:id/end-mission`

Rôles : `admin`, `supervisor`, `operator` (`vehicles:end_mission`). Corps facultatif : `mission_id`
(la mission que l'écran affichait : refus si une autre est en cours), `reason` (note, 500 caractères
au plus). Transaction, véhicule verrouillé : la mission reçoit sa date de fin (`ended_at`, heure du
serveur) et son auteur (`ended_by`), et le véhicule redevient `disponible`.

**200** `{ "vehicle": { … "status": "disponible" }, "mission": { "id": 40, "ended_at": "…", "ended_by": 3, … } }`
(`mission` vaut `null` pour un véhicule passé « en mission » avant le suivi des missions). Journal
d'audit : `vehicle.end_mission`.

**Erreurs**
- **404** `"Véhicule introuvable."`
- **409** `"Ce véhicule n'est pas en mission."` ; `"Cette mission n'est plus en cours : actualisez la page."`
- **403** pour le `viewer`.

### `POST /vehicles/:id/maintenance`

Rôles : `admin`, `supervisor` (`vehicles:update`). Corps facultatif : `reason`. Le véhicule
`disponible` passe `maintenance`.

**200** : le véhicule. Journal d'audit : `vehicle.maintenance_start`.

**Erreurs** : **409** `"Ce véhicule est déjà en maintenance."` ;
`"Ce véhicule est en mission : terminez la mission avant de le mettre en maintenance."` ; **404**.

### `POST /vehicles/:id/end-maintenance`

Rôles : `admin`, `supervisor` (`vehicles:update`). Corps facultatif : `reason`. Fin de maintenance
confirmée : le véhicule redevient `disponible`.

**200** : le véhicule. Journal d'audit : `vehicle.maintenance_end`.

**Erreurs** : **409** `"Ce véhicule n'est pas en maintenance."` ; **404**.

### `POST /vehicles/:id/attach-to-tractor`

Rôles : `admin`, `supervisor` (`vehicles:update`). Pour une ancienne remorque (`REMORQUE`). Corps :
`tractor_id` (obligatoire), `reason` (facultatif). Sa plaque devient la semi-remorque du tracteur,
puis la remorque est archivée (suppression logique, chauffeur libéré) : rien n'est effacé.

**200** `{ "tractor": { … "trailer_plate_number": "SRCE0007" }, "trailer": { … }, "previous_driver_id": 12 }`.
Journal d'audit : `vehicle.attach_trailer`.

**Erreurs**
- **400** `"Le tracteur est requis."`
- **404** `"Véhicule introuvable."` (la remorque) ; `"Le tracteur #4 n'existe pas."`
- **409** `"Seule une remorque (ancien type) peut être rattachée à un tracteur."` ;
  `"TRSRLT0004 n'est pas un tracteur + semi-remorque : choisissez un tracteur."` ;
  `"Le tracteur TRSRLT0004 a déjà une semi-remorque (SRCE0122)."` ;
  `"Cette remorque est marquée en mission : terminez la mission avant de la rattacher."`

## Chauffeurs

| Champ | Valeurs |
|---|---|
| `first_name`, `last_name` | obligatoires, 2 à 100 caractères (espaces superflus retirés) |
| `phone` | facultatif ; enregistré au format E.164 (`+237699001122`), une saisie illisible répond **400**, jamais tronqué |
| `email` | facultatif, 255 caractères au plus |
| `permit_number` | **obligatoire à la création** ; enregistré en majuscules sans espace (`cm-pl 000001` → `CM-PL000001`) ; 3 à 50 caractères : lettres, chiffres, `/` ou `-` ; **unique** parmi les chauffeurs non supprimés (**409**) |
| `permit_category` | **obligatoire à la création** : `A`, `B`, `C`, `D` ou `E` (minuscule acceptée) |
| `permit_expiry` | **obligatoire à la création** ; date `AAAA-MM-JJ` qui existe au calendrier, **pas déjà échue** (jour de Douala) et dans les 20 ans |
| `status` | `actif` (par défaut) ou `inactif` : un chauffeur inactif ne reçoit plus de véhicule |

Un permis se remplace mais ne s'efface pas : un chauffeur resté sans permis (données anciennes) reste
modifiable, et la date d'un permis déjà échu n'est contrôlée que si on la change (corriger un nom
n'est pas bloqué).

**État du permis** (calculé à la date du jour à Douala, ajouté à chaque chauffeur renvoyé) :
`permit_status` = `none` (pas de date), `expired` (échu), `expiring` (échéance dans **30 jours** au plus,
aujourd'hui compris : à renouveler), `valid` ; `permit_days_left` = jours restants (négatif si échu).
Les réponses de création et de modification portent aussi cet état : l'écran peut avertir qu'un permis
expire bientôt.

**Suppression logique** : un chauffeur supprimé garde sa ligne (`deleted_at`) pour que l'historique des
missions conserve son nom. Il disparaît de toutes les routes (404) et son numéro de permis peut être réutilisé.
Une **mission** est un mouvement de conteneur non annulé (`container_movements.driver_id`).

### `GET /drivers`

Tous les rôles. **Sans paramètre**, renvoie **tous** les chauffeurs en tableau (sélecteur d'affectation),
triés par nom, chacun avec son véhicule actif (`vehicle_id`, `vehicle_plate`, `null` s'il est libre).
**Dès qu'un paramètre est donné**, la liste est paginée (10 lignes par défaut, 100 au plus) :

| Paramètre | Rôle |
|---|---|
| `status` | `actif` ou `inactif` |
| `permit_category` | `A` à `E` |
| `permit_status` | `expired`, `expiring`, `valid` ou `none` |
| `has_vehicle` | `true` : avec véhicule ; `false` : sans |
| `search` | prénom, nom (ou « prénom nom »), e-mail, numéro de permis, chiffres du téléphone |
| `page`, `limit` | pagination |

**200** : `{ "drivers": [...], "pagination": { "page", "limit", "total", "totalPages" } }`. Chaque chauffeur :
champs de la table, `full_name`, `permit_status`, `permit_days_left`, `vehicle` (`{ id, plate_number, type, status }`
ou `null`), `missions_count`. Tri par nom, prénom puis `id` (une page ne répète ni ne saute jamais une ligne).
**400** pour un filtre invalide.

### `GET /drivers/stats`

KPI en temps réel. Les permis expirés et expirant bientôt ne concernent que les chauffeurs **actifs**.

```json
{ "total": 30, "active": 27, "inactive": 3, "expired_permits": 2, "expiring_permits": 4,
  "without_permit": 1, "with_vehicle": 20, "without_vehicle": 10,
  "by_category": { "A": 0, "B": 7, "C": 9, "D": 10, "E": 2, "none": 2 },
  "expiring_days": 30, "as_of": "2026-10-14" }
```

### `GET /drivers/expiring-permits`

Alertes : chauffeurs **actifs** dont le permis expire dans `days` jours (1 à 365, **30** par défaut),
aujourd'hui compris, du plus proche au plus lointain. **200** : `{ "drivers": [...], "count": 4, "days": 30 }`.
**400** `"Le délai doit être un nombre entier de jours compris entre 1 et 365."`

### `GET /drivers/expired-permits`

Chauffeurs **actifs** dont le permis est échu, le plus ancien d'abord. **200** : `{ "drivers": [...], "count": 2 }`.

### `GET /drivers/:id`

Le chauffeur avec ses compteurs (`missions_count`, `last_mission_at`, `has_movements`), son `vehicle` actuel et
ses 5 dernières missions (`recent_missions` : mouvement, conteneur, booking, client, véhicule, auteur).
**404** `"Chauffeur introuvable."`

### `GET /drivers/:id/missions`

Historique paginé (`page`, `limit`) des missions du chauffeur, les plus récentes d'abord, annulées comprises
(`is_cancelled`). **200** : `{ "missions": [...], "pagination": {...} }`. **404** si le chauffeur n'existe pas.

### `POST /drivers`

Rôles : `admin`, `supervisor`. Corps : `first_name`, `last_name`, `permit_number`, `permit_category`,
`permit_expiry` (obligatoires) ; `phone`, `email`, `status` (facultatifs). **201** : le chauffeur, avec
`permit_status` (prévenir l'utilisateur si `expiring`). Journal d'audit : `driver.create`.

**Erreurs**
- **400** `"Le prénom est requis."`, `"Catégorie de permis invalide : « F ». Valeurs acceptées : A, B, C, D, E."`,
  `"Ce permis est déjà expiré (le 13/10/2026) : …"`, `"Date d'expiration invalide : … Format attendu : AAAA-MM-JJ …"`
- **409** `"Le numéro de permis « CM-PL-000001 » est déjà attribué à Paul Essomba."`

### `PUT /drivers/:id`

Rôles : `admin`, `supervisor`. Modification **partielle** (au moins un champ ; **400** `"Aucune modification à
enregistrer."`). Seuls les champs réellement changés sont écrits. Passer à `inactif` un chauffeur qui conduit un
véhicule est refusé (**409**). Journal d'audit : `driver.update`.

### `DELETE /drivers/:id`

Rôle : `admin`. Suppression logique. **204**. Journal d'audit : `driver.delete`.

**Erreurs**
- **409** `"Impossible de supprimer Jean Mbarga : il conduit le véhicule TRSRLT0018. Retirez-le d'abord de ce véhicule."`
- **409** `"Impossible de supprimer Jean Mbarga : il figure dans 3 mouvement(s) de conteneur, dont l'historique doit être conservé."` (annulés compris)
- **404** `"Chauffeur introuvable."`

### `POST /drivers/:id/assign-vehicle`

Rôles : `admin`, `supervisor` (`drivers:assign`). Corps : `vehicle_id` (obligatoire), `reason` (note facultative,
500 caractères au plus, gardée au journal). Transaction : véhicule puis chauffeur verrouillés, affectation et
entrée d'audit enregistrées ensemble (deux affectations simultanées passent l'une après l'autre).

**200** : le chauffeur avec son `vehicle`. Journal d'audit : `driver.assign_vehicle` (qui, quand, chauffeur,
véhicule, note).

**Erreurs**
- **400** `"Le véhicule est requis."`
- **404** `"Chauffeur introuvable."`, `"Le véhicule #7 n'existe pas."`
- **409** `"Jean Mbarga est inactif : réactivez-le avant de lui affecter un véhicule."` ;
  `"Jean Mbarga est déjà affecté au véhicule TRSRLT0018."` ;
  `"Le véhicule TRSRLT0018 est déjà conduit par Paul Essomba. …"` ;
  `"Jean Mbarga conduit déjà le véhicule CMSRLT0001. …"` ;
  `"Une remorque seule (ancien type) ne reçoit pas de chauffeur : rattachez-la au tracteur qui la tire."`

### `POST /drivers/:id/unassign-vehicle`

Rôles : `admin`, `supervisor` (`drivers:assign`). Corps facultatif : `reason`. **200** : le chauffeur avec
`vehicle: null` et `previous_vehicle`. Journal d'audit : `driver.unassign_vehicle`.

**Erreurs**
- **404** `"Chauffeur introuvable."`
- **409** `"Jean Mbarga n'a aucun véhicule affecté."` ;
  `"Le véhicule TRSRLT0018 est en mission : son chauffeur ne peut pas être retiré avant la fin de la mission."`

L'affectation par le véhicule (`POST /vehicles/:id/assign-driver`) reste disponible ; les deux écrans
produisent le même résultat en base. Un chauffeur supprimé ou inactif est refusé aux deux endroits.

## Carburant

Ravitaillements de la flotte : saisie, coûts calculés, KPIs de consommation et détection d'anomalies.
Une transaction supprimée l'est **logiquement** : elle disparaît des listes, des KPIs et des contrôles,
mais sa ligne reste (une dépense ne s'efface jamais).

**Transaction** (liste, fiche, création, modification) :

```json
{
  "id": 31,
  "vehicle_id": 7,
  "quantity_liters": 120,
  "amount": 99600,
  "mileage": 152300,
  "station": "Total Bonabéri",
  "transaction_date": "2026-10-12",
  "created_at": "2026-10-12T09:00:00.000Z",
  "updated_at": "2026-10-12T09:00:00.000Z",
  "created_by": 2,
  "previous_mileage": 151900,
  "distance_km": 400,
  "cost_per_liter": 830,
  "cost_per_km": 249,
  "consumption_l_per_100km": 30,
  "vehicle": { "id": 7, "plate_number": "TRSRLT0018", "type": "TRACTEUR_SEMI", "brand": "Mercedes", "model": "Actros", "is_deleted": false },
  "recorded_by": "Awa Ndiaye",
  "anomalies": []
}
```

- **Calculs** (méthode « plein à plein », recalculés à chaque lecture) : `cost_per_liter` = montant / litres ;
  `distance_km` = kilométrage − kilométrage du plein précédent du même véhicule ; `cost_per_km` = montant /
  distance ; `consumption_l_per_100km` = litres / distance × 100. Premier plein ou distance nulle :
  `distance_km`, `cost_per_km` et `consumption_l_per_100km` valent `null`.
- **Anomalies** : `consommation_elevee` (consommation > 2 × la moyenne pondérée des autres pleins du véhicule)
  et `prix_litre_eleve` (prix du litre > 1,5 × la moyenne de la flotte sur les 90 jours précédents). Pas de
  verdict sous 3 transactions de référence. Chaque anomalie : `{ code, message, value, reference, ratio }`.
- **Confidentialité** : `anomalies` (transactions) et `anomalies_count` (KPIs) ne sont renvoyés qu'aux
  détenteurs de `fuel:anomalies` (admin, supervisor) ; pour les autres, ces champs sont **absents**.
- La fiche (`GET /fuel/:id`) ajoute `vehicle.mileage` (compteur) et `vehicle.driver` (chauffeur actuel,
  téléphone complet).

**Filtres** (liste, KPIs, anomalies) : `vehicle_id`, `station` (exacte, sans casse), `date_from`, `date_to`
(AAAA-MM-JJ, bornes incluses), `search` (station ou plaque, espaces et tirets ignorés). Pagination :
`page` (1), `limit` (10 par défaut, 100 au maximum). **400** `"La date de début ne peut pas être postérieure à la date de fin."`

### `GET /fuel`

**200** : `{ "transactions": [...], "pagination": {...} }`, plus récentes d'abord.

### `GET /fuel/stats`

KPIs sur les filtres (sans pagination), moyennes **pondérées** (Σ montants / Σ litres…) :
`{ "count", "total_liters", "total_amount", "total_distance_km", "cost_per_liter_avg", "cost_per_km_avg",
"consumption_l_per_100km_avg", "anomalies_count" }`. Une moyenne sans donnée vaut `null`.

### `GET /fuel/stats/vehicle/:vehicleId`

KPIs du véhicule, `vehicle`, `last_mileage`, `last_transaction_date` et `monthly` : une ligne par mois
(`month` AAAA-MM et les mêmes KPIs) sur `months` mois (1 à 24, **12** par défaut), mois sans plein à zéro.
**404** `"Véhicule introuvable."`

### `GET /fuel/anomalies`

`admin`, `supervisor`. Transactions suspectes de la flotte (filtres et pagination ci-dessus).
**200** : `{ "transactions": [...], "pagination": {...} }`.

### `GET /fuel/stations`

Stations des transactions actives, les plus utilisées d'abord (200 au plus), regroupées sans tenir compte
de la casse et nommées par leur orthographe la plus fréquente : `{ "stations": [{ "name": "Total Bonabéri", "count": 12 }] }`.
Sert au filtre de la liste et aux suggestions du formulaire (une seule orthographe par station).

### `GET /fuel/export`

Export CSV de **toutes** les transactions filtrées (mêmes filtres que la liste, sans pagination), plus
récentes d'abord ; `suspicious=true` : transactions suspectes seulement (**403** sans `fuel:anomalies`).
Réponse `text/csv; charset=utf-8` en pièce jointe (`Content-Disposition`, exposé au frontend par CORS),
nommée d'après la période (`carburant_2026-04-01_2026-04-30.csv`, sinon la date du jour à Douala).

- Format Excel français : BOM UTF-8, séparateur `;`, virgule décimale, dates JJ/MM/AAAA.
- Colonne `Anomalies` pour admin et supervisor seulement.
- Une cellule commençant par `=`, `+`, `-` ou `@` est neutralisée (injection de formule).
- 10 000 lignes au plus : **400** `"Trop de transactions à exporter (12 345) : affinez les filtres (période, véhicule) pour en exporter 10 000 au plus."`
- Chaque export est tracé au journal d'audit (`fuel.export` : filtres, nombre de lignes).

### `GET /fuel/:id`

**404** `"Transaction de carburant introuvable."`

### `POST /fuel`

`admin`, `supervisor`, `operator`. L'auteur (`created_by`) est l'utilisateur connecté.

| Champ | Règle |
|---|---|
| `vehicle_id` | requis ; véhicule existant (**404** `"Le véhicule #7 n'existe pas."`) |
| `quantity_liters` | requis, > 0, ≤ 1 000, 2 décimales au plus |
| `amount` | requis, > 0 (FCFA), 2 décimales au plus |
| `mileage` | requis, entier ≥ 0 |
| `station` | optionnel, 100 caractères au plus (vide → `null`) |
| `transaction_date` | requis, AAAA-MM-JJ, pas dans le futur (heure de Douala) |

**201** : la transaction calculée. **409** si le kilométrage ne s'insère pas dans l'historique du véhicule
(un ticket antérieur doit se placer entre ses voisins) :
`"Kilométrage incohérent : 152 300 km est inférieur au relevé du 05/10/2026 (152 800 km). Le compteur d'un véhicule ne peut pas reculer."`
Le compteur de la fiche véhicule avance avec les pleins, sans jamais reculer.

### `PUT /fuel/:id`

`admin`, `supervisor`. Modification partielle, mêmes règles (le kilométrage est revérifié si le véhicule,
la date ou le kilométrage change). **400** `"Aucune modification à enregistrer."` ; **404**. Le journal
d'audit garde l'avant et l'après de chaque champ modifié.

### `DELETE /fuel/:id`

`admin`. Suppression logique. **204** ; **404**.

## Import Excel

### `POST /imports/excel?mode=preview|commit`

Rôle : `admin`, ou un `supervisor` à qui l'admin a délégué l'import (`can_import`).

- `preview` (par défaut) : effectue tous les contrôles, **sans écrire en base**.
- `commit` : effectue l'import réel.

L'import est idempotent : une ligne déjà présente est signalée comme `existing`, pas recréée.

- Corps : `multipart/form-data`, avec un unique fichier `.xlsx` dans le champ `file`.
- Taille : 5 Mo au maximum.
- Lignes : 100 au maximum. Au-delà, utiliser `npm run import:excel` (voir le README).

```bash
curl -X POST "http://localhost:5000/api/imports/excel?mode=preview" \
  -H "Authorization: Bearer <token>" -F "file=@bookings.xlsx"
```

**200**

```json
{
  "success": true,
  "data": {
    "file": { "name": "bookings.xlsx", "sheetName": "Feuil1", "headerRow": 3, "endRow": 42, "ignoredBelow": 0 },
    "report": {
      "dryRun": true,
      "total": 40,
      "created": { "clients": 1, "bookings": 2, "tractors": 0, "trailers": 0, "containers": 38, "movements": 30 },
      "updated": { "clients": 0 },
      "skipped": 0,
      "warnings": [],
      "errors": [{ "row": 17, "message": "Type TC invalide : \"45FT\" (attendu 40HC, 40FT, 20FT, 10FT)." }],
      "rows": [
        {
          "row": 4,
          "status": "new",
          "container_number": "TCNU0000001",
          "booking_number": "BK9900001",
          "client": "CLIENT ALPHA",
          "movement": true,
          "message": null
        }
      ]
    }
  },
  "error": null
}
```

Le champ `rows[].status` vaut `new`, `existing` ou `error`.

**Erreurs**
- **400** : `"Seuls les fichiers Excel .xlsx sont acceptés."`, `"Fichier trop volumineux (5 Mo maximum)."`, `"Aucune ligne de données sous l'en-tête."`, `"Trop de lignes (…)"`, `"Le mode doit être « preview » ou « commit »."`
- **403** : ni `admin`, ni `supervisor` avec délégation.
- **409** `"Un import est déjà en cours. Réessayez dans quelques instants."` : un seul `commit` à la fois. Les aperçus restent possibles.

## Import de fichiers (historique)

Rôles : `admin`, ou un `supervisor` avec import délégué (`imports:create`), pour **toutes** ces
routes. La page d'import accepte le fichier de suivi Excel (`.xlsx`, même lecture que
[`POST /imports/excel`](#post-importsexcelmodepreviewcommit)) et le **PDF de confirmation de
booking** généré par la compagnie (même lecture que `POST /bookings/import-document`). Chaque
fichier analysé est **conservé** (table `import_files`, 5 Mo au plus) : l'import se fait ensuite
depuis cette copie, sans second envoi.

**Visibilité** : chacun voit ses fichiers et ceux qu'on lui a partagés ; l'admin voit tous les
fichiers. Un fichier qu'on ne voit pas répond **404** (jamais 403, qui révélerait qu'il existe).
**Aucune donnée métier ne référence un fichier** : télécharger, partager ou supprimer un fichier ne
touche jamais aux bookings, conteneurs, clients ou véhicules déjà importés.

Un fichier : `id`, `file_name`, `kind` (`excel` ou `pdf`), `mime_type`, `size_bytes`, `status`
(`analysed` : aperçu fait, rien d'importé ; `imported` ; `failed` : illisible, avec `error`),
`result` (résumé de l'import), `uploaded_by`, `uploaded_by_name`, `imported_by`,
`imported_by_name`, `imported_at`, `created_at`, `shares` (`[{ user_id, full_name, email,
shared_by, created_at }]`), `can_manage` (auteur ou admin : peut partager et supprimer),
`shared_with_me`. Le contenu n'est jamais renvoyé, sauf par le téléchargement.

### `POST /imports/files`

Corps `multipart/form-data`, un unique fichier `.xlsx` ou `.pdf` dans `file` (nom, type et
signature vérifiés : un PDF renommé en `.xlsx` est refusé). Le fichier est analysé **sans écriture
métier**, puis conservé :

- Excel : `preview` = `{ file: { name, sheetName, headerRow, endRow, ignoredBelow }, report }`
  (même rapport que l'aperçu de `POST /imports/excel`), 100 lignes au plus ;
- PDF : `preview` = `{ document: { fields, client, missing, warnings, existing_booking } }` ;
- illisible (en-tête introuvable, PDF scanné, aucun booking reconnu…) : conservé avec
  `status: "failed"` et la raison dans `error` (l'historique dit ce qui a été tenté).

**201** : le fichier, avec `preview`. Journal : `import_file.upload`.
**400** `"Seuls les fichiers Excel (.xlsx) et PDF sont acceptés."` ;
`"Le contenu du fichier ne correspond pas à un classeur .xlsx ou à un PDF valide."` ;
`"Fichier trop volumineux (5 Mo maximum)."`

### `POST /imports/files/:id/import`

Importe un fichier `analysed`, depuis sa copie :

- Excel : import réel des lignes (un seul import réel à la fois, toutes routes confondues) ;
  `result` = `{ file, report }`. Journal : `import.commit`.
- PDF : le document est relu (client ou booking créés entre-temps compris) ; s'il est complet, le
  booking est créé (même validation que `POST /bookings`, `created_by` = le compte) et le fichier
  marqué importé **dans la même transaction** ; `result` = `{ booking: { id, booking_number } }`.
  Journal : `booking.create` (avec `import_file_id`).

**200** : le fichier, `status: "imported"`.
**409** `"Ce fichier a déjà été importé le 14/10/2026 à 10:00."` ;
`"Ce fichier n’a pas pu être lu : il ne peut pas être importé."` ;
`"Un import est déjà en cours. Réessayez dans quelques instants."` ;
`"Le booking « ZU1425001 » est déjà enregistré : rien à créer."`
**422** `"Informations manquantes dans le PDF : Date de fin, Client. Complétez-les dans le formulaire du booking."`
**404** `"Fichier introuvable."`

### `GET /imports/files`

Query : `scope` (`mine` : les siens ; `shared` : partagés avec moi), `status`, `search` (nom du
fichier, 100 caractères au plus), `page`, `limit` (10 par défaut, 100 au plus). Les plus récents
d'abord. **200** `{ "files": [ … ], "pagination": { … } }` (sans `preview`).

### `GET /imports/files/stats`

Compteurs des fichiers visibles : `{ "total", "imported", "analysed", "failed", "shared_with_me" }`.

### `GET /imports/files/:id`

Le fichier avec son `preview` (reprendre un import interrompu). **404** s'il n'est pas visible.

### `GET /imports/files/:id/download`

Le fichier tel qu'il a été téléversé (`Content-Type` du type, `Content-Disposition: attachment`
avec le nom exact en UTF-8, `Cache-Control: private, no-store`). Journal : `import_file.download`.

### `GET /imports/recipients`

Comptes avec qui partager : actifs, ayant accès à l'import (admins, superviseurs avec import
délégué), sauf soi ; query `search` (nom ou e-mail). 50 au plus.

### `POST /imports/files/:id/shares`

Auteur du fichier ou admin. Corps : `{ "user_ids": [5, 7] }` (1 à 20, sans doublon). Chaque compte
doit avoir accès à l'import et être actif (sinon **400**, rien n'est partagé) ; un partage déjà
présent est ignoré, l'auteur n'est jamais ajouté. Le destinataire est notifié
(`fichier_partage`). **200** : le fichier avec ses `shares`. Journal : `import_file.share`.
**403** `"Seul l’auteur du fichier ou un administrateur peut le partager."`

### `DELETE /imports/files/:id/shares/:userId`

L'auteur ou l'admin retire n'importe quel destinataire ; un destinataire retire le fichier de **sa
propre** liste. **204**. Journal : `import_file.unshare`.
**403** `"Vous ne pouvez retirer que votre propre accès à ce fichier."` ;
**404** `"Ce fichier n’est pas partagé avec ce compte."`

### `DELETE /imports/files/:id`

Auteur du fichier ou admin. Supprime le fichier et ses partages, **pour tout le monde** ; les
données importées restent. **204**. Journal : `import_file.delete` (nom, type, état, auteur).
**403** `"Seul l’auteur du fichier ou un administrateur peut le supprimer."`

## Caisse

La caisse est un registre **en ajout seul** : une écriture ne se modifie ni ne se supprime, pour
personne (il n'y a pas de route `PUT` ou `DELETE`, et la base refuse `UPDATE`, `DELETE` et
`TRUNCATE`, même en SQL direct). Une erreur se corrige par une **contre-écriture**.

- **Solde calculé par le serveur** (`balance_after`) : solde de la caisse après l'écriture, dans
  l'ordre de saisie. Il est calculé en base, sous un verrou qui sérialise les écritures : deux
  saisies simultanées ne peuvent pas produire un solde faux. Une valeur envoyée par le client est
  ignorée, tout comme l'auteur (`created_by`).
- **Montants en chaînes** (`"250000.00"`) : la valeur exacte de la base, sans arrondi de virgule
  flottante. En entrée, un nombre positif avec au plus 2 décimales.
- **Chaque écriture et contre-écriture est journalisée** (`cash.create`, `cash.reverse`).

Une écriture :

```json
{
  "id": 7,
  "transaction_type": "IN",
  "amount": "250000.00",
  "balance_after": "250000.00",
  "description": "Règlement client",
  "beneficiary": null,
  "reference": "REC-0007",
  "transaction_date": "2026-10-09",
  "created_by": 2,
  "reversal_of": null,
  "reversal_reason": null,
  "created_at": "2026-10-09T10:15:00.000Z"
}
```

### `GET /cash-transactions`

Rôles : `admin`, `supervisor`, `viewer`. Filtres facultatifs : `transaction_type` (`IN`,
`OUT`), `from` et `to` (dates d'opération `AAAA-MM-JJ`, incluses), `page`, `limit` (50 par
défaut, 200 au maximum). Ordre de saisie, la plus récente en premier.

**200** `{ "transactions": [ … ], "pagination": { … } }`

### `GET /cash-transactions/balance`

Rôles : `admin`, `supervisor`, `viewer`. **200** `{ "balance": "749.25" }` (`"0.00"` si la caisse est vide).

### `GET /cash-transactions/:id`

Rôles : `admin`, `supervisor`, `viewer`. **404** `"Écriture de caisse introuvable."`

### `POST /cash-transactions`

Rôles : `admin`, `supervisor`.

| Champ | Type | Règle |
|---|---|---|
| `transaction_type` | string | requis : `IN` (entrée) ou `OUT` (sortie) |
| `amount` | nombre | requis, positif, au plus 2 décimales, au plus 9999999999999.99 |
| `transaction_date` | date `AAAA-MM-JJ` | requise, jamais dans le futur (heure de Douala) |
| `description`, `beneficiary` | string | facultatifs, 255 caractères maximum |
| `reference` | string | facultative, 100 caractères maximum |

**201** : l'écriture, avec son solde.

**Erreurs**
- **409** `"Solde de caisse insuffisant pour cette sortie."` : une sortie ne peut pas rendre le solde négatif.
- **400** : par exemple `"Le montant ne peut pas avoir plus de 2 décimales."`, `"La date de l'opération ne peut pas être dans le futur."`
- **403** pour l'`operator` et le `viewer`.

### `POST /cash-transactions/:id/reverse`

Rôles : `admin`, `supervisor`. Crée la contre-écriture : **même montant, type inverse**, datée du
jour (Douala), liée à l'écriture d'origine (`reversal_of`), avec le motif (`reversal_reason`).
Une écriture ne se contre-passe qu'une fois, et une contre-écriture ne se contre-passe pas ; la base
vérifie aussi ces règles. Une contre-écriture est **toujours acceptée, même si le solde devient
négatif** : bloquer une correction serait pire, et un solde négatif signale l'écart à expliquer.

| Champ | Type | Règle |
|---|---|---|
| `reason` | string | requis, 3 à 500 caractères |

**201** : la contre-écriture.

**Erreurs**
- **404** `"Écriture de caisse introuvable."`
- **409** `"Cette écriture a déjà été contre-passée (écriture #11)."`
- **409** `"Une contre-écriture ne peut pas elle-même être contre-passée."`
- **400** `"Le motif de la contre-écriture est requis."`

## Journal d'audit

Chaque action sensible est enregistrée : **qui** (`user_id`), **quoi** (`action`), **sur quoi**
(`resource`, `resource_id`), **quand** (`created_at`), avec des détails et l'adresse IP.

- Une écriture et son entrée d'audit sont faites **dans la même transaction** : si l'une échoue,
  aucune n'est enregistrée. Il n'existe donc pas d'action sans trace.
- Le journal est **en ajout seul** : aucune route ne le modifie, et la base refuse `UPDATE`,
  `DELETE` et `TRUNCATE`, même en SQL direct.
- **Aucun secret** n'y est écrit : tout champ dont le nom contient `password`, `token`, `hash` ou
  `secret` est retiré des détails.

| Action | Quand | Détails |
|---|---|---|
| `auth.login` | connexion réussie | — |
| `auth.login_failed` | e-mail inconnu (`user_id` vide) ou mauvais mot de passe | e-mail saisi |
| `auth.login_refused` | bon mot de passe, compte désactivé | motif |
| `access.denied` | refus 403 d'une permission | permission, méthode, chemin |
| `user.create` | compte créé | e-mail, rôle, délégation |
| `user.update` | rôle, délégation, statut ou nom modifié | avant / après des champs modifiés |
| `user.password_reset` | mot de passe réinitialisé par un admin | — |
| `user.password_change` | mot de passe changé par l'utilisateur | — |
| `user.profile_update` | nom modifié par l'utilisateur (Mon profil) | avant / après |
| `booking.create`, `booking.update`, `booking.delete` | écriture sur un booking | numéro, champs modifiés |
| `container.create`, `container.update`, `container.delete` | écriture sur un conteneur | numéro, champs modifiés |
| `container.process` | conteneur marqué traité | numéro, véhicule, chauffeur |
| `container.unprocess` | traitement annulé | numéro, motif, mouvement annulé |
| `vehicle.create`, `vehicle.update`, `vehicle.delete` | écriture sur un véhicule | plaque, champs modifiés, chauffeur libéré |
| `vehicle.assign_driver` | chauffeur affecté | plaque, chauffeur, chauffeur précédent, note |
| `vehicle.unassign_driver` | chauffeur retiré | plaque, chauffeur retiré, note |
| `driver.create`, `driver.update`, `driver.delete` | écriture sur un chauffeur | nom, permis, champs modifiés |
| `driver.assign_vehicle` | véhicule affecté depuis le chauffeur | chauffeur, véhicule, note |
| `driver.unassign_vehicle` | véhicule retiré depuis le chauffeur | chauffeur, véhicule retiré, note |
| `import.commit` | import Excel réel | fichier, compteurs, nombre d'erreurs |
| `cash.create` | écriture de caisse | type, montant, solde après |
| `cash.reverse` | contre-écriture | écriture d'origine, montant, motif |

Les connexions et les refus 403 sont enregistrés hors transaction : une indisponibilité du journal
ne bloque jamais la réponse. L'import Excel écrit ligne par ligne ; son entrée de synthèse est
ajoutée à la fin.

### `GET /audit-logs`

Rôle : `admin`. Du plus récent au plus ancien.

| Paramètre | Règle |
|---|---|
| `user_id` | entier positif |
| `action`, `resource`, `resource_id` | égalité exacte |
| `from`, `to` | dates `AAAA-MM-JJ`, journées entières à l'heure de Douala, `to` inclus |
| `page`, `limit` | `limit` vaut 50 par défaut, 200 au maximum |

**200**

```json
{
  "success": true,
  "data": {
    "logs": [
      {
        "id": 128,
        "user_id": 1,
        "action": "user.update",
        "resource": "users",
        "resource_id": "7",
        "details": { "before": { "role": "operator" }, "after": { "role": "viewer" } },
        "ip": "10.0.0.8",
        "created_at": "2026-10-11T09:15:00.000Z"
      }
    ],
    "pagination": { "page": 1, "limit": 50, "total": 1, "totalPages": 1 }
  },
  "error": null
}
```

**Erreurs** : **400** `"La date de début doit être une date au format AAAA-MM-JJ."` (aussi pour une
date impossible comme le 30 février) ; **403** pour tout autre rôle qu'`admin`.

## Notifications

### `GET /notifications`

Tout utilisateur connecté. Alertes **calculées à la lecture** à partir des données existantes (rien à
synchroniser) ; chaque source n'est interrogée que pour qui a le droit de la voir :

| Type | Gravité | Source | Visible avec |
|---|---|---|---|
| `permis_expire` | `critical` | chauffeurs actifs au permis échu | `drivers:update` |
| `permis_expire_bientot` | `warning` | permis échéant dans les 30 jours | `drivers:update` |
| `booking_retard` | `warning` | statut calculé « retard » | `bookings:read` |
| `carburant_suspect` | `warning` | anomalies des 30 derniers jours | `fuel:anomalies` |
| `compte` | `warning` / `info` | journal d'audit : mot de passe réinitialisé, rôle ou délégation modifiés **par un autre** | le titulaire |
| `booking_modifie` | `info` | journal : booking modifié **par un autre compte** | son auteur (sans auteur connu : chaque compte), avec `bookings:read` |
| `conteneur_modifie`, `client_modifie`, `vehicule_modifie`, `chauffeur_modifie`, `plein_modifie` | `info` | journal : enregistrement modifié **par un autre compte** (champ, ancienne → nouvelle valeur, auteur, date) | son auteur (sans auteur connu : chaque compte), avec la lecture du module |
| `conteneur_supprime`, `client_supprime`, `vehicule_supprime`, `chauffeur_supprime`, `plein_supprime`, `booking_supprime` | `warning` | journal : enregistrement supprimé **par un autre compte** | son auteur (sans auteur connu : chaque compte), avec la lecture du module |
| `traitement_annule` | `warning` | journal : traitement d'un conteneur annulé par un autre compte (motif) | son auteur, avec `containers:read` |
| `fichier_partage` | `info` | fichier d'import partagé avec le compte (30 derniers jours ; regroupés au-delà de 3) | le destinataire, avec `imports:create` |

**Modifications par un autre compte.** L'auteur d'un enregistrement est sa colonne `created_by`
(bookings, conteneurs, pleins) ou, pour les clients, véhicules et chauffeurs, l'auteur de son entrée
`*.create` au journal. **Sans auteur connu** (enregistrement importé ou initial), chaque compte qui
peut lire le module est prévenu, sauf celui qui a fait le changement ; le message ne dit alors pas
« vous l'aviez enregistré », et un groupe s'intitule « 4 conteneurs ont été modifiés ». Une entrée
du journal antérieure à ce suivi (sans `created_by`) n'est pas reprise. Chaque
modification garde dans le journal (`details`) : `label` (numéro, plaque, nom), `created_by` et
`diff` (`{ champ: { from, to } }` sur les champs importants seulement ; `changes` pour un plein).
Ses propres actions ne sont jamais signalées. Plusieurs modifications d'un même enregistrement font
**une** notification (première valeur → dernière ; rien si tout est revenu) ; supprimé, il n'a plus
que sa notification de suppression (qui mène à la liste). Les liens vers un autre enregistrement
(booking, client) sont dits « changé », sans identifiant. Fenêtre : 30 jours.

Au-delà de 3 alertes d'un même type, une seule notification les regroupe (`count`) et mène à la
liste filtrée. Ordre : critiques, puis à surveiller, puis informations. Chaque notification porte
son état de lecture, **gardé en base par compte** (table `notification_reads`), le même sur tous
les appareils (`read`, `read_at`) ; `unread_count` donne le total non lu.

```json
{
  "notifications": [
    {
      "id": "booking_retard:groupe:3f9a1c2e",
      "type": "booking_retard",
      "category": "bookings",
      "severity": "warning",
      "title": "44 bookings en retard",
      "message": "Des conteneurs restent à traiter après la date de fin.",
      "link": { "to": "/bookings?status=retard", "label": "Voir les bookings en retard" },
      "date": "2025-06-18",
      "count": 44,
      "read": false,
      "read_at": null
    }
  ],
  "unread_count": 1,
  "incomplete": false,
  "generated_at": "2026-10-15T13:04:00.000Z"
}
```

- **Une lecture est définitive** : aucune route ne remet une notification « non lue ».
- `id` est stable tant que la situation ne change pas ; un groupe change d'`id` quand ses membres
  changent. Il est lu s'il a été lu lui-même ou si **chacun de ses membres** l'est (lire un groupe
  lit aussi ses membres) : il reste lu quand un membre le quitte ou qu'il se défait, et ne redevient
  non lu que si un **nouveau** membre le rejoint.
- Les lectures de notifications disparues depuis plus de **90 jours** sont oubliées ; une
  notification qui revient avant reste lue.
- `incomplete: true` : une source (ou l'état de lecture) n'a pas pu être lue ; le reste est renvoyé
  quand même, et aucune lecture n'est oubliée tant que la liste est incomplète.

### `POST /notifications/read`

Corps : `{ "ids": ["booking_retard:groupe:3f9a1c2e"] }` (1 à 100 identifiants, doublons retirés).
Seules les notifications que le compte voit **en ce moment** sont marquées lues (un identifiant
inconnu ou d'un autre rôle est ignoré) ; les lectures d'un autre compte ne sont jamais touchées.
**200** : le nouvel état complet, comme `GET /notifications`.
**400** `"Identifiant de notification invalide."` ou `"Au plus 100 notifications à la fois."`

### `POST /notifications/read-all`

Marque comme lues toutes les notifications actuelles du compte. **200** : le nouvel état complet.

## Récapitulatif des routes

| Méthode | Route | Rôles | Succès |
|---|---|---|---|
| GET | `/health` | public | 200 |
| POST | `/auth/login` | public | 200 |
| GET | `/auth/me` | connecté | 200 |
| GET | `/notifications` | connecté (contenu selon les droits) | 200 |
| POST | `/notifications/read` | connecté (son état de lecture) | 200 |
| POST | `/notifications/read-all` | connecté (son état de lecture) | 200 |
| PATCH | `/auth/me` | connecté | 200 |
| POST | `/auth/logout` | connecté | 200 |
| POST | `/auth/change-password` | connecté | 200 |
| GET | `/users` | admin, supervisor | 200 |
| GET | `/users/stats` | admin, supervisor | 200 |
| GET | `/users/:id` | admin, supervisor | 200 |
| POST | `/users` | admin | 201 |
| PATCH | `/users/:id` | admin | 200 |
| POST | `/users/:id/reset-password` | admin | 200 |
| GET | `/audit-logs` | admin | 200 |
| GET | `/cash-transactions` | admin, supervisor, viewer | 200 |
| GET | `/cash-transactions/balance` | admin, supervisor, viewer | 200 |
| GET | `/cash-transactions/:id` | admin, supervisor, viewer | 200 |
| POST | `/cash-transactions` | admin, supervisor | 201 |
| POST | `/cash-transactions/:id/reverse` | admin, supervisor | 201 |
| GET | `/bookings` | connecté | 200 |
| GET | `/bookings/shipping-companies` | connecté | 200 |
| GET | `/bookings/stats` | connecté | 200 |
| GET | `/bookings/:id` | connecté | 200 |
| GET | `/bookings/:id/stats` | connecté | 200 |
| POST | `/bookings` | admin, supervisor | 201 |
| PUT | `/bookings/:id` | admin, supervisor | 200 |
| DELETE | `/bookings/:id` | admin | 204 |
| GET | `/clients` | connecté | 200 |
| GET | `/clients/stats` | connecté | 200 |
| GET | `/clients/:id` | connecté | 200 |
| POST | `/clients` | admin, supervisor | 201 |
| PUT | `/clients/:id` | admin, supervisor | 200 |
| DELETE | `/clients/:id` | admin | 204 |
| GET | `/containers` | connecté | 200 |
| GET | `/containers/stats` | connecté | 200 |
| GET | `/containers/:id` | connecté | 200 |
| GET | `/containers/:id/movements` | connecté | 200 |
| POST | `/containers` | admin, supervisor, operator | 201 |
| PUT | `/containers/:id` | admin, supervisor, operator (ses conteneurs non traités) | 200 |
| DELETE | `/containers/:id` | admin | 204 |
| POST | `/containers/:id/mark-processed` | admin, supervisor, operator | 200 |
| POST | `/containers/:id/cancel-processing` | admin, supervisor | 200 |
| GET | `/container-movements` | connecté | 200 |
| GET | `/container-movements/:id` | connecté | 200 |
| GET | `/vehicles` | connecté | 200 |
| GET | `/vehicles/stats` | connecté | 200 |
| GET | `/vehicles/:id` | connecté | 200 |
| GET | `/vehicles/:id/missions` | connecté | 200 |
| POST | `/vehicles` | admin, supervisor | 201 |
| PUT | `/vehicles/:id` | admin, supervisor | 200 |
| DELETE | `/vehicles/:id` | admin | 204 |
| POST | `/vehicles/:id/assign-driver` | admin, supervisor | 200 |
| POST | `/vehicles/:id/unassign-driver` | admin, supervisor | 200 |
| GET | `/drivers` | connecté | 200 |
| GET | `/drivers/stats` | connecté | 200 |
| GET | `/drivers/expiring-permits` | connecté | 200 |
| GET | `/drivers/expired-permits` | connecté | 200 |
| GET | `/drivers/:id` | connecté | 200 |
| GET | `/drivers/:id/missions` | connecté | 200 |
| POST | `/drivers` | admin, supervisor | 201 |
| PUT | `/drivers/:id` | admin, supervisor | 200 |
| DELETE | `/drivers/:id` | admin | 204 |
| POST | `/drivers/:id/assign-vehicle` | admin, supervisor | 200 |
| POST | `/drivers/:id/unassign-vehicle` | admin, supervisor | 200 |
| GET | `/fuel` | connecté | 200 |
| GET | `/fuel/stats` | connecté | 200 |
| GET | `/fuel/stats/vehicle/:vehicleId` | connecté | 200 |
| GET | `/fuel/anomalies` | admin, supervisor | 200 |
| GET | `/fuel/stations` | connecté | 200 |
| GET | `/fuel/export` | connecté (suspectes : admin, supervisor) | 200 |
| GET | `/fuel/:id` | connecté | 200 |
| POST | `/fuel` | admin, supervisor, operator | 201 |
| PUT | `/fuel/:id` | admin, supervisor | 200 |
| DELETE | `/fuel/:id` | admin | 204 |
| POST | `/imports/excel` | admin, supervisor délégué | 200 |
| POST | `/imports/files` | admin, supervisor délégué | 201 |
| GET | `/imports/files` | admin, supervisor délégué | 200 |
| GET | `/imports/files/stats` | admin, supervisor délégué | 200 |
| GET | `/imports/files/:id` | admin, supervisor délégué | 200 |
| GET | `/imports/files/:id/download` | admin, supervisor délégué | 200 |
| POST | `/imports/files/:id/import` | admin, supervisor délégué | 200 |
| GET | `/imports/recipients` | admin, supervisor délégué | 200 |
| POST | `/imports/files/:id/shares` | auteur ou admin | 200 |
| DELETE | `/imports/files/:id/shares/:userId` | auteur, admin, ou le destinataire lui-même | 204 |
| DELETE | `/imports/files/:id` | auteur ou admin | 204 |

Les autres ressources (mouvements, ventes, dépenses,
plan comptable, embeddings) relèvent de la Phase 3 et ne sont pas encore documentées ici ; leurs
permissions sont déjà appliquées (voir [Permissions](#permissions)).

