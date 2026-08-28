import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { discoverEndpoint } from '../lib/discover.js';
import { mockResponseFetch } from './helpers/fetch-mock.js';

describe('discoverEndpoint', () => {
  it('discovers endpoint from Link header', async () => {
    const result = await discoverEndpoint('https://target.com/post', {
      fetchWrapper: mockResponseFetch({
        headers: { link: '<https://endpoint.com/wm>; rel="webmention"' },
      }),
    });
    assert.ok(result);
    assert.equal(result.endpoint, 'https://endpoint.com/wm');
    assert.equal(result.target, 'https://target.com/post');
  });

  it('discovers endpoint from HTML rel=webmention link tag', async () => {
    const result = await discoverEndpoint('https://target.com/post-2', {
      fetchWrapper: mockResponseFetch({
        body: '<html><body><link rel="webmention" href="https://wm.example.com/endpoint"></body></html>',
        url: 'https://target.com/post-2',
      }),
    });
    assert.ok(result);
    assert.equal(result.endpoint, 'https://wm.example.com/endpoint');
  });

  it('returns null for ignored hosts', async () => {
    const ignoredHosts = new Set(['.github.com']);
    const result = await discoverEndpoint('https://github.com/user/repo', {
      ignoredHosts,
    });
    assert.equal(result, null);
  });

  it('returns null when no webmention endpoint found', async () => {
    const result = await discoverEndpoint('https://no-wm.com/page', {
      fetchWrapper: mockResponseFetch({
        body: '<html><body>no webmention</body></html>',
      }),
    });
    assert.equal(result, null);
  });

  it('prefers Link header over HTML when both present', async () => {
    const result = await discoverEndpoint(
      'https://target.com/post-prefer-header',
      {
        fetchWrapper: mockResponseFetch({
          headers: {
            link: '<https://header-endpoint.com/wm>; rel="webmention"',
          },
          body: '<html><body><link rel="webmention" href="https://html-endpoint.com/wm"></body></html>',
          url: 'https://target.com/post',
        }),
      }
    );
    assert.equal(result?.endpoint, 'https://header-endpoint.com/wm');
  });

  it('recognises http://webmention.org/ as a legacy rel alias in Link headers', async () => {
    const result = await discoverEndpoint('https://target.com/legacy', {
      fetchWrapper: mockResponseFetch({
        headers: {
          link: '<https://endpoint.com/wm>; rel="http://webmention.org/"',
        },
      }),
    });
    assert.ok(result);
    assert.equal(result.endpoint, 'https://endpoint.com/wm');
  });

  it('returns null when the target fetch throws a network error', async () => {
    const result = await discoverEndpoint(
      'https://unreachable.example.com/post',
      {
        fetchWrapper: async () => {
          throw new Error('network error');
        },
      }
    );
    assert.equal(result, null);
  });

  it('blocks localhost by default', async () => {
    const result = await discoverEndpoint('http://localhost/admin', {
      fetchWrapper: mockResponseFetch({
        body: '<html><body><link rel="webmention" href="/wm"></body></html>',
      }),
    });
    assert.equal(result, null, 'localhost should be blocked by default');
  });

  it('blocks private IPv4 addresses by default', async () => {
    for (const ip of [
      'http://192.168.1.1/',
      'http://10.0.0.1/',
      'http://172.16.0.1/',
    ]) {
      const result = await discoverEndpoint(ip, {
        fetchWrapper: mockResponseFetch({
          body: '<html><body><link rel="webmention" href="/wm"></body></html>',
        }),
      });
      assert.equal(result, null, `${ip} should be blocked by default`);
    }
  });

  it('blocks IPv6 loopback [::1] by default', async () => {
    const result = await discoverEndpoint('http://[::1]/post', {
      fetchWrapper: mockResponseFetch({
        body: '<html><body><link rel="webmention" href="/wm"></body></html>',
      }),
    });
    assert.equal(result, null, 'IPv6 loopback should be blocked by default');
  });

  it('blocks .local mDNS hostnames by default', async () => {
    const result = await discoverEndpoint('http://mydevice.local/post', {
      fetchWrapper: mockResponseFetch({
        body: '<html><body><link rel="webmention" href="/wm"></body></html>',
      }),
    });
    assert.equal(result, null, '.local hostnames should be blocked by default');
  });

  it('blocks IPv4-mapped IPv6 loopback addresses by default', async () => {
    for (const addr of [
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:7f00:1]/',
    ]) {
      const result = await discoverEndpoint(addr, {
        fetchWrapper: mockResponseFetch({
          body: '<html><body><link rel="webmention" href="/wm"></body></html>',
        }),
      });
      assert.equal(result, null, `${addr} should be blocked by default`);
    }
  });

  it('blocks file:// URLs', async () => {
    const result = await discoverEndpoint('file:///etc/passwd', {
      fetchWrapper: mockResponseFetch({
        body: '<html><body><link rel="webmention" href="/wm"></body></html>',
      }),
    });
    assert.equal(result, null, 'file:// URLs should be blocked');
  });

  it('returns null for relative paths (not valid URLs)', async () => {
    // discoverEndpoint returns null for invalid URLs rather than throwing
    const result = await discoverEndpoint('../../../etc/passwd');
    assert.equal(result, null, 'relative paths should return null');
  });

  it('normalises hex and decimal IP encodings to loopback and blocks them', async () => {
    // URL() normalises 0x7f000001 and 2130706433 both to 127.0.0.1
    for (const addr of ['http://0x7f000001/', 'http://2130706433/']) {
      const result = await discoverEndpoint(addr, {
        fetchWrapper: mockResponseFetch({
          body: '<html><body><link rel="webmention" href="/wm"></body></html>',
        }),
      });
      assert.equal(
        result,
        null,
        `${addr} should normalise to 127.0.0.1 and be blocked`
      );
    }
  });

  it('allows localhost when allowLocal is true', async () => {
    const result = await discoverEndpoint('http://localhost/post', {
      allowLocal: true,
      fetchWrapper: mockResponseFetch({
        body: '<html><body><link rel="webmention" href="http://localhost/wm"></body></html>',
        url: 'http://localhost/post',
      }),
    });
    assert.ok(
      result,
      'localhost should be discoverable when allowLocal is true'
    );
    assert.equal(result.endpoint, 'http://localhost/wm');
  });

  it('matches subdomains when ignored host entry has a leading dot', async () => {
    const ignoredHosts = new Set(['.github.com']);

    // Use spies on blocked paths to confirm fetch was NOT called (blocked, not failed)
    let subdomainFetchCalled = false;
    const subdomain = await discoverEndpoint(
      'https://gist.github.com/user/abc',
      {
        ignoredHosts,
        fetchWrapper: async () => {
          subdomainFetchCalled = true;
          return mockResponseFetch({})('https://gist.github.com/user/abc');
        },
      }
    );
    let apexFetchCalled = false;
    const apex = await discoverEndpoint('https://github.com/user/repo', {
      ignoredHosts,
      fetchWrapper: async () => {
        apexFetchCalled = true;
        return mockResponseFetch({})('https://github.com/user/repo');
      },
    });

    // For unrelated domains, confirm fetch WAS attempted (not blocked by ignore list)
    let fetchCalled = false;
    const unrelated = await discoverEndpoint('https://notgithub.com/page', {
      ignoredHosts,
      fetchWrapper: async () => {
        fetchCalled = true;
        return mockResponseFetch({ body: '<html><body>no wm</body></html>' })(
          'https://notgithub.com/page'
        );
      },
    });

    assert.equal(
      subdomain,
      null,
      'subdomains of ignored host should be skipped'
    );
    assert.equal(
      subdomainFetchCalled,
      false,
      'fetch should not be called for blocked subdomain'
    );
    assert.equal(
      apex,
      null,
      'apex domain matching ignored .host should be skipped'
    );
    assert.equal(
      apexFetchCalled,
      false,
      'fetch should not be called for blocked apex domain'
    );
    assert.ok(
      fetchCalled,
      'unrelated domain should not be skipped — fetch should have been attempted'
    );
    assert.equal(
      unrelated,
      null,
      'unrelated domain returns null because no endpoint found, not because it was ignored'
    );
    assert.equal(
      unrelated,
      null,
      'unrelated domain returns null because no endpoint found, not because it was ignored'
    );
  });

  it('returns null for invalid URLs rather than throwing', async () => {
    // #10: discoverEndpoint must not throw on bad input
    assert.equal(await discoverEndpoint('not a url'), null);
    assert.equal(await discoverEndpoint(''), null);
    assert.equal(await discoverEndpoint('../relative'), null);
  });

  it('accepts ignoredHosts as a string array', async () => {
    // #26: both string[] and Set<string> should work
    const result = await discoverEndpoint('https://example.com/post', {
      ignoredHosts: ['example.com'],
    });
    assert.equal(result, null, 'string array ignoredHosts should work');
  });

  it('blocks local addresses discovered as endpoints (SSRF prevention)', async () => {
    // #8: a malicious page advertising an internal endpoint should be blocked
    const result = await discoverEndpoint('https://attacker.com/post', {
      fetchWrapper: mockResponseFetch({
        headers: { link: '<http://localhost/admin>; rel="webmention"' },
      }),
    });
    assert.equal(
      result,
      null,
      'endpoint pointing at localhost should be blocked'
    );
  });

  it('allows local endpoint when allowLocal is true', async () => {
    const result = await discoverEndpoint('http://localhost/post', {
      allowLocal: true,
      fetchWrapper: mockResponseFetch({
        headers: { link: '<http://localhost/wm>; rel="webmention"' },
        url: 'http://localhost/post',
      }),
    });
    assert.ok(result, 'local endpoint allowed when allowLocal is true');
    assert.equal(result.endpoint, 'http://localhost/wm');
  });

  it('blocks IPv4-mapped IPv6 addresses for private ranges', async () => {
    // #2: extends beyond just loopback
    for (const addr of [
      'http://[::ffff:192.168.1.1]/',
      'http://[::ffff:10.0.0.1]/',
      'http://[::ffff:172.16.0.1]/',
    ]) {
      const result = await discoverEndpoint(addr, {
        fetchWrapper: mockResponseFetch({
          body: '<html><body><link rel="webmention" href="/wm"></body></html>',
        }),
      });
      assert.equal(result, null, `${addr} should be blocked`);
    }
  });

  it('uses fetchWrapper option to make HTTP requests', async () => {
    let called = false;
    const result = await discoverEndpoint('https://target.com/post-wrapper', {
      fetchWrapper: async (url) => {
        called = true;
        return mockResponseFetch({
          headers: { link: '<https://endpoint.com/wm>; rel="webmention"' },
        })(url);
      },
    });
    assert.ok(called, 'fetchWrapper should have been called');
    assert.ok(result);
    assert.equal(result.endpoint, 'https://endpoint.com/wm');
  });
});
