'use strict';

/**
 * CommonJS compatibility wrapper for the legacy Webmention EventEmitter class.
 *
 * Only the legacy Webmention class is available via require(). For the full API
 * including discoverAndSendWebmentions, discoverEndpoint, and sendWebmention,
 * use ESM import instead:
 *
 *   import { discoverAndSendWebmentions } from '@aciccarello/webmention';
 *   // or with dynamic import in CJS:
 *   const { discoverAndSendWebmentions } = await import('@aciccarello/webmention');
 */

process.emitWarning(
  'The CJS (require()) interface of @aciccarello/webmention is deprecated and only ' +
  'exposes the legacy Webmention class. Migrate to ESM (import) to access the full API.',
  { type: 'DeprecationWarning', code: 'DEP_WEBMENTION_CJS' }
);

const _load = import('./index.js');

class Webmention {
  constructor(opts) {
    this._opts = opts;
    this._instance = null;
    this._pending = [];
    this._ready = _load.then(({ Webmention: W }) => {
      const instance = new W(opts);
      // Replay any event listeners registered before the instance was ready
      for (const [event, handler] of this._pending) {
        instance.on(event, handler);
      }
      this._instance = instance;
    });
  }

  on(event, handler) {
    if (this._instance) {
      this._instance.on(event, handler);
    } else {
      this._pending.push([event, handler]);
    }
    return this;
  }

  emit(event, ...args) {
    if (this._instance) {
      this._instance.emit(event, ...args);
    }
  }

  fetch(url) {
    const self = this;
    this._ready
      .then(() => this._instance.fetch(url))
      .catch((err) => process.nextTick(() => self.emit('error', err)));
  }

  load(html) {
    const self = this;
    this._ready
      .then(() => this._instance.load(html))
      .catch((err) => process.nextTick(() => self.emit('error', err)));
  }

  get mentions() { return this._instance?.mentions ?? []; }
  get endpoints() { return this._instance?.endpoints ?? []; }
  get url() { return this._instance?.url ?? ''; }
}

module.exports = Webmention;
module.exports.Webmention = Webmention;
