import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const require = createRequire(import.meta.url);
const execFileAsync = promisify(execFile);

describe('CJS legacy wrapper', () => {
  it('can be require()d and returns a Webmention class', () => {
    const Webmention = require('../lib/index.cjs');
    assert.equal(
      typeof Webmention,
      'function',
      'default export should be a constructor'
    );
    const wm = new Webmention({ send: false });
    assert.ok(typeof wm.fetch === 'function', 'instance should have fetch()');
    assert.ok(typeof wm.load === 'function', 'instance should have load()');
    assert.ok(
      typeof wm.on === 'function',
      'instance should be an EventEmitter'
    );
  });

  it('emits a DEP_WEBMENTION_CJS deprecation warning when require()d', async () => {
    // Use a child process to guarantee the module is freshly loaded
    const script = `
      process.on('warning', (w) => {
        if (w.code === 'DEP_WEBMENTION_CJS') process.exit(0);
      });
      require(${JSON.stringify(new URL('../lib/index.cjs', import.meta.url).pathname)});
      setTimeout(() => process.exit(1), 500);
    `;
    const { status } = await execFileAsync('node', ['--eval', script], {
      encoding: 'utf8',
    })
      .then(() => ({ status: 0 }))
      .catch((e) => ({ status: e.code }));
    assert.equal(
      status,
      0,
      'DEP_WEBMENTION_CJS warning should be emitted on require()'
    );
  });

  it('named Webmention export also works', () => {
    const { Webmention } = require('../lib/index.cjs');
    assert.equal(typeof Webmention, 'function');
  });

  it('emits error event when ESM load fails', async () => {
    // The CJS wrapper defers load to an async ESM import.
    // If _ready rejects (simulated by overriding the load promise), errors should
    // surface as error events rather than being silently swallowed.
    // Note: this is a white-box test that relies on the internal _ready property name.
    // If the CJS wrapper internals change, update this test accordingly.
    const Webmention = require('../lib/index.cjs');
    const wm = new Webmention({ send: false });

    // Inject a failing _ready promise to simulate ESM load failure.
    // Attach .catch(() => {}) immediately to prevent an unhandled rejection
    // warning before wm.fetch() has a chance to attach its own error handler.
    const rejected = Promise.reject(new Error('simulated ESM load failure'));
    rejected.catch(() => {}); // suppress unhandled rejection
    wm._ready = rejected;

    const err = await new Promise((resolve) => {
      wm.on('error', resolve);
      wm.fetch('https://example.com/');
    });
    assert.ok(err instanceof Error);
    assert.match(err.message, /simulated ESM load failure/);
  });
});
