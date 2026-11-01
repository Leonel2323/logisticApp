// Réglages HTTP selon l'environnement : le développement reste tel quel, la production se resserre.
const { corsOptions, trustProxySetting, logFormat } = require('../http');

describe('corsOptions', () => {
  it('stays open outside production, as before (any origin, exported file names readable)', () => {
    for (const nodeEnv of ['development', 'test', undefined]) {
      expect(corsOptions({ nodeEnv, corsOrigins: 'https://fortrans.example', appPublicUrl: 'http://localhost:5173' })).toEqual({
        exposedHeaders: ['Content-Disposition'],
      });
    }
  });

  it('accepts only the listed origins in production, without trailing slashes', () => {
    expect(corsOptions({ nodeEnv: 'production', corsOrigins: ' https://fortrans.example/ , https://www.fortrans.example ', appPublicUrl: 'x' })).toEqual({
      exposedHeaders: ['Content-Disposition'],
      origin: ['https://fortrans.example', 'https://www.fortrans.example'],
    });
  });

  it('falls back to the public address of the application in production', () => {
    expect(corsOptions({ nodeEnv: 'production', corsOrigins: '', appPublicUrl: 'https://fortrans.example' }).origin).toEqual([
      'https://fortrans.example',
    ]);
  });
});

describe('trustProxySetting', () => {
  it('trusts no proxy by default (local development: the address is the real one)', () => {
    for (const value of [undefined, '', '  ', 'false', '0']) expect(trustProxySetting(value)).toBe(false);
  });

  it('trusts a number of hops, never every forwarded address (it could be forged)', () => {
    expect(trustProxySetting('1')).toBe(1);
    expect(trustProxySetting('2')).toBe(2);
    expect(trustProxySetting('true')).toBe(1);
  });

  it('passes a list of trusted addresses through', () => {
    expect(trustProxySetting('loopback, 10.0.0.0/8')).toBe('loopback, 10.0.0.0/8');
  });
});

describe('logFormat', () => {
  it('keeps the coloured development log locally and a standard log in production', () => {
    expect(logFormat('development')).toBe('dev');
    expect(logFormat(undefined)).toBe('dev');
    expect(logFormat('production')).toBe('combined');
  });
});
