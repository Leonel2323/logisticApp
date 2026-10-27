const path = require('path');
const {
  resolveBackupDir,
  buildPgEnv,
  parsePgDumpMajor,
  DUMP_OPTIONS,
  backupFileName,
  DEFAULT_BACKUP_DIR,
  REPO_ROOT,
} = require('../backupDb');

describe('resolveBackupDir', () => {
  it('defaults to a folder next to the repository, never inside it', () => {
    expect(DEFAULT_BACKUP_DIR).toBe(path.resolve(REPO_ROOT, '..', 'logisticApp-backups'));
    expect(resolveBackupDir(undefined)).toBe(DEFAULT_BACKUP_DIR);
  });

  it('accepts a folder outside the repository', () => {
    const outside = path.resolve(REPO_ROOT, '..', 'ailleurs');
    expect(resolveBackupDir(outside)).toBe(outside);
  });

  it('refuses the repository itself or any folder inside it (real data must never be committed)', () => {
    expect(() => resolveBackupDir(REPO_ROOT)).toThrow('hors du dépôt');
    expect(() => resolveBackupDir(path.join(REPO_ROOT, 'backend', 'data'))).toThrow('hors du dépôt');
  });

  it('does not mistake a sibling folder sharing the prefix for the repository', () => {
    const sibling = `${REPO_ROOT}-backups`;
    expect(resolveBackupDir(sibling)).toBe(sibling);
  });
});

describe('buildPgEnv', () => {
  it('splits the connection string into libpq variables, so the password never appears in the command line', () => {
    const env = buildPgEnv('postgresql://postgres.abc:s3cr%40t@aws-0-eu.pooler.supabase.com:5432/postgres');
    expect(env).toEqual({
      PGHOST: 'aws-0-eu.pooler.supabase.com',
      PGPORT: '5432',
      PGUSER: 'postgres.abc',
      PGPASSWORD: 's3cr@t',
      PGDATABASE: 'postgres',
      PGSSLMODE: 'require',
    });
  });

  it('keeps the sslmode given in the connection string', () => {
    expect(buildPgEnv('postgres://u:p@localhost:5433/db?sslmode=disable').PGSSLMODE).toBe('disable');
  });

  it('uses the default port when none is given', () => {
    expect(buildPgEnv('postgresql://u:p@host/db').PGPORT).toBe('5432');
  });

  it('rejects a value that is not a PostgreSQL connection string, without echoing it', () => {
    expect(() => buildPgEnv('mysql://u:secret@host/db')).toThrow('DATABASE_URL');
    expect(() => buildPgEnv('mysql://u:secret@host/db')).not.toThrow('secret');
    expect(() => buildPgEnv('pas une url')).toThrow('DATABASE_URL');
  });
});

describe('parsePgDumpMajor', () => {
  it('reads the major version printed by pg_dump --version', () => {
    expect(parsePgDumpMajor('pg_dump (PostgreSQL) 17.6')).toBe(17);
    expect(parsePgDumpMajor('pg_dump (PostgreSQL) 18.0\r\n')).toBe(18);
  });

  it('returns null when the output is not recognised', () => {
    expect(parsePgDumpMajor('')).toBeNull();
    expect(parsePgDumpMajor('commande introuvable')).toBeNull();
  });
});

describe('DUMP_OPTIONS', () => {
  it('dumps the public schema only, in custom format, without owners or privileges', () => {
    expect(DUMP_OPTIONS).toEqual(['--schema=public', '--format=custom', '--no-owner', '--no-privileges']);
  });
});

describe('backupFileName', () => {
  it('stamps the file with the date and time', () => {
    expect(backupFileName(new Date('2026-10-28T09:05:03.120Z'))).toBe('sobro-2026-10-28T09-05-03Z.dump');
  });

  it('adds the label when one is given, reduced to safe characters', () => {
    expect(backupFileName(new Date('2026-10-28T09:05:03Z'), 'avant lot 1')).toBe(
      'sobro-2026-10-28T09-05-03Z-avant-lot-1.dump',
    );
  });
});
