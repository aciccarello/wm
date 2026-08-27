# Design: Microformats-focused Rewrite

**Date:** 2026-08-26  
**Status:** Draft

## Overview

Rewrite `@aciccarello/webmention` to simplify the codebase by:
- Dropping RSS/Atom feed support and the web UI
- Replacing `microformat-node` with `microformats-parser`
- Focusing on h-feed/h-entry as the primary input format
- Switching from CommonJS to ESM
- Switching from `tap` to Node's built-in `node:test`
- Exposing an async generator as the primary public API
- Retaining a legacy EventEmitter wrapper for backward compatibility

The result is a smaller, more focused library with fewer dependencies and a cleaner internal structure.

---

## Goals

- Correct webmention sending for microformats-based feeds and pages
- Simple, testable internals: pure async functions composed into a pipeline
- ESM throughout, no build step, JSDoc type-checked via `jsconfig.json`
- Async generator primary API; EventEmitter class as a compatibility shim
- Node >=22 required (already enforced)

## Non-goals

- RSS/Atom feed support (removed)
- Pingback support (removed)
- Web UI / Enhance app (removed)
- A `since` date filter (designed for future addition, not implemented now)

---

## File Structure

```
lib/
  fetch.js          # HTTP fetch + local file read
  parse.js          # microformats parsing: h-feed/h-entry → [{url, links[]}]
  discover.js       # webmention endpoint discovery for a single target URL
  send.js           # HTTP POST webmention sender
  ignored.js        # default blocklist + merge helper
  index.js          # async generator (primary API) + legacy class export
  legacy.js         # EventEmitter wrapper over the generator
bin/
  wm.js             # CLI entry point
__tests__/
  fetch.test.js
  parse.test.js
  discover.test.js
  send.test.js
  ignored.test.js
  index.test.js
docs/
  superpowers/specs/
    2026-08-26-microformats-rewrite-design.md
```

Deleted:
- `shared/` (all current source)
- `app/` (web UI)
- `lib/` (currently empty, repurposed)
- `index.d.ts` (rewritten)

---

## Module Designs

### `lib/fetch.js`

Wraps native `fetch` (Node >=22) for HTTP/HTTPS requests and `fs/promises` for local file reads.

- Uses `AbortSignal.timeout(ms)` for request timeouts
- Returns final URL after redirects via `response.url`

```js
/**
 * @param {string} url - HTTP/HTTPS URL or local file path
 * @returns {Promise<{html: string, url: string}>}
 */
export async function fetchPage(url) { ... }
```

- Detects local file paths (starts with `/` or `./` or is an existing path)
- For HTTP: follows redirects, returns final URL and response body as string
- Timeout support (same as current `request.js`)
- Used by both `parse.js` (initial fetch + per-entry fetches) and tests

---

### `lib/parse.js`

Uses `microformats-parser` to extract entries and their outbound links from HTML.

```js
/**
 * @param {string} html
 * @param {string} url - base URL for resolving relative links
 * @param {object} [opts]
 * @param {number} [opts.feedLimit]
 * @returns {Promise<Array<{url: string, links: string[]}>>}
 */
export async function parseEntries(html, url, opts = {}) { ... }

/**
 * Returns the dt-published date of the most recent entry, for future use.
 * @param {string} html
 * @param {string} url
 * @returns {Promise<Date|null>}
 */
export async function getLatestPostDate(html, url) { ... }
```

**Entry resolution logic:**
1. Call `mf2(html, { baseUrl: url })` from `microformats-parser`
2. Look for an `h-feed` at the top level; use its `children` as entries
3. If no `h-feed`, use top-level `h-entry` items as entries
4. If neither, treat the page as a single implicit `h-entry` (the whole page)
5. Apply `feedLimit` to slice the entry list

**Per-entry link extraction:**
1. If the entry has `e-content`, extract inline `<a href>` links plus interaction properties (`in-reply-to`, `like-of`, `repost-of`, `bookmark-of`, `mention-of`, `u-url`)
2. If the entry has only a summary or no content, fetch the entry's `u-url` and parse _that_ page with `microformats-parser`; find the `h-entry` whose `u-url` matches, and extract links only from that entry (ignore other entries on the page such as suggested posts)
3. Return `{url: entryUrl, links: string[]}` per entry

**Future extension point:** The `since` option would be added here to filter entries by `dt-published` before link extraction.

---

### `lib/discover.js`

Discovers the webmention endpoint for a single target URL.

```js
/**
 * @param {string} targetUrl
 * @param {object} [opts]
 * @param {Set<string>} [opts.ignoredHosts]
 * @returns {Promise<{source: string, target: string, endpoint: string}|null>}
 */
export async function discoverEndpoint(targetUrl, opts = {}) { ... }
```

**Discovery order (per webmention spec):**
1. Make HTTP request to `targetUrl`
2. Check `Link` response header for `rel=webmention` — parsed by an internal `parseLinkHeader(header)` utility (no external dependency; ~15 lines)
3. If not found, parse HTML body with `microformats-parser` and check `mf2result.rels.webmention[0]`
4. Return `{source, target, endpoint}` or `null` if none found

**Caching:** Results cached in a module-level `Map` keyed by target URL.

**Ignored hosts:** If `targetUrl`'s hostname is in `opts.ignoredHosts`, return `null` immediately without fetching.

---

### `lib/send.js`

Sends a single webmention via HTTP POST.

```js
/**
 * @param {string} source
 * @param {string} target
 * @param {string} endpoint
 * @returns {Promise<{source: string, target: string, endpoint: string, status: number, error: Error|null}>}
 */
export async function sendWebmention(source, target, endpoint) { ... }
```

- Posts `source` and `target` as `application/x-www-form-urlencoded`
- Returns result object regardless of success/failure (caller decides how to handle)

