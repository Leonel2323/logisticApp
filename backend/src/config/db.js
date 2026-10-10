const knex = require('knex');
const { types } = require('pg');
const knexConfig = require('../../knexfile');

// Une colonne DATE est un jour, pas un instant : node-pg la convertirait en
// minuit heure locale du serveur, puis en UTC (06/10 → "2026-10-05T23:00:00Z").
// On la renvoie telle qu'en base : "YYYY-MM-DD".
types.setTypeParser(types.builtins.DATE, (value) => value);

const environment = process.env.NODE_ENV || 'development';

const db = knex(knexConfig[environment]);

module.exports = db;
