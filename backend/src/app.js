const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const env = require('./config/env');
const { corsOptions, trustProxySetting, logFormat } = require('./config/http');
const routes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');

const app = express();

// Adresse réelle du client derrière l'hébergeur (limites de débit par adresse) ; aucun proxy en local.
app.set('trust proxy', trustProxySetting(env.trustProxy));
app.use(helmet());
// Toute origine hors production (comme avant) ; origines listées en production. Content-Disposition exposé :
// le frontend (autre origine) lit le nom des fichiers exportés.
app.use(cors(corsOptions(env)));
app.use(morgan(logFormat(env.nodeEnv)));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api', routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
