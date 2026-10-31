"""ChatBrain : relais sans état entre Express et Gemini.

Appelé uniquement par Express, avec un secret partagé (pas de CORS : un navigateur ne l'appelle jamais).
Il ne détient ni jeton utilisateur ni accès à la base, et ne voit que des jetons et des statuts.
"""

import hmac
import logging

from fastapi import APIRouter, Depends, Header, HTTPException

from app.schemas.chat import StepRequest, StepResponse
from app.services.chat.gemini import GeminiProvider, ProviderQuotaError, ProviderUnavailableError
from app.services.chat.prompts import system_prompt
from app.services.chat.settings import Settings, get_settings

router = APIRouter(prefix="/chat")
logger = logging.getLogger("chatbrain")


def require_secret(
    x_assistant_secret: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> Settings:
    if not settings.shared_secret:
        raise HTTPException(status_code=503, detail="Secret partagé non configuré.")
    if not x_assistant_secret or not hmac.compare_digest(x_assistant_secret.encode(), settings.shared_secret.encode()):
        raise HTTPException(status_code=401, detail="Appelant non autorisé.")
    return settings


def get_provider(settings: Settings = Depends(require_secret)):
    if not settings.configured:
        return None
    return GeminiProvider(settings.api_key, settings.model, settings.timeout_seconds, fallback=settings.fallback_model)


@router.get("/health")
async def health(settings: Settings = Depends(require_secret)):
    # Aucun appel à Gemini ici : l'état ne consomme pas le quota.
    return {"status": "ok" if settings.configured else "non_configure", "model": settings.model, "fallback": settings.fallback_model}


@router.post("/step", response_model=StepResponse)
async def step(request: StepRequest, provider=Depends(get_provider)):
    if provider is None:
        raise HTTPException(status_code=503, detail="non_configure")
    try:
        return await provider.step(request, system_prompt(request.lang))
    except ProviderQuotaError:
        raise HTTPException(status_code=429, detail="quota") from None
    except ProviderUnavailableError as err:
        logger.warning("Gemini indisponible : %s", err)
        raise HTTPException(status_code=503, detail="indisponible") from None
