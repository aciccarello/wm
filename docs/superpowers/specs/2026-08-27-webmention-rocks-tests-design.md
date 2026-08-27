# Design: webmention.rocks Discovery Test Coverage

**Date:** 2026-08-27
**Status:** Draft

## Overview

Add comprehensive endpoint discovery tests to `@aciccarello/webmention` covering all 23 discovery test cases from [webmention.rocks](https://webmention.rocks/). Tests live in a new `__tests__/discover-rocks.test.js` file. Tests 1–22 are unit tests using mocked HTTP; Test 23 is an integration test hitting the live site.

---

## Goals

- Document and verify behaviour of `lib/discover.js` against all webmention.rocks discovery scenarios
- Surface any implementation gaps as `{ todo }` items without blocking the suite
- Leave implementation fixes for a separate task

## Non-goals

- Fixing `lib/discover.js` implementation (deferred)
- Covering webmention.rocks update/delete/receiver tests

---

## File

**New:** `__tests__/discover-rocks.test.js`

Existing `__tests__/discover.test.js` is unchanged.

---

## Test Structure

```js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { discoverEndpoint } from '../lib/discover.js';

// Helper: build a mock fetch response
function mockFetch({ headers = {}, body = '', url }) { ... }

describe('webmention.rocks test 1: HTTP Link header, unquoted rel, relative URL', () => {
  it('discovers endpoint', async () => { ... });
});
// ... one describe per test, tests 1-22
// Test 23: integration, no mock
```

---

## Mock Shape

```js
function mockFetch({ headers = {}, body = '', url }) {
  return async (targetUrl) => ({
    ok: true,
    url: url ?? targetUrl,
    headers: { get: (name) => headers[name.toLowerCase()] ?? null },
    text: async () => body,
  });
}
```

All unit tests inject `_fetch` and use `https://webmention.rocks/test/N` as both the target URL and the response's `url` field (so relative endpoints resolve correctly).

---

## Test Cases

Each test calls:
```js
const result = await discoverEndpoint('https://webmention.rocks/test/N', { _fetch: mockFetch({...}) });
assert.ok(result);
assert.equal(result.endpoint, 'https://webmention.rocks/test/N/webmention');
```

| # | Name | Mock | Expected endpoint | Notes |
|---|------|------|-------------------|-------|
| 1 | HTTP Link header, unquoted rel, relative URL | `Link: </test/1/webmention>; rel=webmention` | `https://webmention.rocks/test/1/webmention` | Relative URL resolution |
| 2 | HTTP Link header, unquoted rel, absolute URL | `Link: <https://webmention.rocks/test/2/webmention>; rel=webmention` | `https://webmention.rocks/test/2/webmention` | |
| 3 | HTML `<link>` tag, relative URL | body: `<link rel="webmention" href="/test/3/webmention">` | `https://webmention.rocks/test/3/webmention` | |
| 4 | HTML `<link>` tag, absolute URL | body: `<link href="https://webmention.rocks/test/4/webmention" rel="webmention">` | `https://webmention.rocks/test/4/webmention` | href before rel |
| 5 | HTML `<a>` tag, relative URL | body: `<a rel="webmention" href="/test/5/webmention">endpoint</a>` | `https://webmention.rocks/test/5/webmention` | |
| 6 | HTML `<a>` tag, absolute URL | body: `<a href="https://webmention.rocks/test/6/webmention" rel="webmention">endpoint</a>` | `https://webmention.rocks/test/6/webmention` | |
| 7 | HTTP Link header with strange casing (`LinK`) | headers key `link` (Fetch API normalises header names) | `https://webmention.rocks/test/7/webmention` | Native fetch normalises; mock uses lowercase key |
| 8 | HTTP Link header, quoted rel | `Link: <https://webmention.rocks/test/8/webmention>; rel="webmention"` | `https://webmention.rocks/test/8/webmention` | |
| 9 | Multiple rel values on `<link>` tag | body: `<link rel="webmention somethingelse" href="https://webmention.rocks/test/9/webmention">` | `https://webmention.rocks/test/9/webmention` | Space-separated rels |
| 10 | Multiple rel values on Link header | `Link: <https://webmention.rocks/test/10/webmention>; rel="webmention somethingelse"` | `https://webmention.rocks/test/10/webmention` | |
| 11 | Link header wins over `<link>` and `<a>` | Link header → correct; body has `<link>` and `<a>` pointing to `/error` | `https://webmention.rocks/test/11/webmention` | Must NOT be `/error` |
| 12 | Exact match of rel=webmention | body: `<link rel="not-webmention" href="/error">` + `<a rel="webmention" href="/test/12/webmention">` | `https://webmention.rocks/test/12/webmention` | `not-webmention` must not match |
| 13 | False endpoint inside HTML comment | body: `<!-- <a href="/error" rel="webmention"></a> -->` + `<a rel="webmention" href="/test/13/webmention">` | `https://webmention.rocks/test/13/webmention` | HTML parser ignores comments |
| 14 | False endpoint in escaped HTML | body: `<code>&lt;a href="/error" rel="webmention"&gt;&lt;/a&gt;</code>` + `<a rel="webmention" href="/test/14/webmention">` | `https://webmention.rocks/test/14/webmention` | Parser ignores entity-escaped markup |
| 15 | Webmention href is empty string | body: `<link rel="webmention" href="">` | `https://webmention.rocks/test/15` (page URL itself) | **todo** — mf2 may not resolve empty href to page URL |
| 16 | `<a>` before `<link>` — first wins | body: `<a rel="webmention" href="/test/16/webmention">` then `<link rel="webmention" href="/error">` | `https://webmention.rocks/test/16/webmention` | First in document order |
| 17 | `<link>` before `<a>` — first wins | body: `<link rel="webmention" href="/test/17/webmention">` then `<a rel="webmention" href="/error">` | `https://webmention.rocks/test/17/webmention` | First in document order |
| 18 | Multiple HTTP Link headers | two separate `Link` header values (mock concatenates with `, `) | `https://webmention.rocks/test/18/webmention` | Second header has `rel="webmention"` |
| 19 | Single Link header with multiple comma-separated values | `Link: <.../error>; rel="other", <.../webmention>; rel="webmention"` | `https://webmention.rocks/test/19/webmention` | |
| 20 | `<link>` with no href, `<a>` has correct endpoint | body: `<link rel="webmention">` + `<a rel="webmention" href="/test/20/webmention">` | `https://webmention.rocks/test/20/webmention` | **todo** — mf2 may return empty-string endpoint from href-less link |
| 21 | Endpoint has query string | body: `<link rel="webmention" href="/test/21/webmention?query=yes">` | `https://webmention.rocks/test/21/webmention?query=yes` | Query string must be preserved |
| 22 | Endpoint relative to path | body: `<link rel="webmention" href="22/webmention">` | `https://webmention.rocks/test/22/webmention` | Relative to path, not host |
| 23 | Redirect + relative endpoint | **integration** — real fetch to `https://webmention.rocks/test/23/page` | non-null result with non-empty `endpoint` string | No mock; hits live site |

---

## Notes on Expected Failures

**Test 15** (empty href → page URL): The Webmention spec says an empty `href=""` resolves to the current page URL. `microformats-parser` currently returns an empty string for `<link rel="webmention" href="">` rather than resolving it to the base URL. This test is added as `{ todo: 'empty href should resolve to page URL' }`.

**Test 20** (no href → skip): The Webmention spec says a `<link>` with no `href` attribute should be skipped. `microformats-parser` may return an empty string for the missing href, which would incorrectly resolve to the base URL instead of being ignored. This test is added as `{ todo: 'link tag with no href should be skipped' }`.

---

## Test 23 Integration Details

Test 23 involves a redirect chain:
1. Fetch `https://webmention.rocks/test/23/page` → 302 redirect to `.../page/{key}`
2. Fetch the redirected URL → HTML page with a relative webmention endpoint link AND a Link header
3. Endpoint is relative, must be resolved against the post-redirect URL

The integration test calls `discoverEndpoint` without `_fetch` (uses real `globalThis.fetch`). Native `fetch` follows redirects automatically and sets `response.url` to the final URL, so relative endpoint resolution should work correctly. The test only asserts `result !== null && result.endpoint.length > 0` since the actual endpoint URL changes per request (one-time keys).

---

## Configuration Updates

No changes to `package.json` or other config files. The new file is automatically picked up by `node --test '__tests__/**/*.test.js'`.