---

### `lib/ignored.js`

Manages the blocklist of hostnames to skip during endpoint discovery.

```js
/** @type {string[]} */
export const DEFAULT_IGNORED_HOSTS = [ /* amazon, github, twitter, etc. */ ];

/**
 * @param {string[]} [additional]
 * @returns {Set<string>}
 */
export function buildIgnoredHosts(additional = []) { ... }
```

---

### `lib/index.js`

The primary public API and the legacy class export.

```js
/**
 * @param {string} url - URL or local file path
 * @param {object} [opts]
 * @param {number} [opts.limit] - max links per entry to check (default: 10)
 * @param {number} [opts.feedLimit] - max entries to process (default: unlimited)
 * @param {boolean} [opts.send] - actually send webmentions (default: false / dry run)
 * @param {string[]} [opts.ignoredHosts] - additional hosts to skip
 * @yields {{source: string, target: string, endpoint: string, status: number|null, sent: boolean, error: Error|null}}
 */
export async function* sendWebmentions(url, opts = {}) { ... }

export { Webmention } from './legacy.js';
export default Webmention;
```

**Pipeline:**
1. Fetch source URL (or read file)
2. `parseEntries(html, resolvedUrl, { feedLimit })` → entries
3. For each entry: filter self-links (same hostname as source) and the entry's own `u-url`, apply `limit` to remaining links
4. For each link: `discoverEndpoint(link, { ignoredHosts })` → endpoint or null
5. If `send` and endpoint found: `sendWebmention(source, target, endpoint)`
6. Yield result object for every discovered endpoint

---

### `lib/legacy.js`

EventEmitter wrapper for backward compatibility.

```js
export class Webmention extends EventEmitter {
  constructor(opts) { ... }
  fetch(url) { ... }   // drives sendWebmentions generator, emits events
  load(html) { ... }   // same but from HTML string; sets this.url from first h-entry u-url, or empty string if not found
}
```

**Event mapping from generator yields:**

| Event | When |
|-------|------|
| `endpoints` | After all endpoints discovered (array) |
| `sent` | After each webmention sent |
| `progress` | On entries found, endpoints found, etc. |
| `error` | On fetch or send failure |
| `end` | When generator completes |
| `request` | After initial source URL fetch |

---

### `bin/wm.js`

```
#!/usr/bin/env node
```

- ESM, uses `yargs` for argument parsing
- Flags: `--send`, `--limit`, `--feed-limit`, `--debug`, `--version`
- Accepts positional: URL or local file path
- Drives `sendWebmentions` generator, prints results to stdout
- On `--debug`: prints all yield objects

---

## Dependencies

**Kept:**
- `yargs` — CLI argument parsing
- `ms` — human-readable durations (used for timeout configuration in `fetch.js`, e.g. `ms('30s')`, and debug output)

**Added:**
- `microformats-parser` — replaces `microformat-node` and `cheerio` for all HTML parsing

**Removed:**
- `follow-redirects` — replaced by native `fetch` (Node >=18, stable in Node 22); redirects followed by default, timeout via `AbortSignal.timeout(ms)`
- `microformat-node`
- `rss-parser`
- `cheerio`
- `li`
- `clui` (progress bar / web UI)
- All Enhance/web UI dev dependencies
- `aws-sdk`, `passport`, `passport-github2`

**Dev dependencies kept:**
- `eslint` (version update deferred)

**Dev dependencies added:**
- None (tests use `node:test`)

---

## Testing

Uses `node:test` (built-in, Node >=22). No test runner dependency.

```
npm test  →  node --test __tests__/**/*.test.js
```

HTTP calls are mocked via `mock.module()` (ESM module mocking). Each module tested in isolation:

- `fetch.test.js`: mocks `follow-redirects`; tests HTTP fetch, file read, redirect following, timeout
- `parse.test.js`: mocks `fetch.js` for per-entry fetches; tests h-feed, h-entry, implicit entry, feedLimit, content vs summary branching, interaction property extraction
- `discover.test.js`: mocks `fetch.js`; tests Link header parsing, HTML rel discovery, caching, ignored hosts
- `send.test.js`: mocks `follow-redirects`; tests POST body, success/error result shape
- `ignored.test.js`: tests default list, merging caller-supplied hosts
- `index.test.js`: integration-style tests mocking `fetch.js`; tests full pipeline, self-link filtering, limit, feedLimit, dry-run vs send

---

## Configuration Updates

**`package.json`:**
- `"type": "module"` added
- `"main": "./lib/index.js"`
- `"files": ["lib/**/*", "bin/wm.js", "index.d.ts"]`
- `"scripts": { "test": "node --test '__tests__/**/*.test.js'", "test:watch": "node --test --watch '__tests__/**/*.test.js'", "lint": "eslint lib/ bin/" }`
- Dependencies updated as above

**`jsconfig.json`:**
- `include` scoped to `lib/`, `bin/`
- `module: "node16"` or `"nodenext"` for ESM type checking

**`index.d.ts`:** Rewritten to declare `sendWebmentions` async generator and `Webmention` class with correct ESM export shapes.

**`.eslintrc.js`:** Update to ESM-aware flat config (`eslint.config.js`) with `eslint-plugin-jsdoc` for JSDoc validation. This is deferred until after core implementation is complete but is required before the rewrite is considered done.

---

## Future Extension: `since` Date Filter

When implemented, this would add:
- `opts.since: Date` to `sendWebmentions` and the CLI (`--since`)
- In `parse.js`: filter entries where `dt-published < since` before link extraction
- `getLatestPostDate(html, url)` already exported from `parse.js` as a helper for callers who need to determine the cutoff automatically

No changes to `discover.js`, `send.js`, or `legacy.js` required.
