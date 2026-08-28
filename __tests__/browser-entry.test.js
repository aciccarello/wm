import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

describe('browser entry point', () => {
  /** @type {Record<string, unknown>} */
  let m;

  before(async () => {
    m = await import('../lib/index.browser.js');
  });

  it('exports discoverAndSendWebmentions', () => {
    assert.equal(typeof m.discoverAndSendWebmentions, 'function');
  });

  it('exports discoverEndpoint', () => {
    assert.equal(typeof m.discoverEndpoint, 'function');
  });

  it('exports sendWebmention', () => {
    assert.equal(typeof m.sendWebmention, 'function');
  });

  it('exports fetchLatestPostDate', () => {
    assert.equal(typeof m.fetchLatestPostDate, 'function');
  });

  it('exports clearEndpointCache', () => {
    assert.equal(typeof m.clearEndpointCache, 'function');
  });

  it('does not export the legacy Webmention class or a default export', () => {
    assert.equal(
      m.Webmention,
      undefined,
      'Webmention class should not be in browser entry'
    );
    assert.equal(m.default, undefined, 'no default export in browser entry');
  });
});
