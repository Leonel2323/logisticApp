"""Configuration de ChatBrain, lue à chaque appel (variables d'environnement de l'hébergeur, jamais le dépôt).

- GEMINI_API_KEY : clé de l'offre gratuite de Gemini (seul ChatBrain la détient).
- GEMINI_MODEL : modèle épinglé ; par défaut le Flash stable (liste des modèles mise à jour le 2026-10-28).
- ASSISTANT_SHARED_SECRET : secret partagé avec Express, seul appelant autorisé.
"""

import os
from dataclasses import dataclass

DEFAULT_MODEL = "gemini-3.8-flash"


@dataclass(frozen=True)
class Settings:
    api_key: str | None
    model: str
    shared_secret: str | None
    timeout_seconds: float = 25.0

    @property
    def configured(self) -> bool:
        return bool(self.api_key and self.model)


def get_settings() -> Settings:
    return Settings(
        api_key=os.getenv("GEMINI_API_KEY") or None,
        model=os.getenv("GEMINI_MODEL") or DEFAULT_MODEL,
        shared_secret=os.getenv("ASSISTANT_SHARED_SECRET") or None,
    )
