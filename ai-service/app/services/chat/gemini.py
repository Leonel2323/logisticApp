"""Adaptateur Gemini (API generateContent). Changer de fournisseur = écrire un autre adaptateur avec la même
méthode `step` : ni Express ni l'interface ne changent.

Le tour du modèle (`provider_turn`) est renvoyé à Express tel quel, puis réinjecté sans modification à l'étape
suivante : il porte les signatures de raisonnement que Gemini exige de retrouver intactes.

L'offre gratuite sature souvent (503 « forte demande », réponses de près d'une minute) : un modèle saturé, à
quota épuisé ou trop lent cède la place au modèle de secours. Une requête refusée (clé, modèle, contenu) ne
change pas de modèle : l'erreur viendrait aussi du second.
"""

from typing import Any

import httpx

from app.schemas.chat import StepRequest

API_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


class ProviderQuotaError(Exception):
    """Quota gratuit épuisé (HTTP 429)."""


class ProviderUnavailableError(Exception):
    """Fournisseur injoignable, clé ou modèle refusés, réponse inexploitable."""


class ProviderSaturatedError(ProviderUnavailableError):
    """Modèle surchargé ou trop lent : le modèle de secours peut répondre."""


def _declaration(tool) -> dict[str, Any]:
    declaration: dict[str, Any] = {"name": tool.name, "description": tool.description}
    # Une fonction sans paramètre est déclarée sans schéma (un objet vide est refusé).
    if tool.parameters.get("properties"):
        declaration["parameters"] = tool.parameters
    return declaration


def build_request(request: StepRequest, system: str) -> dict[str, Any]:
    contents: list[dict[str, Any]] = []
    for item in request.history:
        contents.append({"role": "user" if item.role == "user" else "model", "parts": [{"text": item.text}]})
    for step in request.turn:
        if step.role == "user":
            contents.append({"role": "user", "parts": [{"text": step.text or ""}]})
        elif step.role == "model":
            contents.append(step.provider_turn or {"role": "model", "parts": []})
        else:
            parts = []
            for result in step.results or []:
                response: dict[str, Any] = {"name": result.name, "response": result.response}
                if result.id:
                    response["id"] = result.id
                parts.append({"functionResponse": response})
            contents.append({"role": "user", "parts": parts})
    return {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "tools": [{"functionDeclarations": [_declaration(tool) for tool in request.tools]}],
        # Mode ANY : le modèle doit appeler une fonction, jamais répondre en texte libre.
        "toolConfig": {"functionCallingConfig": {"mode": "ANY"}},
    }


def parse_response(body: dict[str, Any]) -> dict[str, Any]:
    candidates = body.get("candidates") or []
    if not candidates or not isinstance(candidates[0].get("content"), dict):
        raise ProviderUnavailableError("Réponse sans contenu.")
    content = candidates[0]["content"]
    calls = []
    for part in content.get("parts") or []:
        call = part.get("functionCall")
        if isinstance(call, dict) and call.get("name"):
            calls.append({"name": call["name"], "args": call.get("args") or {}, "id": call.get("id")})
    return {"calls": calls, "provider_turn": content}


class GeminiProvider:
    def __init__(
        self,
        api_key: str,
        model: str,
        timeout_seconds: float,
        transport: httpx.AsyncBaseTransport | None = None,
        fallback: str | None = None,
    ):
        self._api_key = api_key
        self._models = [model] + ([fallback] if fallback and fallback != model else [])
        self._timeout = timeout_seconds
        self._transport = transport

    async def step(self, request: StepRequest, system: str) -> dict[str, Any]:
        payload = build_request(request, system)
        for model in self._models[:-1]:
            try:
                return await self._generate(model, payload)
            except (ProviderQuotaError, ProviderSaturatedError):
                continue
        return await self._generate(self._models[-1], payload)

    async def _generate(self, model: str, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
                response = await client.post(
                    API_URL.format(model=model),
                    headers={"x-goog-api-key": self._api_key, "content-type": "application/json"},
                    json=payload,
                )
        except httpx.HTTPError as err:
            raise ProviderSaturatedError(type(err).__name__) from err
        if response.status_code == 429:
            raise ProviderQuotaError()
        if response.status_code >= 500:
            raise ProviderSaturatedError(f"Gemini : HTTP {response.status_code}")
        if response.status_code >= 400:
            # Jamais le corps de la requête dans les journaux : seulement le code.
            raise ProviderUnavailableError(f"Gemini : HTTP {response.status_code}")
        try:
            body = response.json()
        except ValueError as err:
            raise ProviderUnavailableError("Réponse illisible.") from err
        return parse_response(body)
