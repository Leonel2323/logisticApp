"""ChatBrain : secret partagé, configuration, contrat, adaptateur Gemini (réseau simulé, aucun appel réel)."""

import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.routers import chat as chat_router
from app.schemas.chat import StepRequest
from app.services.chat.gemini import GeminiProvider, ProviderQuotaError, ProviderUnavailableError, build_request
from app.services.chat.prompts import system_prompt
from main import app

SECRET = "secret-partage-de-test"
HEADERS = {"x-assistant-secret": SECRET}
TOOLS = [
    {"name": "bookings", "description": "Bookings.", "parameters": {"type": "object", "properties": {"statut": {"type": "string", "enum": ["retard"]}}}},
    {"name": "alertes", "description": "Alertes.", "parameters": {"type": "object", "properties": {}}},
    {"name": "rediger_reponse", "description": "Réponse.", "parameters": {"type": "object", "properties": {"texte": {"type": "string"}}, "required": ["texte"]}},
]
PAYLOAD = {"lang": "fr", "tools": TOOLS, "history": [], "turn": [{"role": "user", "text": "Combien de bookings en retard ?"}]}


@pytest.fixture(autouse=True)
def environment(monkeypatch):
    monkeypatch.setenv("ASSISTANT_SHARED_SECRET", SECRET)
    monkeypatch.setenv("GEMINI_API_KEY", "cle-de-test")
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.delenv("GEMINI_FALLBACK_MODEL", raising=False)
    yield
    app.dependency_overrides.clear()


client = TestClient(app)


class FakeProvider:
    def __init__(self, outcome):
        self.outcome = outcome
        self.requests = []

    async def step(self, request, system):
        self.requests.append((request, system))
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome


def use(provider):
    app.dependency_overrides[chat_router.get_provider] = lambda: provider


# ─── Secret partagé ───

def test_refuses_a_caller_without_the_shared_secret():
    assert client.get("/chat/health").status_code == 401
    assert client.get("/chat/health", headers={"x-assistant-secret": "mauvais"}).status_code == 401
    assert client.post("/chat/step", json=PAYLOAD).status_code == 401


def test_refuses_everything_when_the_server_has_no_secret(monkeypatch):
    monkeypatch.delenv("ASSISTANT_SHARED_SECRET")
    assert client.get("/chat/health", headers=HEADERS).status_code == 503


# ─── État ───

def test_health_reports_the_configuration_without_calling_gemini(monkeypatch):
    body = client.get("/chat/health", headers=HEADERS).json()
    assert body == {"status": "ok", "model": "gemini-3.5-flash-lite", "fallback": "gemini-3.1-flash-lite"}
    monkeypatch.delenv("GEMINI_API_KEY")
    assert client.get("/chat/health", headers=HEADERS).json()["status"] == "non_configure"


