"""Configuration de ChatBrain, lue à chaque appel (variables d'environnement de l'hébergeur, jamais le dépôt).

- GEMINI_API_KEY : clé de l'offre gratuite de Gemini (seul ChatBrain la détient).
- GEMINI_MODEL : modèle épinglé ; par défaut un Flash-Lite, rapide sur l'offre gratuite (relevé du 2026-10-31 :
  2 s par étape, quand gemini-3.8-flash mettait jusqu'à 60 s ou refusait pour forte demande).
- GEMINI_FALLBACK_MODEL : modèle essayé quand le premier est saturé (503, 429, délai) ; vide = aucun.
- ASSISTANT_SHARED_SECRET : secret partagé avec Express, seul appelant autorisé.
"""

import os
from dataclasses import dataclass

DEFAULT_MODEL = "gemini-3.5-flash-lite"
DEFAULT_FALLBACK_MODEL = "gemini-3.1-flash-lite"


@dataclass(frozen=True)
class Settings:
    api_key: str | None
    model: str
    shared_secret: str | None
    fallback_model: str | None = None
    # Par tentative : deux tentatives tiennent dans le délai d'Express (BRAIN_TIMEOUT_MS, 30 s).
    timeout_seconds: float = 12.0

    @property
    def configured(self) -> bool:
        return bool(self.api_key and self.model)


def get_settings() -> Settings:
    return Settings(
        api_key=os.getenv("GEMINI_API_KEY") or None,
        model=os.getenv("GEMINI_MODEL") or DEFAULT_MODEL,
        shared_secret=os.getenv("ASSISTANT_SHARED_SECRET") or None,
        fallback_model=os.getenv("GEMINI_FALLBACK_MODEL", DEFAULT_FALLBACK_MODEL) or None,
    )
