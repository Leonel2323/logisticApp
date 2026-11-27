require('dotenv').config();
const { poolMax } = require('./src/config/dbPool');

/** @type {import('knex').Knex.Config} */
const baseConfig = {
  client: 'pg',
  connection: process.env.DATABASE_URL,
  // 10 par défaut ; DB_POOL_MAX sur Render (base partagée avec le poste, pooler Supabase limité).
  pool: { min: 0, max: poolMax(process.env.DB_POOL_MAX) },
  migrations: {
    directory: './src/db/migrations',
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: './src/db/seeds',
  },
};

module.exports = {
  development: baseConfig,
  production: {
    ...baseConfig,
    connection: {
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    },
  },
};