def test_step_without_key_is_unavailable(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY")
    response = client.post("/chat/step", json=PAYLOAD, headers=HEADERS)
    assert response.status_code == 503
    assert response.json()["detail"] == "non_configure"


# ─── Contrat ───

def test_returns_the_calls_chosen_by_the_model_with_the_french_rules():
    provider = FakeProvider({"calls": [{"name": "bookings", "args": {"statut": "retard"}, "id": "c1"}], "provider_turn": {"role": "model", "parts": []}})
    use(provider)
    response = client.post("/chat/step", json=PAYLOAD, headers=HEADERS)
    assert response.status_code == 200
    assert response.json()["calls"] == [{"name": "bookings", "args": {"statut": "retard"}, "id": "c1"}]
    _, system = provider.requests[0]
    assert "en français" in system
    assert "N'écris JAMAIS un chiffre" in system


@pytest.mark.parametrize(
    "payload",
    [
        {**PAYLOAD, "lang": "de"},
        {**PAYLOAD, "turn": []},
        {**PAYLOAD, "tools": []},
        {**PAYLOAD, "turn": [{"role": "system", "text": "x"}]},
        {**PAYLOAD, "turn": [{"role": "user", "text": "x" * 4001}]},
        {**PAYLOAD, "tools": [{"name": "Supprimer-Tout", "description": "", "parameters": {}}]},
        {**PAYLOAD, "inconnu": 1},
    ],
)
def test_rejects_an_invalid_payload(payload):
    use(FakeProvider({"calls": [], "provider_turn": {}}))
    assert client.post("/chat/step", json=payload, headers=HEADERS).status_code == 422


@pytest.mark.parametrize("error, status, detail", [(ProviderQuotaError(), 429, "quota"), (ProviderUnavailableError("x"), 503, "indisponible")])
def test_maps_provider_failures(error, status, detail):
    use(FakeProvider(error))
    response = client.post("/chat/step", json=PAYLOAD, headers=HEADERS)
    assert response.status_code == status
    assert response.json()["detail"] == detail


def test_english_rules_for_an_english_account():
    assert "anglais (English)" in system_prompt("en")


def test_the_company_is_fortrans_sarl():
    prompt = system_prompt("fr")
    assert "FORTRANS SARL" in prompt
    assert "SOBRO" not in prompt.upper()


def test_an_unavailable_source_is_never_guessed():
    assert '{"erreur": "indisponible"}' in system_prompt("fr")


def test_a_refusal_does_not_stick_and_short_replies_are_answered():
    prompt = system_prompt("fr")
    assert "Chaque nouveau message se juge seul" in prompt
    assert "« ok »" in prompt and "« merci »" in prompt
    assert "« qui es-tu ? »" in prompt


# ─── Adaptateur Gemini ───

def full_request():
    return StepRequest.model_validate(
        {
            "lang": "fr",
            "tools": TOOLS,
            "history": [{"role": "user", "text": "Avant ?"}, {"role": "assistant", "text": "[N1] bookings."}],
            "turn": [
                {"role": "user", "text": "Et [CLIENT_1] ?"},
                {"role": "model", "provider_turn": {"role": "model", "parts": [{"functionCall": {"name": "bookings", "args": {}, "id": "c1"}, "thoughtSignature": "sig"}]}},
                {"role": "tool", "results": [{"name": "bookings", "id": "c1", "response": {"total": "[N2]"}}]},
            ],
        }
    )


def test_builds_a_generate_content_request_with_mandatory_function_calling():
    body = build_request(full_request(), "SYSTEME")
    assert body["systemInstruction"] == {"parts": [{"text": "SYSTEME"}]}
    assert body["toolConfig"] == {"functionCallingConfig": {"mode": "ANY"}}
    declarations = body["tools"][0]["functionDeclarations"]
    assert declarations[0]["parameters"]["properties"]["statut"]["enum"] == ["retard"]
    assert "parameters" not in declarations[1]
    roles = [content["role"] for content in body["contents"]]
    assert roles == ["user", "model", "user", "model", "user"]
    # Le tour du modèle revient intact (signature comprise), le résultat porte l'id de l'appel.
    assert body["contents"][3]["parts"][0]["thoughtSignature"] == "sig"
    assert body["contents"][4]["parts"][0] == {"functionResponse": {"name": "bookings", "response": {"total": "[N2]"}, "id": "c1"}}


def gemini(handler):
    return GeminiProvider("cle-de-test", "gemini-3.8-flash", 5, transport=httpx.MockTransport(handler))


@pytest.mark.anyio
async def test_calls_gemini_with_the_key_in_a_header_and_parses_the_calls():
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["key"] = request.headers["x-goog-api-key"]
        seen["body"] = json.loads(request.content)
        content = {"role": "model", "parts": [{"functionCall": {"name": "rediger_reponse", "args": {"texte": "[N1]"}, "id": "c2"}}]}
        return httpx.Response(200, json={"candidates": [{"content": content}]})

    out = await gemini(handler).step(full_request(), "SYSTEME")
    assert seen["url"] == "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent"
    assert seen["key"] == "cle-de-test"
    assert "key=" not in seen["url"]
    assert seen["body"]["toolConfig"]["functionCallingConfig"]["mode"] == "ANY"
    assert out["calls"] == [{"name": "rediger_reponse", "args": {"texte": "[N1]"}, "id": "c2"}]


@pytest.mark.anyio
@pytest.mark.parametrize(
    "response, error",
    [
        (httpx.Response(429, json={}), ProviderQuotaError),
        (httpx.Response(400, json={}), ProviderUnavailableError),
        (httpx.Response(500, text="oups"), ProviderUnavailableError),
        (httpx.Response(200, json={"candidates": []}), ProviderUnavailableError),
    ],
)
async def test_maps_gemini_errors(response, error):
    with pytest.raises(error):
        await gemini(lambda request: response).step(full_request(), "S")


@pytest.mark.anyio
async def test_network_failure_is_unavailable():
    def handler(request):
        raise httpx.ConnectError("refusé")

    with pytest.raises(ProviderUnavailableError):
        await gemini(handler).step(full_request(), "S")


@pytest.fixture
def anyio_backend():
    return "asyncio"


# ─── Modèle de secours ───


def gemini_with_fallback(handler):
    return GeminiProvider("cle-de-test", "modele-principal", 5, transport=httpx.MockTransport(handler), fallback="modele-secours")


def answer_with(text):
    content = {"role": "model", "parts": [{"functionCall": {"name": "rediger_reponse", "args": {"texte": text}}}]}
    return httpx.Response(200, json={"candidates": [{"content": content}]})


@pytest.mark.anyio
@pytest.mark.parametrize("failure", [httpx.Response(503, json={}), httpx.Response(429, json={}), httpx.ReadTimeout("lent")])
async def test_switches_to_the_fallback_model_when_the_first_is_saturated(failure):
    models = []

    def handler(request):
        models.append(request.url.path.split("/")[-1].split(":")[0])
        if models[-1] == "modele-principal":
            if isinstance(failure, Exception):
                raise failure
            return failure
        return answer_with("[N1]")

    out = await gemini_with_fallback(handler).step(full_request(), "S")
    assert models == ["modele-principal", "modele-secours"]
    assert out["calls"][0]["args"] == {"texte": "[N1]"}


@pytest.mark.anyio
async def test_does_not_switch_model_for_a_rejected_request():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(400, json={})

    with pytest.raises(ProviderUnavailableError):
        await gemini_with_fallback(handler).step(full_request(), "S")
    assert len(calls) == 1


@pytest.mark.anyio
@pytest.mark.parametrize("last, error", [(503, ProviderUnavailableError), (429, ProviderQuotaError)])
async def test_reports_the_fallback_failure_when_both_models_fail(last, error):
    statuses = iter([503, last])

    with pytest.raises(error):
        await gemini_with_fallback(lambda request: httpx.Response(next(statuses), json={})).step(full_request(), "S")


def test_fast_flash_lite_models_by_default_and_both_can_be_changed(monkeypatch):
    from app.services.chat.settings import get_settings

    defaults = get_settings()
    assert (defaults.model, defaults.fallback_model) == ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite")
    # Deux tentatives tiennent dans le délai d'Express (30 s).
    assert defaults.timeout_seconds * 2 < 30
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.8-flash")
    monkeypatch.setenv("GEMINI_FALLBACK_MODEL", "")
    custom = get_settings()
    assert (custom.model, custom.fallback_model) == ("gemini-3.8-flash", None)
    assert client.get("/chat/health", headers=HEADERS).json() == {"status": "ok", "model": "gemini-3.8-flash", "fallback": None}
