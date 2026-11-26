---
title: FORTRANS AI Service
emoji: 🚢
colorFrom: blue
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# FORTRANS AI Service

Microservice FastAPI (IA Lite) pour la plateforme logistique FORTRANS.

## Endpoints

- `GET /health` — vérification de disponibilité
- `GET /chat/health` — état de ChatBrain (`ok` ou `non_configure`)
- `POST /chat/step` — une étape de l'assistant de consultation FORTRANS : Gemini choisit une
  fonction métier ou rédige la réponse. Appelé **uniquement par Express**, avec l'en-tête
  `x-assistant-secret`.

## ChatBrain (assistant de consultation)

Service sans état et sans accès à la base : il ne reçoit que des jetons anonymes (`[CLIENT_1]`,
`[M1]`…) et les déclarations des fonctions autorisées pour la personne ; Express exécute les
fonctions, vérifie la réponse et remet les valeurs réelles. Seul détenteur de la clé Gemini.

Variables (`ai-service/.env`, jamais commité) :

| Variable | Rôle |
|---|---|
| `GEMINI_API_KEY` | clé gratuite créée dans Google AI Studio |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` par défaut (rapide sur l'offre gratuite) |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.1-flash-lite` par défaut, essayé si le premier est saturé (503, 429, délai de 12 s) ; vide = aucun |
| `ASSISTANT_SHARED_SECRET` | même valeur que dans `backend/.env` |

Tests : `../.venv/Scripts/python -m pytest -q` (depuis `ai-service/`).

## Démarrage local

```bash
python -m venv .venv
.venv/Scripts/activate   # Windows
pip install -r requirements-dev.txt
uvicorn main:app --reload --port 8000
```
