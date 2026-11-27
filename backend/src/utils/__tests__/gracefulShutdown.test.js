const { EventEmitter } = require('events');
const { createShutdown, registerShutdown } = require('../gracefulShutdown');

function fakes({ closeError = null, closeLater = false } = {}) {
  const calls = [];
  let finishClose;
  const server = {
    close: jest.fn((callback) => {
      calls.push('server.close');
      finishClose = () => callback(closeError);
      if (!closeLater) finishClose();
    }),
    closeIdleConnections: jest.fn(() => calls.push('closeIdleConnections')),
  };
  const db = { destroy: jest.fn(async () => calls.push('db.destroy')) };
  const log = { info: jest.fn(), error: jest.fn() };
  const exit = jest.fn((code) => calls.push(`exit ${code}`));
  const timer = { unref: jest.fn() };
  const setTimer = jest.fn(() => timer);
  return { server, db, log, exit, timer, setTimer, calls, finish: () => finishClose() };
}

describe('createShutdown', () => {
  it('stops taking requests, waits for those in progress, closes the database, then exits with 0', async () => {
    const f = fakes();
    const shutdown = createShutdown({ server: f.server, db: f.db, log: f.log, exit: f.exit, setTimer: f.setTimer });

    await shutdown('SIGTERM');

    expect(f.calls).toEqual(['server.close', 'closeIdleConnections', 'db.destroy', 'exit 0']);
    expect(f.log.info).toHaveBeenCalledWith(expect.stringContaining('SIGTERM'));
  });

  it('forces the exit (code 1) if the requests do not end in time, without keeping the process alive', async () => {
    const f = fakes({ closeLater: true });
    const shutdown = createShutdown({ server: f.server, db: f.db, log: f.log, exit: f.exit, setTimer: f.setTimer, timeoutMs: 8000 });

    shutdown('SIGTERM');
    expect(f.setTimer).toHaveBeenCalledWith(expect.any(Function), 8000);
    expect(f.timer.unref).toHaveBeenCalled();

    f.setTimer.mock.calls[0][0]();
    expect(f.exit).toHaveBeenCalledWith(1);
    expect(f.log.error).toHaveBeenCalled();
  });

  it('exits with 1 when the server cannot close', async () => {
    const f = fakes({ closeError: new Error('Server is not running.') });
    const shutdown = createShutdown({ server: f.server, db: f.db, log: f.log, exit: f.exit, setTimer: f.setTimer });

    await shutdown('SIGINT');

    expect(f.exit).toHaveBeenCalledWith(1);
    expect(f.db.destroy).toHaveBeenCalled();
  });

  it('exits with 1 when the database cannot close', async () => {
    const f = fakes();
    f.db.destroy.mockRejectedValue(new Error('pool'));
    const shutdown = createShutdown({ server: f.server, db: f.db, log: f.log, exit: f.exit, setTimer: f.setTimer });

    await shutdown('SIGTERM');

    expect(f.exit).toHaveBeenCalledWith(1);
  });

  it('runs once even if the signal arrives twice', async () => {
    const f = fakes();
    const shutdown = createShutdown({ server: f.server, db: f.db, log: f.log, exit: f.exit, setTimer: f.setTimer });

    await Promise.all([shutdown('SIGTERM'), shutdown('SIGTERM')]);

    expect(f.server.close).toHaveBeenCalledTimes(1);
    expect(f.exit).toHaveBeenCalledTimes(1);
  });
});

describe('registerShutdown', () => {
  it('listens to SIGTERM (Render, redeploy) and SIGINT (Ctrl+C)', () => {
    const proc = new EventEmitter();
    const shutdown = jest.fn();

    registerShutdown(proc, shutdown);
    proc.emit('SIGTERM');
    proc.emit('SIGINT');

    expect(shutdown.mock.calls).toEqual([['SIGTERM'], ['SIGINT']]);
  });
});
