"""Contrat entre Express et ChatBrain : conversation à jetons, fonctions permises, appels choisis.

Aucune donnée réelle ne transite ici : Express n'envoie que des jetons ([CLIENT_1], [M1]) et des statuts.
Les bornes protègent le quota gratuit et la mémoire du service.
"""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class ToolDeclaration(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(pattern=r"^[a-z_]{1,40}$")
    description: str = Field(max_length=2000)
    parameters: dict[str, Any]


class HistoryItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    text: str = Field(max_length=4000)


class ToolResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(pattern=r"^[a-z_]{1,40}$")
    id: str | None = Field(default=None, max_length=200)
    response: dict[str, Any]


class TurnItem(BaseModel):
    """Étape du tour en cours : question (user), tour du modèle renvoyé tel quel (model), résultats (tool)."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "model", "tool"]
    text: str | None = Field(default=None, max_length=4000)
    provider_turn: dict[str, Any] | None = None
    results: list[ToolResult] | None = Field(default=None, max_length=10)


class StepRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lang: Literal["fr", "en"]
    tools: list[ToolDeclaration] = Field(min_length=1, max_length=30)
    history: list[HistoryItem] = Field(default_factory=list, max_length=12)
    turn: list[TurnItem] = Field(min_length=1, max_length=12)


class FunctionCall(BaseModel):
    name: str
    args: dict[str, Any] = Field(default_factory=dict)
    id: str | None = None


class StepResponse(BaseModel):
    calls: list[FunctionCall]
    provider_turn: dict[str, Any]
