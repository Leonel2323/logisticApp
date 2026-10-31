"""Application : seules les routes utiles sont exposées (prévision Prophet retirée le 2026-10-31)."""

from main import app


def test_exposes_only_health_and_chatbrain():
    paths = {route.path for route in app.routes if not route.path.startswith(("/docs", "/redoc", "/openapi"))}
    assert paths == {"/health", "/chat/health", "/chat/step"}
