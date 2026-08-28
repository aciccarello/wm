/**
 * @file __tests__/helpers/fetch-mock.js
 * Shared fetch mocking utilities for node:test test suites.
 */

/**
 * Installs a mock on globalThis.fetch for the duration of a single test.
 * Automatically restored when the test ends — no try/finally needed.
 *
 * Call inspection: mock.calls[N].arguments is [url, opts].
 *
 * @param {import('node:test').TestContext} t - the test context passed to it()
 * @param {(url: string, opts?: RequestInit) => Response | object} handler
 * @returns {import('node:test').MockFunctionContext}
 *
 * @example
 * it('sends POST', async (t) => {
 *   const mock = setupFetch(t, async () => new Response('', { status: 202 }));
 *   await sendWebmention('https://s.com/', 'https://t.com/', 'https://ep.com/');
 *   const [, opts] = mock.calls[0].arguments;
 *   assert.equal(opts.method, 'POST');
 * });
 */
export function setupFetch(t, handler) {
  return t.mock.method(globalThis, 'fetch', handler).mock;
}

/**
 * Builds a lightweight Response-like object for use with the fetchWrapper option
 * parameter in lib/discover.js. This is NOT a real Response — it only
 * implements the interface that discoverEndpoint() uses: ok, url,
 * headers.get(), and text().
 *
 * @param {object} [opts]
 * @param {Record<string, string>} [opts.headers] - response headers (keys case-insensitive)
 * @param {string} [opts.body] - response body text
 * @param {string} [opts.url] - final URL after redirects (defaults to the requested URL)
 * @returns {(targetUrl: string) => Promise<object>}
 *
 * @example
 * const result = await discoverEndpoint('https://target.com/post', {
 *   fetchWrapper: mockResponseFetch({
 *     headers: { link: '<https://wm.example.com>; rel="webmention"' },
 *   }),
 * });
 */
export function mockResponseFetch({ headers = {}, body = '', url } = {}) {
  return async (targetUrl) => ({
    ok: true,
    url: url ?? targetUrl,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => body,
  });
}
