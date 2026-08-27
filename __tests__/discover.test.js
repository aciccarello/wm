import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Creates a mock fetch function that returns given headers and body.
 * @param {{ headers?: Record<string,string>, body?: string, url?: string }} opts
 */
function mockFetch(opts = {}) {
  return async (url) => ({
    ok: true,
    url: opts.url ?? url,
    headers: {
      get: (name) => opts.headers?.[name.toLowerCase()] ?? null,
    },
    text: async () => opts.body ?? '',
  });
}

describe('discoverEndpoint', () => {
  beforeEach(async () => {
    // Clear the module cache between tests by re-importing with cache bust
    // Note: node:test doesn't auto-reset module cache; we use _fetch injection
  });

  it('discovers endpoint from Link header', async () => {
    const { discoverEndpoint } = await import('../lib/discover.js');
    const fetch = mockFetch({
      headers: { link: '<https://endpoint.com/wm>; rel="webmention"' },
    });
    const result = await discoverEndpoint('https://target.com/post', { _fetch: fetch });
    assert.ok(result);
    assert.equal(result.endpoint, 'https://endpoint.com/wm');
    assert.equal(result.target, 'https://target.com/post');
  });

  it('discovers endpoint from HTML rel=webmention link tag', async () => {
    const { discoverEndpoint } = await import('../lib/discover.js');
    const fetch = mockFetch({
      body: '<html><head><link rel="webmention" href="https://wm.example.com/endpoint"></head></html>',
      url: 'https://target.com/post',
    });
    const result = await discoverEndpoint('https://target.com/post-2', { _fetch: fetch });
    assert.ok(result);
    assert.equal(result.endpoint, 'https://wm.example.com/endpoint');
  });

  it('returns null for ignored hosts', async () => {
    const { discoverEndpoint } = await import('../lib/discover.js');
    const ignoredHosts = new Set(['.github.com']);
    const result = await discoverEndpoint('https://github.com/user/repo', { ignoredHosts });
    assert.equal(result, null);
  });

  it('returns null when no webmention endpoint found', async () => {
    const { discoverEndpoint } = await import('../lib/discover.js');
    const fetch = mockFetch({ body: '<html><body>no webmention</body></html>' });
    const result = await discoverEndpoint('https://no-wm.com/page', { _fetch: fetch });
    assert.equal(result, null);
  });

  it('prefers Link header over HTML when both present', async () => {
    const { discoverEndpoint } = await import('../lib/discover.js');
    const fetch = mockFetch({
      headers: { link: '<https://header-endpoint.com/wm>; rel="webmention"' },
      body: '<html><head><link rel="webmention" href="https://html-endpoint.com/wm"></head></html>',
      url: 'https://target.com/post',
    });
    const result = await discoverEndpoint('https://target.com/post-prefer-header', { _fetch: fetch });
    assert.equal(result?.endpoint, 'https://header-endpoint.com/wm');
  });
});
