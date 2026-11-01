FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Secrets exclus par .dockerignore : ils viennent des variables de l'hébergeur.
COPY . .

# Le service ne tourne pas en root (uid 1000, attendu aussi par HuggingFace Spaces) ; il n'écrit aucun fichier.
RUN useradd --create-home --uid 1000 app
USER app

# HuggingFace Spaces (Docker SDK) expects the app on port 7860
EXPOSE 7860

# Service en marche : /health répond (sans secret ni appel à Gemini).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:7860/health', timeout=4)" || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]
