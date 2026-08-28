import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { discoverEndpoint } from '../lib/discover.js';
import { mockResponseFetch } from './helpers/fetch-mock.js';

describe('discoverEndpoint', () => {
  it('discovers endpoint from Link header', async () => {
    const result = await discoverEndpoint('https://target.com/post', {
      _fetch: mockResponseFetch({
        headers: { link: '<https://endpoint.com/wm>; rel="webmention"' },
      }),
    });
    assert.ok(result);
    assert.equal(result.endpoint, 'https://endpoint.com/wm');
    assert.equal(result.target, 'https://target.com/post');
  });

  it('discovers endpoint from HTML rel=webmention link tag', async () => {
    const result = await discoverEndpoint('https://target.com/post-2', {
      _fetch: mockResponseFetch({
        body: '<html><body><link rel="webmention" href="https://wm.example.com/endpoint"></body></html>',
        url: 'https://target.com/post',
      }),
    });
    assert.ok(result);
    assert.equal(result.endpoint, 'https://wm.example.com/endpoint');
  });

  it('returns null for ignored hosts', async () => {
    const ignoredHosts = new Set(['.github.com']);
    const result = await discoverEndpoint('https://github.com/user/repo', { ignoredHosts });
    assert.equal(result, null);
  });

  it('returns null when no webmention endpoint found', async () => {
    const result = await discoverEndpoint('https://no-wm.com/page', {
      _fetch: mockResponseFetch({ body: '<html><body>no webmention</body></html>' }),
    });
    assert.equal(result, null);
  });

  it('prefers Link header over HTML when both present', async () => {
    const result = await discoverEndpoint('https://target.com/post-prefer-header', {
      _fetch: mockResponseFetch({
        headers: { link: '<https://header-endpoint.com/wm>; rel="webmention"' },
        body: '<html><body><link rel="webmention" href="https://html-endpoint.com/wm"></body></html>',
        url: 'https://target.com/post',
      }),
    });
    assert.equal(result?.endpoint, 'https://header-endpoint.com/wm');
  });

  it('recognises http://webmention.org/ as a legacy rel alias in Link headers', async () => {
    const result = await discoverEndpoint('https://target.com/legacy', {
      _fetch: mockResponseFetch({
        headers: { link: '<https://endpoint.com/wm>; rel="http://webmention.org/"' },
      }),
    });
    assert.ok(result);
    assert.equal(result.endpoint, 'https://endpoint.com/wm');
  });
});
