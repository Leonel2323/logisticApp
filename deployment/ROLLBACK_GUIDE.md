# Retour arrière — FORTRANS

Principe : revenir d'abord au **code** précédent (rapide, sans risque pour les données). Ne toucher à la **base**
qu'en dernier recours, avec une sauvegarde, car elle est unique (développement = production).

## 1. API (Render)

- **Retour immédiat** : service `fortrans-api` → **Events** (ou **Deploys**) → déploiement précédent réussi →
  **Rollback**. Le service repart sur l'ancienne version en quelques minutes.
- Un déploiement dont `/api/health/ready` échoue ne remplace pas la version en service : vérifier d'abord
  qu'un retour arrière est vraiment nécessaire (onglet **Logs**).
- Ensuite, corriger `main` (revert du commit fautif) : sinon le prochain déploiement automatique remettrait l'erreur.
  Le temps de la correction, désactiver l'automatisme : **Settings → Build & Deploy → Auto-Deploy → Off**.

## 2. Frontend (Netlify)

- **Deploys** → choisir un déploiement précédent réussi → **Publish deploy**. Effet immédiat (fichiers statiques).
- Netlify reste « verrouillé » sur ce déploiement jusqu'à **Unlock** / nouvelle publication : penser à le
  déverrouiller une fois `main` corrigé.

## 3. Variables d'environnement

- Render : une variable erronée → **Environment** → corriger → **Save and deploy**. Si l'API refuse de démarrer,
  les Logs listent les variables en cause (« Démarrage refusé »).
- Netlify : corriger `VITE_API_URL` puis **Trigger deploy** (la valeur est figée dans le build).
- Changer `JWT_SECRET` déconnecte tous les utilisateurs (sessions à rouvrir) : à éviter sauf fuite.

## 4. Base de données (dernier recours)

Les migrations ne sont jamais lancées par Render ; un retour arrière de schéma se fait depuis le poste.

1. **Sauvegarde d'abord** : `cd backend && npm run backup:db -- avant-retour-arriere`.
2. Vérifier les lots : `npx knex migrate:status`. Un rollback Knex annule **le dernier lot entier**, pas une seule
   migration : contrôler ce que contient le lot avant d'agir.
3. `npm run migrate:rollback` seulement si le dernier lot est celui à annuler, et si le code en ligne n'en dépend plus.
4. Restauration complète (perte de données grave uniquement) : `pg_restore` **complète** du fichier de sauvegarde
   (jamais « données seules »), après accord, en sachant qu'elle remplace aussi les saisies faites depuis.

## 5. Après un retour arrière

- Vérifier `/api/health/ready`, la page de connexion et un écran de liste.
- Noter la cause, la version revenue et l'heure ; corriger sur une branche, CI verte, puis fusionner dans `main`.
