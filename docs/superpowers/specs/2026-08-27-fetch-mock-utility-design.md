# Design: Test Fetch Mock Utility

**Date:** 2026-08-27
**Status:** Draft

## Overview

Eliminate repeated fetch-mocking boilerplate across the test suite by introducing a shared helper file. The current code has three repeated patterns:

1. `globalThis.fetch` manual save/restore inside `try/finally` blocks — appears in 9 tests across 4 files
2. Duplicate `mockFetch({ headers, body, url })` helper — identical in `discover.test.js` and `discover-rocks.test.js`
3. `t.mock.fn()` wrapping of fetch for call inspection — 3 tests in `send.test.js` and `index.test.js`

## Goals

- Eliminate all `const originalFetch = globalThis.fetch; try { ... } finally { globalThis.fetch = originalFetch; }` patterns
- Provide call inspection (call count, arguments) without manual `t.mock.fn()` wrappers
- Provide a shared `mockResponseFetch` factory for `_fetch`-injectable tests
- All 53 currently passing tests continue to pass with identical semantics

## Non-goals

- Changes to any `lib/` source files
- New test coverage (this is purely a refactor)
- New dependencies

---

## New File: `__tests__/helpers/fetch-mock.js`

```js
/**
 * Installs a mock on globalThis.fetch for the duration of a test.
 * Auto-restored when the test ends via node:test's t.mock.method().
 *
 * @param {import('node:test').TestContext} t - test context from node:test
 * @param {(url: string, opts?: RequestInit) => Response | object} handler - fetch handler
 * @returns {import('node:test').MockFunctionContext} mock with .calls for inspection
 */
export function setupFetch(t, handler) {
  return t.mock.method(globalThis, 'fetch', handler);
}

/**
 * Builds a lightweight Response-like mock for use with the _fetch injectable
 * in lib/discover.js. Not a real Response — returns an object matching the
 * interface discover.js expects: { ok, url, headers.get(), text() }.
 *
 * @param {object} [opts]
 * @param {Record<string, string>} [opts.headers] - response headers (keys lowercased)
 * @param {string} [opts.body] - response body text
 * @param {string} [opts.url] - override response URL (defaults to the requested URL)
 * @returns {(targetUrl: string) => Promise<object>}
 */
export function mockResponseFetch({ headers = {}, body = '', url } = {}) {
  return async (targetUrl) => ({
    ok: true,
    url: url ?? targetUrl,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => body,
  });
}
```

### `setupFetch` details

- Uses `t.mock.method(globalThis, 'fetch', handler)` — auto-restores at test end, no `try/finally` needed
- Verified: `globalThis.fetch` is configurable and writable in Node 22+ (`Object.getOwnPropertyDescriptor` confirms `configurable: true, writable: true`)
- Returns the mock object; callers access `mock.calls[N].arguments` for call inspection
- The handler receives `(url, opts)` matching the native `fetch` signature; can return a real `Response` or any compatible object

### `mockResponseFetch` details

- Used exclusively with `opts._fetch` injection in `discoverEndpoint()` tests
- Returns the lightweight shape `discover.js` expects, not a real `Response`
- Header lookup is case-insensitive via `name.toLowerCase()`
- Replaces the identical `mockFetch` helper currently duplicated in `discover.test.js` and `discover-rocks.test.js`

---

## Migration: Existing Test Files

### `__tests__/send.test.js`

Three tests currently use `t.mock.fn()` + save/restore. Replace with `setupFetch`.

Call inspection changes from:
```js
let capturedRequest = null;
const mockFetch = t.mock.fn(async (url, opts) => { capturedRequest = { url, opts }; return ...; });
globalThis.fetch = mockFetch;
// ...
assert.equal(capturedRequest.opts.method, 'POST');
```
To:
```js
const mock = setupFetch(t, async () => ({ ok: true, status: 202 }));
// ...
const [, opts] = mock.calls[0].arguments;
assert.equal(opts.method, 'POST');
```

### `__tests__/fetch.test.js`

Two HTTP tests use save/restore. Replace with `setupFetch`. Remove the dead `beforeEach(() => mock.restoreAll())` — it does nothing since the mocks are manual property assignments, not `mock`-registered. The two local file tests are unchanged.

### `__tests__/index.test.js`

Four tests use save/restore. Replace with `setupFetch`. The URL-routing logic moves into the handler callback passed to `setupFetch`. 

The limit test currently uses a manual `callCount` variable and a `wrappedFetch` closure to intercept only the first call. Replace with a stateful handler that checks `mock.calls.length` — or more simply, an index-based closure:

```js
let callCount = 0;
const mock = setupFetch(t, async (url) => {
  callCount++;
  if (callCount === 1) return new Response(html, {});
  return new Response('<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>', {});
});
```

### `__tests__/legacy.test.js`

One test uses save/restore. Replace with `setupFetch`.

### `__tests__/discover.test.js`

No `globalThis.fetch` usage. Replace the local `mockFetch` helper definition with an import of `mockResponseFetch` from `../helpers/fetch-mock.js`. Rename all call-sites from `mockFetch(...)` to `mockResponseFetch(...)` throughout the file.

### `__tests__/discover-rocks.test.js`

Same as `discover.test.js`: replace local `mockFetch` definition with import of `mockResponseFetch`. Rename all call-sites from `mockFetch(...)` to `mockResponseFetch(...)`.

---

## Unchanged Files

- `__tests__/ignored.test.js` — no fetch usage, no changes
- `__tests__/parse.test.js` — uses `_fetchPage` injection only, no `globalThis.fetch`, no changes
- All `lib/` source files — no changes

---

## Verification

After migration: `npm test` must pass with 53 passing, 2 todo, 0 failing — identical to pre-migration.
