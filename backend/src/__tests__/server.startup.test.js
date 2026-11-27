// Démarrage réel de server.js dans un processus à part (aucune base réelle : adresse injoignable).
// Le processus part d'un dossier temporaire : dotenv n'y trouve aucun .env, seules les variables
// données ici comptent. Une variable vide reste vide (dotenv ne remplace jamais une variable existante).
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');

jest.setTimeout(30_000);

const SERVER = path.join(__dirname, '../../server.js');
const UNREACHABLE_DB = 'postgresql://fictif:fictif@127.0.0.1:1/fictif';
const PRODUCTION = {
  NODE_ENV: 'production',
  PORT: '0',
  JWT_SECRET: 'f'.repeat(44),
  DATABASE_URL: UNREACHABLE_DB,
  APP_PUBLIC_URL: 'https://fortrans-sa.netlify.app',
  CORS_ORIGINS: '',
  DB_POOL_MAX: '',
  TRUST_PROXY: '1',
};

const children = [];
afterEach(() => children.splice(0).forEach((child) => child.exitCode === null && child.kill()));

function start(env) {
  const child = spawn(process.execPath, [SERVER], { cwd: os.tmpdir(), env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, ...env } });
  children.push(child);
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d));
  child.stderr.on('data', (d) => (stderr += d));
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve({ code, stdout, stderr })));
  const listening = new Promise((resolve, reject) => {
    child.stdout.on('data', () => {
      const match = stdout.match(/port (\d+)/);
      if (match) resolve(Number(match[1]));
    });
    exited.then(({ code }) => reject(new Error(`exit ${code}: ${stderr}`)));
  });
  // Un test de refus n'attend jamais l'écoute : son rejet ne doit pas être signalé comme non géré.
  listening.catch(() => {});
  return { child, exited, listening };
}

describe('server.js en production', () => {
  it('refuses to start when the configuration is incomplete, and says why without showing secrets', async () => {
    const { exited } = start({ ...PRODUCTION, JWT_SECRET: 'Zq9-fictif', APP_PUBLIC_URL: '' });

    const { code, stdout, stderr } = await exited;

    expect(code).toBe(1);
    expect(stderr).toMatch(/JWT_SECRET/);
    expect(stderr).toMatch(/APP_PUBLIC_URL/);
    expect(stderr + stdout).not.toContain('Zq9-fictif');
    expect(stdout).not.toMatch(/listening/);
  });

  it('starts with a complete configuration: alive at once, not ready while the database is unreachable', async () => {
    const { listening } = start(PRODUCTION);
    const port = await listening;

    const live = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(live.status).toBe(200);
    const ready = await fetch(`http://127.0.0.1:${port}/api/health/ready`);
    expect(ready.status).toBe(503);
  });

  // Sous Windows, un processus ne reçoit pas de vrai SIGTERM (arrêt immédiat) : vérifié en CI (Linux).
  (process.platform === 'win32' ? it.skip : it)('closes cleanly on SIGTERM (Render redeploy) with exit code 0', async () => {
    const { child, listening, exited } = start(PRODUCTION);
    await listening;

    child.kill('SIGTERM');
    const { code, stdout } = await exited;

    expect(code).toBe(0);
    expect(stdout).toMatch(/SIGTERM/);
  });
});
