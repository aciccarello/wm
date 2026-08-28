import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('browser entry point', () => {
  it('exports discoverAndSendWebmentions', async () => {
    const m = await import('../lib/index.browser.js');
    assert.equal(typeof m.discoverAndSendWebmentions, 'function');
  });

  it('exports discoverEndpoint', async () => {
    const m = await import('../lib/index.browser.js');
    assert.equal(typeof m.discoverEndpoint, 'function');
  });

  it('exports sendWebmention', async () => {
    const m = await import('../lib/index.browser.js');
    assert.equal(typeof m.sendWebmention, 'function');
  });

  it('exports getLatestPostDate', async () => {
    const m = await import('../lib/index.browser.js');
    assert.equal(typeof m.getLatestPostDate, 'function');
  });

  it('exports clearEndpointCache', async () => {
    const m = await import('../lib/index.browser.js');
    assert.equal(typeof m.clearEndpointCache, 'function');
  });

  it('does not export the legacy Webmention class', async () => {
    const m = await import('../lib/index.browser.js');
    assert.equal(
      m.Webmention,
      undefined,
      'Webmention class should not be in browser entry'
    );
    assert.equal(m.default, undefined, 'no default export in browser entry');
  });
});
