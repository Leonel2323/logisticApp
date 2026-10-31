from dotenv import load_dotenv
from fastapi import FastAPI

from app.routers import chat, health

# Développement : variables de ai-service/.env (ignoré par git). En ligne, celles de l'hébergeur.
load_dotenv()

app = FastAPI(title="FORTRANS AI Service", version="0.3.0")

app.include_router(health.router)
# Assistant de consultation : relais vers Gemini, appelé par Express seulement (secret partagé).
app.include_router(chat.router)
