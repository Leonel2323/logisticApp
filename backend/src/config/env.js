require('dotenv').config();

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: process.env.PORT || 5000,
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  aiServiceUrl: process.env.AI_SERVICE_URL,
  // Assistant : service ChatBrain (FastAPI, seul détenteur de la clé Gemini), appelé avec un secret partagé.
  assistantBrainUrl: (process.env.ASSISTANT_BRAIN_URL || process.env.AI_SERVICE_URL || '').replace(/\/+$/, ''),
  assistantSecret: process.env.ASSISTANT_SHARED_SECRET,
  // Adresse publique de l'application : liens de vérification (QR) et de partage des bons de sortie.
  appPublicUrl: (process.env.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  // Production seulement : origines autorisées (séparées par des virgules), à défaut APP_PUBLIC_URL.
  corsOrigins: process.env.CORS_ORIGINS,
  // Derrière l'hébergeur (Render) : nombre de relais de confiance, ex. 1. Vide en local.
  trustProxy: process.env.TRUST_PROXY,
};
