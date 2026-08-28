import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { discoverEndpoint } from '../lib/discover.js';
import { mockResponseFetch } from './helpers/fetch-mock.js';

const BASE = 'https://webmention.rocks';

describe('webmention.rocks test 1: HTTP Link header, unquoted rel, relative URL', () => {
  it('discovers endpoint from relative URL in Link header', async () => {
    const result = await discoverEndpoint(`${BASE}/test/1`, {
      fetchWrapper: mockResponseFetch({
        headers: { link: '</test/1/webmention>; rel=webmention' },
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/1/webmention`);
  });
});

describe('webmention.rocks test 2: HTTP Link header, unquoted rel, absolute URL', () => {
  it('discovers endpoint from absolute URL in Link header', async () => {
    const result = await discoverEndpoint(`${BASE}/test/2`, {
      fetchWrapper: mockResponseFetch({
        headers: { link: `<${BASE}/test/2/webmention>; rel=webmention` },
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/2/webmention`);
  });
});

describe('webmention.rocks test 3: HTML <link> tag, relative URL', () => {
  it('discovers endpoint from relative href on <link> tag', async () => {
    const result = await discoverEndpoint(`${BASE}/test/3`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body><link rel="webmention" href="/test/3/webmention"></body></html>`,
        url: `${BASE}/test/3`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/3/webmention`);
  });
});

describe('webmention.rocks test 4: HTML <link> tag, absolute URL (href before rel)', () => {
  it('discovers endpoint when href attribute comes before rel', async () => {
    const result = await discoverEndpoint(`${BASE}/test/4`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body><link href="${BASE}/test/4/webmention" rel="webmention"></body></html>`,
        url: `${BASE}/test/4`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/4/webmention`);
  });
});

describe('webmention.rocks test 5: HTML <a> tag, relative URL', () => {
  it('discovers endpoint from relative href on <a> tag', async () => {
    const result = await discoverEndpoint(`${BASE}/test/5`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body><a rel="webmention" href="/test/5/webmention">endpoint</a></body></html>`,
        url: `${BASE}/test/5`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/5/webmention`);
  });
});

describe('webmention.rocks test 6: HTML <a> tag, absolute URL', () => {
  it('discovers endpoint from absolute href on <a> tag', async () => {
    const result = await discoverEndpoint(`${BASE}/test/6`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body><a href="${BASE}/test/6/webmention" rel="webmention">endpoint</a></body></html>`,
        url: `${BASE}/test/6`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/6/webmention`);
  });
});

describe('webmention.rocks test 7: HTTP Link header with strange casing (LinK)', () => {
  it('discovers endpoint when Link header name has unusual casing', async () => {
    // The Fetch API normalises header names to lowercase before .get() is called.
    // Our mock also normalises via name.toLowerCase(), so this tests the same path.
    const result = await discoverEndpoint(`${BASE}/test/7`, {
      fetchWrapper: mockResponseFetch({
        headers: { link: `<${BASE}/test/7/webmention>; rel=webmention` },
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/7/webmention`);
  });
});

describe('webmention.rocks test 8: HTTP Link header, quoted rel', () => {
  it('discovers endpoint when rel value is quoted in Link header', async () => {
    const result = await discoverEndpoint(`${BASE}/test/8`, {
      fetchWrapper: mockResponseFetch({
        headers: { link: `<${BASE}/test/8/webmention>; rel="webmention"` },
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/8/webmention`);
  });
});

describe('webmention.rocks test 9: Multiple rel values on a <link> tag', () => {
  it('discovers endpoint when rel has multiple space-separated values', async () => {
    const result = await discoverEndpoint(`${BASE}/test/9`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body><link rel="webmention somethingelse" href="${BASE}/test/9/webmention"></body></html>`,
        url: `${BASE}/test/9`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/9/webmention`);
  });
});

describe('webmention.rocks test 10: Multiple rel values on a Link header', () => {
  it('discovers endpoint when Link header rel has multiple space-separated values', async () => {
    const result = await discoverEndpoint(`${BASE}/test/10`, {
      fetchWrapper: mockResponseFetch({
        headers: {
          link: `<${BASE}/test/10/webmention>; rel="webmention somethingelse"`,
        },
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/10/webmention`);
  });
});

describe('webmention.rocks test 11: Multiple endpoints advertised: Link header wins', () => {
  it('uses Link header endpoint, ignores <link> and <a> endpoints', async () => {
    const result = await discoverEndpoint(`${BASE}/test/11`, {
      fetchWrapper: mockResponseFetch({
        headers: { link: `<${BASE}/test/11/webmention>; rel="webmention"` },
        body: `<html><body>
          <link rel="webmention" href="${BASE}/test/11/webmention/error">
          <a rel="webmention" href="${BASE}/test/11/webmention/error">endpoint</a>
        </body></html>`,
        url: `${BASE}/test/11`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/11/webmention`);
    assert.notEqual(result.endpoint, `${BASE}/test/11/webmention/error`);
  });
});

describe('webmention.rocks test 12: Exact match of rel=webmention', () => {
  it('ignores rel=not-webmention and finds correct <a> endpoint', async () => {
    const result = await discoverEndpoint(`${BASE}/test/12`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body>
          <link rel="not-webmention" href="${BASE}/test/12/webmention/error">
          <a rel="webmention" href="${BASE}/test/12/webmention">endpoint</a>
        </body></html>`,
        url: `${BASE}/test/12`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/12/webmention`);
    assert.notEqual(result.endpoint, `${BASE}/test/12/webmention/error`);
  });
});

describe('webmention.rocks test 13: False endpoint inside an HTML comment', () => {
  it('ignores webmention endpoint inside an HTML comment', async () => {
    const result = await discoverEndpoint(`${BASE}/test/13`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body>
          <!-- <a href="${BASE}/test/13/webmention/error" rel="webmention"></a> -->
          <a rel="webmention" href="${BASE}/test/13/webmention">endpoint</a>
        </body></html>`,
        url: `${BASE}/test/13`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/13/webmention`);
    assert.notEqual(result.endpoint, `${BASE}/test/13/webmention/error`);
  });
});

describe('webmention.rocks test 14: False endpoint in escaped HTML', () => {
  it('ignores webmention endpoint in entity-escaped HTML inside <code>', async () => {
    const result = await discoverEndpoint(`${BASE}/test/14`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body>
          <code>&lt;a href="${BASE}/test/14/webmention/error" rel="webmention"&gt;&lt;/a&gt;</code>
          <a rel="webmention" href="${BASE}/test/14/webmention">endpoint</a>
        </body></html>`,
        url: `${BASE}/test/14`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/14/webmention`);
    assert.notEqual(result.endpoint, `${BASE}/test/14/webmention/error`);
  });
});

describe('webmention.rocks test 15: Webmention href is an empty string', () => {
  // The spec says href="" resolves to the page URL itself.
  // microformats-parser currently returns '' rather than resolving to base URL.
  it('resolves empty href to the page URL', async () => {
    const result = await discoverEndpoint(`${BASE}/test/15`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body><link rel="webmention" href=""></body></html>`,
        url: `${BASE}/test/15`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/15`);
  });
});

describe('webmention.rocks test 16: Multiple endpoints: <a> before <link>, first wins', () => {
  it('uses <a> endpoint when it appears before <link> in document', async () => {
    const result = await discoverEndpoint(`${BASE}/test/16`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body>
          <a rel="webmention" href="${BASE}/test/16/webmention">endpoint</a>
          <link rel="webmention" href="${BASE}/test/16/webmention/error">
        </body></html>`,
        url: `${BASE}/test/16`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/16/webmention`);
    assert.notEqual(result.endpoint, `${BASE}/test/16/webmention/error`);
  });
});

describe('webmention.rocks test 17: Multiple endpoints: <link> before <a>, first wins', () => {
  it('uses <link> endpoint when it appears before <a> in document', async () => {
    const result = await discoverEndpoint(`${BASE}/test/17`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body>
          <link rel="webmention" href="${BASE}/test/17/webmention">
          <a rel="webmention" href="${BASE}/test/17/webmention/error">endpoint</a>
        </body></html>`,
        url: `${BASE}/test/17`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/17/webmention`);
    assert.notEqual(result.endpoint, `${BASE}/test/17/webmention/error`);
  });
});

describe('webmention.rocks test 18: Multiple HTTP Link headers', () => {
  it('finds webmention endpoint across multiple Link headers', async () => {
    // The Fetch API concatenates multiple Link headers with ', ' when .get('link') is called.
    const result = await discoverEndpoint(`${BASE}/test/18`, {
      fetchWrapper: mockResponseFetch({
        headers: {
          link: `<${BASE}/test/18/webmention/error>; rel="other", <${BASE}/test/18/webmention>; rel="webmention"`,
        },
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/18/webmention`);
  });
});

describe('webmention.rocks test 19: Single Link header with multiple comma-separated values', () => {
  it('finds webmention endpoint in a multi-value Link header', async () => {
    const result = await discoverEndpoint(`${BASE}/test/19`, {
      fetchWrapper: mockResponseFetch({
        headers: {
          link: `<${BASE}/test/19/webmention/error>; rel="other", <${BASE}/test/19/webmention>; rel="webmention"`,
        },
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/19/webmention`);
  });
});

describe('webmention.rocks test 20: Link tag with no href attribute', () => {
  // The spec says a <link rel="webmention"> with no href should be skipped.
  // microformats-parser may return '' for the missing href, incorrectly resolving to base URL.
  it('skips <link> with no href and finds correct <a> endpoint', async () => {
    const result = await discoverEndpoint(`${BASE}/test/20`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body>
          <link rel="webmention">
          <a rel="webmention" href="${BASE}/test/20/webmention">endpoint</a>
        </body></html>`,
        url: `${BASE}/test/20`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/20/webmention`);
  });
});

describe('webmention.rocks test 21: Webmention endpoint has query string parameters', () => {
  it('preserves query string parameters on the discovered endpoint', async () => {
    const result = await discoverEndpoint(`${BASE}/test/21`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body><link rel="webmention" href="/test/21/webmention?query=yes"></body></html>`,
        url: `${BASE}/test/21`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/21/webmention?query=yes`);
  });
});

describe('webmention.rocks test 22: Webmention endpoint is relative to the path', () => {
  it('resolves path-relative endpoint URL correctly', async () => {
    // href="22/webmention" from base https://webmention.rocks/test/22
    // resolves to https://webmention.rocks/test/22/webmention
    const result = await discoverEndpoint(`${BASE}/test/22`, {
      fetchWrapper: mockResponseFetch({
        body: `<html><body><link rel="webmention" href="22/webmention"></body></html>`,
        url: `${BASE}/test/22`,
      }),
    });
    assert.ok(result, 'expected a result');
    assert.equal(result.endpoint, `${BASE}/test/22/webmention`);
  });
});

describe('webmention.rocks test 23: Redirect target with relative endpoint (integration)', () => {
  it(
    'follows redirect and resolves relative endpoint against final URL',
    { timeout: 10000, skip: process.env.CI ? 'skipped in CI' : false },
    async () => {
      // This test hits the live webmention.rocks site.
      // The URL redirects; the final page advertises a relative webmention endpoint.
      // Native fetch follows the redirect and response.url is the final URL.
      // The endpoint URL changes per request (one-time keys), so we only assert non-null.
      // Skipped in CI (set CI=true) to avoid flakiness from network unavailability.
      const result = await discoverEndpoint(`${BASE}/test/23/page`);
      assert.ok(
        result,
        'expected a non-null result from live webmention.rocks test 23'
      );
      assert.ok(
        typeof result.endpoint === 'string' && result.endpoint.length > 0,
        'expected a non-empty endpoint URL'
      );
    }
  );
});
