# API SOBRO Logistics : auth, bookings, conteneurs

Référence des endpoints du backend Express pour le Jalon 2 (version `v0.2-metier`).
Les exemples de réponses ont la forme exacte renvoyée par l'API. Les valeurs
métier (numéros, compagnies, clients) sont fictives.

- [Généralités](#généralités)
- [Santé](#santé)
- [Auth](#auth)
- [Bookings](#bookings)
- [Conteneurs](#conteneurs)
- [Import Excel](#import-excel)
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

Toutes les routes sauf `/health`, `/auth/register` et `/auth/login` exigent un token JWT :

```
Authorization: Bearer <token>
```

Le token est obtenu avec [`POST /auth/login`](#post-authlogin) et reste valable 7 jours.

### Rôles

| Rôle | Lecture | Création, modification, suppression, « Marquer traité » | Import Excel |
|---|---|---|---|
| `operator` | oui | non (403) | non (403) |
| `supervisor` | oui | oui | non (403) |
| `admin` | oui | oui | oui |

Les droits sont contrôlés par le backend, quel que soit l'affichage du frontend.

### Pagination

Les listes acceptent `?page=1&limit=20`. `limit` vaut au maximum 100. Elles renvoient :

```json
"pagination": { "page": 1, "limit": 20, "total": 114, "totalPages": 6 }
```

### Codes d'erreur

Les messages sont en français. Une erreur SQL brute n'est jamais renvoyée.

| Code | Cas |
|---|---|
| 400 | Payload, query ou identifiant invalide (validation Joi). Tous les problèmes sont listés dans une seule phrase. |
| 401 | Token absent, mal formé, expiré ou invalide ; identifiants de connexion incorrects. |
| 403 | Rôle insuffisant. |
| 404 | Ressource introuvable, ou référence (booking, client) inexistante. |
| 409 | Conflit : numéro déjà utilisé, suppression bloquée, conteneur déjà traité, import déjà en cours. |
| 500 | Erreur inattendue : toujours `"Erreur interne du serveur."`. Le détail n'apparaît que dans les logs du serveur. |

Exemple de 400 :

```json
{
  "success": false,
  "data": null,
  "error": "Le numéro de conteneur est requis. Le type doit être 40FT, 20FT ou 10FT. L'état est requis. Le booking est requis."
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
      "created_at": "2026-10-09T10:12:00.000Z",
      "updated_at": "2026-10-09T10:12:00.000Z"
    }
  },
  "error": null
}
```

**Erreurs**
- **401** `"Email ou mot de passe incorrect."` : même message pour un email inconnu et pour un mauvais mot de passe.
- **400** `"L'email doit être une adresse valide. Le mot de passe est requis."`

### `POST /auth/register`

Crée un compte avec le rôle `operator`. Un champ `role` envoyé par le client est ignoré.

| Champ | Type | Règle |
|---|---|---|
| `full_name` | string | requis, 2 à 255 caractères |
| `email` | string | requis, adresse valide |
| `password` | string | requis, 8 caractères minimum |

**201**

```json
{
  "success": true,
  "data": { "id": 5, "full_name": "Test Exemple", "email": "nouveau@example.com", "role": "operator" },
  "error": null
}
```

**Erreurs**
- **409** `"Cet email est déjà utilisé."`
- **400** : validation.

### `GET /auth/me`

Renvoie l'utilisateur du token, sans `password_hash`.

**200**

```json
{
  "success": true,
  "data": {
    "id": 4,
    "email": "admin@example.com",
    "full_name": "Administrateur SOBRO",
    "role": "admin",
    "created_at": "2026-10-09T10:12:00.000Z",
    "updated_at": "2026-10-09T10:12:00.000Z"
  },
  "error": null
}
```

**Erreurs**
- **401** `"En-tête Authorization manquant ou invalide."` (pas de token)
- **401** `"Token invalide ou expiré."`
- **404** `"Utilisateur introuvable."`

### `POST /auth/logout`

**200** `{ "message": "Déconnexion réussie." }`

Le JWT est sans état : la déconnexion consiste, côté client, à supprimer le token.

## Bookings

Un booking (réservation portuaire) regroupe des conteneurs. Son **statut est calculé**, jamais saisi :

| Statut | Règle |
|---|---|
| `cloture` | au moins un conteneur, et tous traités |
| `retard` | des conteneurs restent à traiter et `end_date` est dépassée (date du jour à Douala) |
| `en_cours` | tous les autres cas, dont un booking sans conteneur |

Une suppression est **logique** : `deleted_at` est renseigné et le booking disparaît des listes et
des stats. Son numéro reste réservé.

### `GET /bookings`

Paramètres de query, tous facultatifs :

| Paramètre | Règle |
|---|---|
| `status` | `en_cours`, `cloture` ou `retard` |
| `shipping_company` | égalité exacte |
| `client_id` | entier positif |
| `search` | contenu dans le numéro de booking ou la compagnie (sans tenir compte de la casse) |
| `page`, `limit` | voir [Pagination](#pagination) |

Les bookings les plus récents sont renvoyés en premier.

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
        "status": "retard"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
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

### `GET /bookings/:id`

Le booking, son statut et **tous** ses conteneurs.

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

Quantités par type de conteneur. Les trois types sont toujours présents, même à 0 :

- **QTE_BK** : conteneurs prévus ;
- **QTE_ENL** : conteneurs enlevés (traités) ;
- **SOLDE** : QTE_BK − QTE_ENL.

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
      "status": "en_cours"
    },
    "details": [
      { "type": "40FT", "qte_bk": 4, "qte_enl": 3, "solde": 1, "pct": 75 },
      { "type": "20FT", "qte_bk": 3, "qte_enl": 3, "solde": 0, "pct": 100 },
      { "type": "10FT", "qte_bk": 0, "qte_enl": 0, "solde": 0, "pct": 0 }
    ],
    "total": { "qte_bk": 7, "qte_enl": 6, "solde": 1, "pct": 86 },
    "alerts": { "is_late": false, "is_almost_done": true, "is_empty": false }
  },
  "error": null
}
```

| Champ | Règle |
|---|---|
| `pct` | `round(qte_enl / qte_bk × 100)`, 0 si `qte_bk` vaut 0 |
| `client` | `null` si le booking n'a pas de client |
| `alerts.is_late` | `total.solde > 0` et `end_date` dépassée |
| `alerts.is_almost_done` | `total.solde > 0` et `total.pct >= 80` |
| `alerts.is_empty` | aucun conteneur (`total.qte_bk = 0`) |

**Erreurs** : **404** `"Réservation introuvable."` ; **400** pour un identifiant invalide.

### `POST /bookings`

Rôles : `admin` ou `supervisor`.

| Champ | Type | Règle |
|---|---|---|
| `booking_number` | string | requis, 2 à 50 caractères, unique (y compris parmi les bookings supprimés) |
| `shipping_company` | string | requis, 2 à 100 caractères |
| `client_id` | entier | requis, le client doit exister |
| `start_date` | date ISO | requise |
| `end_date` | date ISO ou `null` | postérieure ou égale à `start_date` |
| `status` | | **interdit**, car calculé |

```bash
curl -X POST http://localhost:5000/api/bookings \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"booking_number":"BK9900002","shipping_company":"MSC","client_id":90,"start_date":"2026-10-10","end_date":"2026-10-31"}'
```

**201** : le booking créé, avec `"status": "en_cours"` (il n'a encore aucun conteneur). Les champs sont ceux de [`GET /bookings`](#get-bookings).

**Erreurs**
- **400** `"Le statut est calculé automatiquement à partir des conteneurs et des dates."`
- **400** : validation, par exemple `"Le numéro de booking est requis. La compagnie maritime est requise."`
- **403** `"Accès refusé : permissions insuffisantes."`
- **404** `"Le client #90 n'existe pas."`
- **409** `"Le numéro de booking "BK9900002" est déjà utilisé."`

### `PUT /bookings/:id`

Rôles : `admin` ou `supervisor`. Mêmes champs que la création, tous facultatifs.

**200** : le booking modifié, avec son statut recalculé. Une nouvelle `end_date` peut le faire passer en `retard`.

**Erreurs** : 400, 403, 404 (booking ou client introuvable), 409 (numéro déjà utilisé par un autre booking).

### `DELETE /bookings/:id`

Rôles : `admin` ou `supervisor`. C'est une suppression logique.

**204** sans corps.

**Erreurs**
- **409** `"Impossible de supprimer cette réservation : 7 conteneur(s) non traité(s)."`
- **404** `"Réservation introuvable."`, aussi si le booking est déjà supprimé.
- **403**

## Conteneurs

| Champ | Valeurs |
|---|---|
| `type` | `40FT`, `20FT`, `10FT` |
| `state` | `PLEIN`, `VIDE` |
| `is_processed` | `true` une fois le conteneur traité (enlevé) |

### `GET /containers`

Paramètres de query, tous facultatifs : `type`, `state`, `booking_id`, `client_id`,
`is_processed` (`true` ou `false`), `page`, `limit`. Les conteneurs les plus récents sont renvoyés en premier.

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
        "updated_at": "2026-10-03T09:30:00.000Z"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 514, "totalPages": 26 }
  },
  "error": null
}
```

Pour obtenir seulement le total, utiliser `?limit=1` et lire `pagination.total`.

### `GET /containers/:id`

Le conteneur, avec :
- `booking` : le booking complet et ses conteneurs, ou `null` ;
- `client` : la ligne client, ou `null` ;
- `movements` : ses mouvements, du plus récent au plus ancien.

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
    "booking": { "id": 199, "booking_number": "BK9900001", "status": "en_cours", "containers": ["..."] },
    "client": null,
    "movements": []
  },
  "error": null
}
```

**Erreurs** : **404** `"Conteneur introuvable."` ; **400** pour un identifiant invalide.

### `GET /containers/:id/movements`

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
      "created_at": "2026-10-03T09:30:00.000Z"
    }
  ],
  "error": null
}
```

**404** `"Conteneur introuvable."`

### `POST /containers`

Rôles : `admin` ou `supervisor`.

| Champ | Type | Règle |
|---|---|---|
| `container_number` | string | requis, alphanumérique, 4 à 50 caractères, unique |
| `type` | string | requis : `40FT`, `20FT` ou `10FT` |
| `state` | string | requis : `PLEIN` ou `VIDE` |
| `booking_id` | entier | requis, booking existant et non supprimé |
| `client_id` | entier ou `null` | client existant |
| `merchandise` | string ou `null` | 255 caractères maximum |
| `arrival_datetime` | date ISO ou `null` | |

```bash
curl -X POST http://localhost:5000/api/containers \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"container_number":"TCNU0000003","type":"40FT","state":"PLEIN","booking_id":199}'
```

**201** : le conteneur créé, avec `"is_processed": false`. Les champs sont ceux de la liste.

**Erreurs**
- **400** `"Le type doit être 40FT, 20FT ou 10FT."`, `"L'état doit être PLEIN ou VIDE."`, `"Le numéro de conteneur doit être alphanumérique."`...
- **403**
- **404** `"Le booking #199 n'existe pas."` (booking inexistant ou supprimé)
- **404** `"Le client #12 n'existe pas."`
- **409** `"Le numéro de conteneur "TCNU0000003" est déjà utilisé."`

### `PUT /containers/:id`

Rôles : `admin` ou `supervisor`. Mêmes champs que la création, tous facultatifs. Les mêmes contrôles
d'unicité et d'existence s'appliquent.

**200** : le conteneur modifié.

**Erreurs** : 400, 403, 404 (conteneur, booking ou client introuvable), 409.

### `DELETE /containers/:id`

Rôles : `admin` ou `supervisor`. C'est une suppression **définitive**.

**204** sans corps.

**Erreurs**
- **409** `"Impossible de supprimer un conteneur ayant des mouvements associés."` : l'historique est conservé.
- **404**
- **403**

### `POST /containers/:id/mark-processed`

Rôles : `admin` ou `supervisor`. Marque le conteneur comme traité et enregistre un mouvement `IN`,
dans une seule transaction. La date du traitement est **celle du serveur**. Un champ de date envoyé
par le client est ignoré, ce qui empêche d'antidater un traitement.

| Champ | Type | Règle |
|---|---|---|
| `vehicle_id` | entier ou `null` | facultatif |
| `driver_id` | entier ou `null` | facultatif |

**200** : le conteneur, avec `"is_processed": true` et `departure_datetime` renseignée.

Les stats du booking (`QTE_ENL`, `SOLDE`, statut) en tiennent compte immédiatement.

**Erreurs**
- **409** `"Ce conteneur est déjà marqué comme traité."`
- **404** `"Conteneur introuvable."`
- **403**

## Import Excel

### `POST /imports/excel?mode=preview|commit`

Rôle : `admin`.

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
      "errors": [{ "row": 17, "message": "Type TC invalide : \"45FT\" (attendu 40FT, 20FT ou 10FT)." }],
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
- **403** : rôle autre que `admin`.
- **409** `"Un import est déjà en cours. Réessayez dans quelques instants."` : un seul `commit` à la fois. Les aperçus restent possibles.

## Récapitulatif des routes

| Méthode | Route | Rôles | Succès |
|---|---|---|---|
| GET | `/health` | public | 200 |
| POST | `/auth/register` | public | 201 |
| POST | `/auth/login` | public | 200 |
| GET | `/auth/me` | connecté | 200 |
| POST | `/auth/logout` | connecté | 200 |
| GET | `/bookings` | connecté | 200 |
| GET | `/bookings/shipping-companies` | connecté | 200 |
| GET | `/bookings/:id` | connecté | 200 |
| GET | `/bookings/:id/stats` | connecté | 200 |
| POST | `/bookings` | admin, supervisor | 201 |
| PUT | `/bookings/:id` | admin, supervisor | 200 |
| DELETE | `/bookings/:id` | admin, supervisor | 204 |
| GET | `/containers` | connecté | 200 |
| GET | `/containers/:id` | connecté | 200 |
| GET | `/containers/:id/movements` | connecté | 200 |
| POST | `/containers` | admin, supervisor | 201 |
| PUT | `/containers/:id` | admin, supervisor | 200 |
| DELETE | `/containers/:id` | admin, supervisor | 204 |
| POST | `/containers/:id/mark-processed` | admin, supervisor | 200 |
| POST | `/imports/excel` | admin | 200 |

Les autres ressources (clients, véhicules, chauffeurs, carburant, mouvements, ventes, caisse,
dépenses, plan comptable, embeddings) relèvent de la Phase 3 et ne sont pas encore documentées ici.
