// Tests du contrôle de la base cible (aucune connexion, aucune base) :
//   node --test test/db/hostGuard.test.js      (depuis D:\logisticApp)
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  checkTestDatabaseUrl,
  checkServerIdentity,
  describeTarget,
  TEST_DB,
} = require('./hostGuard');

const GOOD = 'postgres://postgres:s3cret@localhost:5433/fortrans_test';
const PROD = 'postgresql://postgres.abcd:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres';

const errorsOf = (url, options) => checkTestDatabaseUrl(url, options).errors.join(' | ');

test('accepte la base de test locale attendue', () => {
  const result = checkTestDatabaseUrl(GOOD, { productionUrl: PROD });
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.target, { host: 'localhost', port: 5433, database: 'fortrans_test' });
});

test('accepte 127.0.0.1 et ::1, et le préfixe postgresql://', () => {
  assert.equal(checkTestDatabaseUrl('postgresql://postgres:x@127.0.0.1:5433/fortrans_test').ok, true);
  assert.equal(checkTestDatabaseUrl('postgres://postgres:x@[::1]:5433/fortrans_test').ok, true);
});

test('refuse une adresse absente ou illisible', () => {
  assert.match(errorsOf(undefined), /TEST_DATABASE_URL est vide/);
  assert.match(errorsOf(''), /TEST_DATABASE_URL est vide/);
  assert.match(errorsOf('pas une url'), /illisible/);
  assert.match(errorsOf('mysql://root@localhost:5433/fortrans_test'), /PostgreSQL/);
});

test('refuse Supabase (la production), même avec le bon nom de base', () => {
  const result = checkTestDatabaseUrl('postgresql://postgres.abcd:pw@aws-0-eu-west-1.pooler.supabase.com:5433/fortrans_test');
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /locale/);
  assert.match(result.errors.join(' '), /Supabase/);
});

test('refuse un hôte distant, même privé', () => {
  assert.match(errorsOf('postgres://postgres:x@192.168.1.20:5433/fortrans_test'), /locale/);
  assert.match(errorsOf('postgres://postgres:x@db.local:5433/fortrans_test'), /locale/);
});

test('refuse le port 5432 (PostgreSQL 16 d\'Odoo) et un port absent (5432 par défaut)', () => {
  assert.match(errorsOf('postgres://postgres:x@localhost:5432/fortrans_test'), /5433/);
  assert.match(errorsOf('postgres://postgres:x@localhost/fortrans_test'), /5433/);
});

test('refuse un autre nom de base', () => {
  assert.match(errorsOf('postgres://postgres:x@localhost:5433/postgres'), /fortrans_test/);
  assert.match(errorsOf('postgres://postgres:x@localhost:5433/fortrans'), /fortrans_test/);
  assert.match(errorsOf('postgres://postgres:x@localhost:5433/'), /fortrans_test/);
});

test('refuse une cible identique à DATABASE_URL de backend/.env', () => {
  const result = checkTestDatabaseUrl(GOOD, { productionUrl: 'postgres://autre:y@localhost:5433/fortrans_test' });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /backend\/\.env/);
});

test('une DATABASE_URL de production illisible ou absente ne bloque pas', () => {
  assert.equal(checkTestDatabaseUrl(GOOD, { productionUrl: 'illisible' }).ok, true);
  assert.equal(checkTestDatabaseUrl(GOOD, {}).ok, true);
});

test('describeTarget ne montre jamais le mot de passe', () => {
  const text = describeTarget(GOOD);
  assert.equal(text, 'postgres@localhost:5433/fortrans_test');
  assert.doesNotMatch(text, /s3cret/);
});

test('identité du serveur : accepte un PostgreSQL local sur 5433', () => {
  const result = checkServerIdentity(
    { db: 'fortrans_test', port: 5433, version: 180006, supabase: false },
    { database: TEST_DB.database }
  );
  assert.deepEqual(result, { ok: true, errors: [] });
});

test('identité du serveur : refuse un serveur Supabase joint par un tunnel local', () => {
  const result = checkServerIdentity({ db: 'fortrans_test', port: 5433, version: 170004, supabase: true });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /Supabase/);
});

test('identité du serveur : refuse un autre port ou une autre base que prévu', () => {
  const result = checkServerIdentity({ db: 'odoo', port: 5432, version: 160000, supabase: false }, { database: 'fortrans_test' });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /5433/);
  assert.match(result.errors.join(' '), /fortrans_test/);
});
