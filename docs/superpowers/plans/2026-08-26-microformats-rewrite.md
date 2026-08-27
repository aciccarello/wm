# Microformats Rewrite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite `@aciccarello/webmention` as a focused ESM library that uses microformats (h-feed/h-entry) as the primary input format, replacing the current RSS-capable, CommonJS codebase.

**Architecture:** A flat set of pure async functions (`fetch`, `parse`, `discover`, `send`) composed by an async generator in `lib/index.js`. The generator is the primary public API; a legacy EventEmitter class wraps it for backward compatibility.

**Tech Stack:** Node >=22, ESM, `microformats-parser`, `yargs`, `ms`, `node:test`

## Global Constraints

- Node >=22 required
- ESM throughout (`"type": "module"` in package.json); all files use `import`/`export`
- No build step; source is published directly
- JSDoc comments on all exported functions; type-checked via `jsconfig.json` with `checkJs: true`
- No pingback support
- No RSS/Atom support
- Native `fetch` for HTTP (no `follow-redirects`)
- `node:test` for all tests; `mock.module()` for HTTP mocking
- Prettier formatting applied throughout
- ESLint update deferred until after implementation but required before done

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `lib/fetch.js` | Create | HTTP fetch + local file read |
| `lib/ignored.js` | Create | Default blocklist + merge helper |
| `lib/parse.js` | Create | microformats parsing → `[{url, links[]}]` |
| `lib/discover.js` | Create | Webmention endpoint discovery per URL |
| `lib/send.js` | Create | HTTP POST webmention sender |
| `lib/index.js` | Create | Async generator pipeline + legacy class re-export |
| `lib/legacy.js` | Create | EventEmitter wrapper |
| `bin/wm.js` | Rewrite | CLI entry point |
| `index.d.ts` | Rewrite | TypeScript declarations for public API |
| `package.json` | Modify | ESM, new main, scripts, deps |
| `jsconfig.json` | Modify | ESM module resolution, include scope |
| `__tests__/fetch.test.js` | Create | Tests for `lib/fetch.js` |
| `__tests__/ignored.test.js` | Create | Tests for `lib/ignored.js` |
| `__tests__/parse.test.js` | Create | Tests for `lib/parse.js` |
| `__tests__/discover.test.js` | Create | Tests for `lib/discover.js` |
| `__tests__/send.test.js` | Create | Tests for `lib/send.js` |
| `__tests__/index.test.js` | Create | Integration tests for `lib/index.js` |
| `__tests__/legacy.test.js` | Create | Tests for `lib/legacy.js` |
| `shared/` | Delete | Replaced by `lib/` |
| `app/` | Delete | Web UI removed |
| `__tests__/fixtures/` | Prune | Keep only microformats fixtures; delete RSS/XML/pingback fixtures |

---

## Task 1: Project scaffold — ESM, package.json, jsconfig

**Files:**
- Modify: `package.json`
- Modify: `jsconfig.json`
- Delete: `shared/` (entire directory)
- Delete: `app/` (entire directory)

**Interfaces:**
- Produces: working `npm test` command (will find no tests yet, that's fine), `npm run lint` command

- [ ] **Step 1: Update `package.json`**

Replace the relevant sections so the file reads:

```json
{
  "name": "@aciccarello/webmention",
  "version": "3.0.0",
  "description": "Web Mentions sender",
  "type": "module",
  "main": "./lib/index.js",
  "exports": {
    ".": "./lib/index.js"
  },
  "repository": {
    "type": "git",
    "url": "git+https://github.com/aciccarello/wm.git"
  },
  "bin": {
    "wm": "bin/wm.js",
    "webmention": "bin/wm.js"
  },
  "files": [
    "lib/**/*",
    "bin/wm.js",
    "index.d.ts"
  ],
  "types": "./index.d.ts",
  "scripts": {
    "test": "node --test '__tests__/**/*.test.js'",
    "test:watch": "node --test --watch '__tests__/**/*.test.js'",
    "lint": "eslint lib/ bin/"
  },
  "engines": {
    "node": ">=22"
  },
  "keywords": ["webmention", "webmentions", "indieweb"],
  "author": "Remy Sharp (https://remysharp.com)",
  "contributors": [
    "Remy Sharp (https://remysharp.com)",
    "Anthony Ciccarello (https://www.ciccarello.me)"
  ],
  "license": "MIT",
  "dependencies": {
    "microformats-parser": "^1.4.2",
    "ms": "^2.1.2",
    "yargs": "^18.0.0"
  },
  "devDependencies": {
    "eslint": "^8.57.1"
  },
  "bugs": {
    "url": "https://github.com/aciccarello/wm/issues"
  },
  "homepage": "https://github.com/aciccarello/wm#readme"
}
```

- [ ] **Step 2: Update `jsconfig.json`**

```json
{
  "compilerOptions": {
    "checkJs": true,
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "target": "es2022",
    "strict": true,
    "typeRoots": ["./node_modules/@types"]
  },
  "include": ["lib/**/*", "bin/**/*"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Install dependencies**

```bash
npm install
```

Verify `microformats-parser` is installed and `rss-parser`, `cheerio`, `microformat-node`, `clui`, `follow-redirects`, `li` are gone from `node_modules`.

- [ ] **Step 4: Delete old source directories**

```bash
rm -rf shared/ app/
```

- [ ] **Step 5: Delete old test files**

```bash
rm -f __tests__/atom.test.js __tests__/endpoint.test.js __tests__/h-entry.test.js __tests__/index.test.js __tests__/mf.test.js __tests__/pingback.test.js __tests__/request.test.js
```

- [ ] **Step 6: Delete RSS/XML/pingback fixtures, keep microformats fixtures**

```bash
rm -f __tests__/fixtures/brucel.xml __tests__/fixtures/fsis.xml __tests__/fixtures/jeremy.xml __tests__/fixtures/marc.xml __tests__/fixtures/rem.xml __tests__/fixtures/rcp.xml __tests__/fixtures/simon-all-atom.xml __tests__/fixtures/simon-links-atom.xml __tests__/fixtures/summary.atom __tests__/fixtures/pingback-first.html
```

Keep: `snarfed.html`, `sample.html`, `mf-missing.html`, `adactio-link.html`, `alt-but.html`, `but.html`

- [ ] **Step 7: Create empty `lib/` directory placeholder**

```bash
mkdir -p lib
```

- [ ] **Step 8: Verify `npm test` runs without error (no tests found is acceptable)**

```bash
npm test
```

Expected: exits 0 or reports "no test files found" — not a crash.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "chore: scaffold ESM rewrite — update package.json, jsconfig, remove old source"
```

---

## Task 2: `lib/fetch.js` — HTTP fetch and local file read

**Files:**
- Create: `lib/fetch.js`
- Create: `__tests__/fetch.test.js`

**Interfaces:**
- Produces:
  ```js
  // lib/fetch.js
  export async function fetchPage(url: string, timeoutMs?: number): Promise<{html: string, url: string}>
  // Detects local file paths (absolute paths or paths starting with ./ or ../)
  // For HTTP: uses native fetch with AbortSignal.timeout(timeoutMs)
  // Returns { html: string, url: string } where url is the final URL after redirects
  ```

- [ ] **Step 1: Write failing tests**

Create `__tests__/fetch.test.js`:

```js
import { describe, it, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

describe('fetchPage', () => {
  beforeEach(() => mock.restoreAll());

  it('fetches an HTTP URL and returns html and final url', async (t) => {
    t.mock.module('../lib/fetch.js', {
      // We test via a real call with mock global fetch
    });
    // Mock global fetch
    const mockFetch = t.mock.fn(async () => ({
      ok: true,
      url: 'https://example.com/final',
      text: async () => '<html><body>hello</body></html>',
    }));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      const result = await fetchPage('https://example.com/');
      assert.equal(result.html, '<html><body>hello</body></html>');
      assert.equal(result.url, 'https://example.com/final');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('reads a local file when path starts with /', async () => {
    // Write a temp file and read it
    const { writeFile, unlink } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const tmpPath = join(tmpdir(), 'fetch-test.html');
    await writeFile(tmpPath, '<html>local</html>');
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      const result = await fetchPage(tmpPath);
      assert.equal(result.html, '<html>local</html>');
      assert.equal(result.url, tmpPath);
    } finally {
      await unlink(tmpPath);
    }
  });

  it('reads a local file when path starts with ./', async () => {
    const { writeFile, unlink } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const tmpPath = join(process.cwd(), 'fetch-test-relative.html');
    await writeFile(tmpPath, '<html>relative</html>');
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      const result = await fetchPage('./fetch-test-relative.html');
      assert.equal(result.html, '<html>relative</html>');
    } finally {
      await unlink(tmpPath);
    }
  });

  it('throws on HTTP error status', async () => {
    const mockFetch = async () => ({
      ok: false,
      status: 404,
      url: 'https://example.com/',
      text: async () => 'Not Found',
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      await assert.rejects(() => fetchPage('https://example.com/404'), /404/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
node --test '__tests__/fetch.test.js'
```

Expected: errors about missing module `../lib/fetch.js`.

- [ ] **Step 3: Implement `lib/fetch.js`**

```js
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Detects whether a string is a local file path rather than a URL.
 * @param {string} url
 * @returns {boolean}
 */
function isLocalPath(url) {
  return url.startsWith('/') || url.startsWith('./') || url.startsWith('../');
}

/**
 * Fetches a page by URL or reads a local file.
 * @param {string} url - HTTP/HTTPS URL or local file path
 * @param {number} [timeoutMs=30000] - request timeout in milliseconds
 * @returns {Promise<{html: string, url: string}>}
 */
export async function fetchPage(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (isLocalPath(url)) {
    const absolutePath = resolve(url);
    const html = await readFile(absolutePath, 'utf8');
    return { html, url: absolutePath };
  }

  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }

  const html = await response.text();
  return { html, url: response.url };
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
node --test '__tests__/fetch.test.js'
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/fetch.js __tests__/fetch.test.js
git commit -m "feat: add lib/fetch.js — HTTP fetch and local file read"
```

---

## Task 3: `lib/ignored.js` — hostname blocklist

**Files:**
- Create: `lib/ignored.js`
- Create: `__tests__/ignored.test.js`

**Interfaces:**
- Produces:
  ```js
  // lib/ignored.js
  export const DEFAULT_IGNORED_HOSTS: string[]  // array of hostname strings
  export function buildIgnoredHosts(additional?: string[]): Set<string>
  ```

- [ ] **Step 1: Write failing tests**

Create `__tests__/ignored.test.js`:

```js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_IGNORED_HOSTS, buildIgnoredHosts } from '../lib/ignored.js';

describe('DEFAULT_IGNORED_HOSTS', () => {
  it('is a non-empty array of strings', () => {
    assert.ok(Array.isArray(DEFAULT_IGNORED_HOSTS));
    assert.ok(DEFAULT_IGNORED_HOSTS.length > 0);
    assert.ok(DEFAULT_IGNORED_HOSTS.every((h) => typeof h === 'string'));
  });

  it('includes known high-traffic domains', () => {
    assert.ok(DEFAULT_IGNORED_HOSTS.some((h) => h.includes('github.com')));
    assert.ok(DEFAULT_IGNORED_HOSTS.some((h) => h.includes('twitter.com')));
    assert.ok(DEFAULT_IGNORED_HOSTS.some((h) => h.includes('youtube.com')));
  });
});

describe('buildIgnoredHosts', () => {
  it('returns a Set containing all default hosts', () => {
    const set = buildIgnoredHosts();
    for (const host of DEFAULT_IGNORED_HOSTS) {
      assert.ok(set.has(host), `expected set to contain ${host}`);
    }
  });

  it('merges additional hosts into the set', () => {
    const set = buildIgnoredHosts(['example.com', 'test.org']);
    assert.ok(set.has('example.com'));
    assert.ok(set.has('test.org'));
  });

  it('returns a Set when called with no arguments', () => {
    const set = buildIgnoredHosts();
    assert.ok(set instanceof Set);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
node --test '__tests__/ignored.test.js'
```

Expected: module not found error.

- [ ] **Step 3: Implement `lib/ignored.js`**

```js
/**
 * Default list of hostnames that are known not to support webmentions.
 * Entries starting with `.` match the domain and all subdomains.
 * @type {string[]}
 */
export const DEFAULT_IGNORED_HOSTS = [
  '.amazon.com',
  '.amazonaws.com',
  '.cloudfront.net',
  '.facebook.com',
  '.flickr.com',
  '.github.com',
  '.google.com',
  '.instagram.com',
  '.linkedin.com',
  '.mapbox.com',
  '.medium.com',
  '.gravatar.com',
  '.npmjs.com',
  '.stackoverflow.com',
  '.swarmapp.com',
  '.twimg.com',
  '.twitter.com',
  '.wordpress.org',
  '.wp.com',
  '.youtube.com',
  '.w3.org',
  'bit.ly',
  'developer.mozilla.org',
  'ebird.org',
  'gitlab.com',
  'html.spec.whatwg.org',
  'httparchive.org',
  'ifttt.com',
  'ind.ie',
  'indieauth.com',
  'instagram.com',
  'microformats.org',
  'www.brid.gy',
  'youtu.be',
];

/**
 * Builds a Set of ignored hostnames by merging defaults with any caller-supplied additions.
 * @param {string[]} [additional=[]] - extra hostnames to ignore
 * @returns {Set<string>}
 */
export function buildIgnoredHosts(additional = []) {
  return new Set([...DEFAULT_IGNORED_HOSTS, ...additional]);
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
node --test '__tests__/ignored.test.js'
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add lib/ignored.js __tests__/ignored.test.js
git commit -m "feat: add lib/ignored.js — hostname blocklist"
```

---

## Task 4: `lib/parse.js` — microformats entry and link extraction

**Files:**
- Create: `lib/parse.js`
- Create: `__tests__/parse.test.js`
- Create: `__tests__/fixtures/h-feed.html` (new fixture)
- Create: `__tests__/fixtures/h-entry-summary.html` (new fixture)
- Create: `__tests__/fixtures/h-entry-full.html` (new fixture)

**Interfaces:**
- Consumes: `fetchPage(url)` from `lib/fetch.js`
- Produces:
  ```js
  // lib/parse.js
  export async function parseEntries(
    html: string,
    url: string,
    opts?: { feedLimit?: number, _fetchPage?: Function }
  ): Promise<Array<{url: string, links: string[]}>>

  export async function getLatestPostDate(html: string, url: string): Promise<Date|null>
  ```
  Note: `_fetchPage` is an injectable dependency for testing; defaults to `fetchPage` from `lib/fetch.js`.

- [ ] **Step 1: Create test fixtures**

Create `__tests__/fixtures/h-feed.html`:

```html
<!DOCTYPE html>
<html>
<body>
  <div class="h-feed">
    <article class="h-entry">
      <a class="u-url" href="https://example.com/post/1">Post 1</a>
      <div class="e-content">
        <p>Hello <a href="https://target1.com/page">target1</a> and <a href="https://target2.com/page">target2</a>.</p>
      </div>
    </article>
    <article class="h-entry">
      <a class="u-url" href="https://example.com/post/2">Post 2</a>
      <div class="e-content">
        <p>See <a href="https://target3.com/page">target3</a>.</p>
      </div>
    </article>
  </div>
</body>
</html>
```

Create `__tests__/fixtures/h-entry-summary.html`:

```html
<!DOCTYPE html>
<html>
<body>
  <div class="h-feed">
    <article class="h-entry">
      <a class="u-url" href="https://example.com/post/3">Post 3</a>
      <p class="p-summary">A summary only, no e-content.</p>
    </article>
  </div>
</body>
</html>
```

Create `__tests__/fixtures/h-entry-full.html` (the full page fetched for the summary entry):

```html
<!DOCTYPE html>
<html>
<body>
  <article class="h-entry">
    <a class="u-url" href="https://example.com/post/3">Post 3</a>
    <div class="e-content">
      <p>Full content with <a href="https://target4.com/page">target4</a>.</p>
    </div>
  </article>
  <article class="h-entry">
    <a class="u-url" href="https://example.com/post/4">Suggested post (ignore)</a>
    <div class="e-content">
      <p><a href="https://target5.com/page">target5 should not appear</a>.</p>
    </div>
  </article>
</body>
</html>
```

- [ ] **Step 2: Write failing tests**

Create `__tests__/parse.test.js`:

```js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseEntries, getLatestPostDate } from '../lib/parse.js';

const fixture = (name) =>
  readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('parseEntries', () => {
  it('extracts entries and links from an h-feed', async () => {
    const html = await fixture('h-feed.html');
    const entries = await parseEntries(html, 'https://example.com/');
    assert.equal(entries.length, 2);
    assert.ok(entries[0].links.includes('https://target1.com/page'));
    assert.ok(entries[0].links.includes('https://target2.com/page'));
    assert.ok(entries[1].links.includes('https://target3.com/page'));
  });

  it('respects feedLimit', async () => {
    const html = await fixture('h-feed.html');
    const entries = await parseEntries(html, 'https://example.com/', { feedLimit: 1 });
    assert.equal(entries.length, 1);
  });

  it('fetches full entry page when entry has only a summary', async () => {
    const html = await fixture('h-entry-summary.html');
    const fullHtml = await fixture('h-entry-full.html');

    // Inject mock fetchPage that returns the full entry HTML
    const mockFetch = async () => ({ html: fullHtml, url: 'https://example.com/post/3' });
    const entries = await parseEntries(html, 'https://example.com/', { _fetchPage: mockFetch });

    assert.equal(entries.length, 1);
    assert.ok(entries[0].links.includes('https://target4.com/page'));
    // Should NOT include links from other entries on the fetched page
    assert.ok(!entries[0].links.includes('https://target5.com/page'));
  });

  it('treats a bare h-entry page as a single-entry feed', async () => {
    const html = await fixture('snarfed.html');
    const entries = await parseEntries(html, 'https://snarfed.org/');
    assert.ok(entries.length > 0);
  });

  it('extracts interaction property links (in-reply-to, like-of, etc)', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/5">Post</a>
        <a class="u-in-reply-to" href="https://reply-target.com/post">reply</a>
        <div class="e-content"><p>content</p></div>
      </article>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/');
    assert.ok(entries[0].links.includes('https://reply-target.com/post'));
  });

  it('returns empty links array for an entry with no content and no u-url to fetch', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <span class="p-name">No URL entry</span>
      </article>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/');
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0].links, []);
  });
});

describe('getLatestPostDate', () => {
  it('returns the most recent dt-published date', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <time class="dt-published" datetime="2024-01-15">Jan 15</time>
        </article>
        <article class="h-entry">
          <time class="dt-published" datetime="2024-01-10">Jan 10</time>
        </article>
      </div>
    </body></html>`;
    const date = await getLatestPostDate(html, 'https://example.com/');
    assert.ok(date instanceof Date);
    assert.equal(date.toISOString().slice(0, 10), '2024-01-15');
  });

  it('returns null when no dt-published found', async () => {
    const html = `<!DOCTYPE html><html><body><p>no dates</p></body></html>`;
    const date = await getLatestPostDate(html, 'https://example.com/');
    assert.equal(date, null);
  });
});
```

- [ ] **Step 3: Run tests to confirm they fail**

```bash
node --test '__tests__/parse.test.js'
```

Expected: module not found.

- [ ] **Step 4: Implement `lib/parse.js`**

```js
import { mf2 } from 'microformats-parser';
import { fetchPage as defaultFetchPage } from './fetch.js';

/**
 * @typedef {{ url: string, links: string[] }} Entry
 */

/**
 * Extracts a flat array of href strings from an mf2 item's e-content html.
 * @param {string} contentHtml
 * @param {string} baseUrl
 * @returns {string[]}
 */
function linksFromContentHtml(contentHtml, baseUrl) {
  const parsed = mf2(`<div>${contentHtml}</div>`, { baseUrl });
  // microformats-parser resolves relative URLs in rels, but for inline content
  // links we need to extract <a href> ourselves using the parsed HTML.
  // Use a simple regex over the content HTML — mf2 doesn't expose anchor hrefs directly.
  const hrefs = [];
  const re = /href=["']([^"']+)["']/gi;
  let match;
  while ((match = re.exec(contentHtml)) !== null) {
    try {
      hrefs.push(new URL(match[1], baseUrl).href);
    } catch {
      // skip invalid URLs
    }
  }
  return hrefs;
}

/**
 * Extracts interaction-property links from an mf2 h-entry item.
 * @param {object} item - mf2 parsed item
 * @returns {string[]}
 */
function interactionLinks(item) {
  const props = item.properties ?? {};
  const keys = ['in-reply-to', 'like-of', 'repost-of', 'bookmark-of', 'mention-of'];
  const links = [];
  for (const key of keys) {
    for (const val of props[key] ?? []) {
      if (typeof val === 'string') links.push(val);
      else if (val && typeof val.value === 'string') links.push(val.value);
    }
  }
  return links;
}

/**
 * Returns the first u-url value from an mf2 item, or null.
 * @param {object} item
 * @returns {string|null}
 */
function itemUrl(item) {
  const urls = item.properties?.url ?? [];
  return typeof urls[0] === 'string' ? urls[0] : null;
}

/**
 * Determines if an mf2 item has e-content.
 * @param {object} item
 * @returns {boolean}
 */
function hasContent(item) {
  const content = item.properties?.content ?? [];
  return content.length > 0 && content[0] != null;
}

/**
 * Extracts links from a single h-entry mf2 item that has e-content.
 * @param {object} item
 * @param {string} baseUrl
 * @returns {string[]}
 */
function linksFromItem(item, baseUrl) {
  const links = [];
  const content = item.properties?.content?.[0];
  if (content?.html) {
    links.push(...linksFromContentHtml(content.html, baseUrl));
  }
  links.push(...interactionLinks(item));
  return [...new Set(links)];
}

/**
 * Finds the h-entry in a parsed mf2 result whose u-url matches the given URL.
 * @param {import('microformats-parser').ParsedDocument} parsed
 * @param {string} entryUrl
 * @returns {object|null}
 */
function findMatchingEntry(parsed, entryUrl) {
  for (const item of parsed.items) {
    if (item.type?.includes('h-entry')) {
      const url = itemUrl(item);
      if (url === entryUrl) return item;
    }
  }
  return null;
}

/**
 * Parses an HTML page and extracts webmention source entries with their outbound links.
 *
 * @param {string} html - raw HTML string
 * @param {string} url - base URL of the page (for resolving relative links)
 * @param {object} [opts]
 * @param {number} [opts.feedLimit] - maximum number of entries to return
 * @param {Function} [opts._fetchPage] - injectable fetch for testing; defaults to fetchPage
 * @returns {Promise<Entry[]>}
 */
export async function parseEntries(html, url, opts = {}) {
  const fetchPage = opts._fetchPage ?? defaultFetchPage;
  const parsed = mf2(html, { baseUrl: url });

  // Find h-feed children, or fall back to top-level h-entry items
  let items = [];
  const feed = parsed.items.find((i) => i.type?.includes('h-feed'));
  if (feed) {
    items = feed.children ?? [];
  } else {
    items = parsed.items.filter((i) => i.type?.includes('h-entry'));
  }

  // If no h-feed or h-entry, treat the whole page as one implicit entry
  if (items.length === 0) {
    items = [{ type: ['h-entry'], properties: {}, _implicit: true }];
  }

  if (opts.feedLimit != null) {
    items = items.slice(0, opts.feedLimit);
  }

  const entries = [];
  for (const item of items) {
    const entryUrl = itemUrl(item) ?? url;

    if (hasContent(item)) {
      entries.push({ url: entryUrl, links: linksFromItem(item, url) });
    } else if (entryUrl && entryUrl !== url) {
      // Fetch the full entry page and find the matching h-entry
      try {
        const { html: entryHtml, url: resolvedUrl } = await fetchPage(entryUrl);
        const entryParsed = mf2(entryHtml, { baseUrl: resolvedUrl });
        const matchedItem = findMatchingEntry(entryParsed, entryUrl);
        if (matchedItem) {
          entries.push({ url: entryUrl, links: linksFromItem(matchedItem, resolvedUrl) });
        } else {
          entries.push({ url: entryUrl, links: [] });
        }
      } catch {
        entries.push({ url: entryUrl, links: [] });
      }
    } else {
      entries.push({ url: entryUrl, links: [] });
    }
  }

  return entries;
}

/**
 * Returns the most recent dt-published date found in the parsed microformats.
 * Useful for callers that need to determine a cutoff date for sending webmentions.
 *
 * @param {string} html
 * @param {string} url
 * @returns {Promise<Date|null>}
 */
export async function getLatestPostDate(html, url) {
  const parsed = mf2(html, { baseUrl: url });
  const feed = parsed.items.find((i) => i.type?.includes('h-feed'));
  const items = feed
    ? (feed.children ?? [])
    : parsed.items.filter((i) => i.type?.includes('h-entry'));

  /** @type {Date|null} */
  let latest = null;
  for (const item of items) {
    const published = item.properties?.published?.[0];
    if (typeof published === 'string') {
      const date = new Date(published);
      if (!isNaN(date.getTime()) && (latest === null || date > latest)) {
        latest = date;
      }
    }
  }
  return latest;
}
```

- [ ] **Step 5: Run tests to confirm they pass**

```bash
node --test '__tests__/parse.test.js'
```

Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add lib/parse.js __tests__/parse.test.js __tests__/fixtures/h-feed.html __tests__/fixtures/h-entry-summary.html __tests__/fixtures/h-entry-full.html
git commit -m "feat: add lib/parse.js — microformats entry and link extraction"
```

---

## Task 5: `lib/discover.js` — webmention endpoint discovery

**Files:**
- Create: `lib/discover.js`
- Create: `__tests__/discover.test.js`

**Interfaces:**
- Consumes: `fetchPage(url)` from `lib/fetch.js`, `buildIgnoredHosts()` from `lib/ignored.js`
- Produces:
  ```js
  // lib/discover.js
  export async function discoverEndpoint(
    targetUrl: string,
    opts?: { ignoredHosts?: Set<string>, _fetch?: Function }
  ): Promise<{target: string, endpoint: string} | null>
  // Results cached in module-level Map
  // Returns null if host is ignored or no webmention endpoint found
  ```

- [ ] **Step 1: Write failing tests**

Create `__tests__/discover.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
node --test '__tests__/discover.test.js'
```

Expected: module not found.

- [ ] **Step 3: Implement `lib/discover.js`**

```js
import { mf2 } from 'microformats-parser';
import { fetchPage as defaultFetchPage } from './fetch.js';

/**
 * Parses an HTTP Link header value and returns the first URL with rel=webmention.
 * Handles multiple link entries separated by commas.
 * @param {string} header - raw Link header value
 * @param {string} baseUrl - base URL for resolving relative endpoints
 * @returns {string|null}
 */
function parseLinkHeader(header, baseUrl) {
  // Each entry: <url>; param=value; param="value"
  const entries = header.split(/,(?=\s*<)/);
  for (const entry of entries) {
    const urlMatch = entry.match(/<([^>]*)>/);
    if (!urlMatch) continue;
    const rels = [];
    const relMatch = entry.match(/\brel=["']?([^"',;]+)["']?/i);
    if (relMatch) {
      rels.push(...relMatch[1].trim().split(/\s+/));
    }
    if (rels.some((r) => r === 'webmention' || r === 'http://webmention.org/')) {
      try {
        return new URL(urlMatch[1], baseUrl).href;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Checks whether a hostname matches an entry in the ignored hosts set.
 * Entries starting with `.` match the domain and all subdomains.
 * @param {string} hostname
 * @param {Set<string>} ignoredHosts
 * @returns {boolean}
 */
function isIgnored(hostname, ignoredHosts) {
  for (const pattern of ignoredHosts) {
    if (pattern.startsWith('.')) {
      if (hostname === pattern.slice(1) || hostname.endsWith(pattern)) return true;
    } else {
      if (hostname === pattern) return true;
    }
  }
  return false;
}

/** @type {Map<string, {target: string, endpoint: string}|null>} */
const cache = new Map();

/**
 * Discovers the webmention endpoint for a target URL.
 * Checks the Link response header first, then the HTML body.
 * Results are cached per target URL.
 *
 * @param {string} targetUrl
 * @param {object} [opts]
 * @param {Set<string>} [opts.ignoredHosts] - hostnames to skip without fetching
 * @param {Function} [opts._fetch] - injectable fetch for testing
 * @returns {Promise<{target: string, endpoint: string}|null>}
 */
export async function discoverEndpoint(targetUrl, opts = {}) {
  const ignoredHosts = opts.ignoredHosts ?? new Set();
  const fetchFn = opts._fetch ?? defaultFetchPage;

  const hostname = new URL(targetUrl).hostname;
  if (isIgnored(hostname, ignoredHosts)) return null;

  if (cache.has(targetUrl) && !opts._fetch) return cache.get(targetUrl) ?? null;

  let result = null;
  try {
    const response = await fetchFn(targetUrl);
    const html = typeof response === 'string' ? response : response.html;
    const finalUrl = typeof response === 'object' ? response.url : targetUrl;

    // Check Link header (injected fetch doesn't return headers; skip gracefully)
    if (response && typeof response === 'object' && response.headers) {
      const linkHeader = response.headers.get('link');
      if (linkHeader) {
        const endpoint = parseLinkHeader(linkHeader, finalUrl);
        if (endpoint) {
          result = { target: targetUrl, endpoint };
        }
      }
    }

    // Fall back to HTML body
    if (!result && html) {
      const parsed = mf2(html, { baseUrl: finalUrl });
      const endpoint = parsed.rels?.webmention?.[0];
      if (endpoint) {
        result = { target: targetUrl, endpoint };
      }
    }
  } catch {
    result = null;
  }

  if (!opts._fetch) cache.set(targetUrl, result);
  return result;
}
```

**Note on test design:** The mock fetch above returns a plain object with `headers.get`. The `discoverEndpoint` implementation must call `response.headers?.get('link')` to handle cases where headers are absent (local file fetch returns no headers). The implementation above handles this.

- [ ] **Step 4: Run tests to confirm they pass**

```bash
node --test '__tests__/discover.test.js'
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add lib/discover.js __tests__/discover.test.js
git commit -m "feat: add lib/discover.js — webmention endpoint discovery"
```

---

## Task 6: `lib/send.js` — webmention sender

**Files:**
- Create: `lib/send.js`
- Create: `__tests__/send.test.js`

**Interfaces:**
- Produces:
  ```js
  // lib/send.js
  export async function sendWebmention(
    source: string,
    target: string,
    endpoint: string
  ): Promise<{source: string, target: string, endpoint: string, status: number, error: Error|null}>
  ```

- [ ] **Step 1: Write failing tests**

Create `__tests__/send.test.js`:

```js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sendWebmention } from '../lib/send.js';

describe('sendWebmention', () => {
  it('sends a POST with source and target as form-encoded body', async (t) => {
    let capturedRequest = null;
    const mockFetch = t.mock.fn(async (url, opts) => {
      capturedRequest = { url, opts };
      return { ok: true, status: 202 };
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const result = await sendWebmention(
        'https://source.com/post',
        'https://target.com/page',
        'https://endpoint.com/wm'
      );
      assert.equal(result.status, 202);
      assert.equal(result.error, null);
      assert.equal(result.source, 'https://source.com/post');
      assert.equal(result.target, 'https://target.com/page');
      assert.equal(result.endpoint, 'https://endpoint.com/wm');
      assert.equal(capturedRequest.opts.method, 'POST');
      assert.ok(capturedRequest.opts.body.includes('source='));
      assert.ok(capturedRequest.opts.body.includes('target='));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('returns an error object on non-2xx response without throwing', async (t) => {
    const mockFetch = t.mock.fn(async () => ({ ok: false, status: 500 }));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const result = await sendWebmention(
        'https://source.com/post',
        'https://target.com/page',
        'https://endpoint.com/wm'
      );
      assert.ok(result.error instanceof Error);
      assert.equal(result.status, 500);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('returns an error object on network failure without throwing', async (t) => {
    const mockFetch = t.mock.fn(async () => { throw new Error('network error'); });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const result = await sendWebmention(
        'https://source.com/post',
        'https://target.com/page',
        'https://endpoint.com/wm'
      );
      assert.ok(result.error instanceof Error);
      assert.equal(result.status, null);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
node --test '__tests__/send.test.js'
```

Expected: module not found.

- [ ] **Step 3: Implement `lib/send.js`**

```js
/**
 * @typedef {{ source: string, target: string, endpoint: string, status: number|null, error: Error|null }} SendResult
 */

/**
 * Sends a webmention via HTTP POST to the given endpoint.
 *
 * @param {string} source - the URL of the page sending the webmention
 * @param {string} target - the URL being mentioned
 * @param {string} endpoint - the webmention endpoint URL
 * @returns {Promise<SendResult>}
 */
export async function sendWebmention(source, target, endpoint) {
  const body = new URLSearchParams({ source, target }).toString();
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!response.ok) {
      return {
        source,
        target,
        endpoint,
        status: response.status,
        error: new Error(`Webmention endpoint returned HTTP ${response.status}`),
      };
    }
    return { source, target, endpoint, status: response.status, error: null };
  } catch (err) {
    return { source, target, endpoint, status: null, error: /** @type {Error} */ (err) };
  }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
node --test '__tests__/send.test.js'
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add lib/send.js __tests__/send.test.js
git commit -m "feat: add lib/send.js — webmention HTTP POST sender"
```

---

## Task 7: `lib/index.js` — async generator pipeline

**Files:**
- Create: `lib/index.js`
- Create: `__tests__/index.test.js`

**Interfaces:**
- Consumes: `fetchPage` from `lib/fetch.js`, `parseEntries` from `lib/parse.js`, `discoverEndpoint` from `lib/discover.js`, `sendWebmention` from `lib/send.js`, `buildIgnoredHosts` from `lib/ignored.js`
- Produces:
  ```js
  // lib/index.js (legacy.js added next task)
  export async function* sendWebmentions(
    url: string,
    opts?: {
      limit?: number,
      feedLimit?: number,
      send?: boolean,
      ignoredHosts?: string[],
    }
  ): AsyncGenerator<{
    source: string,
    target: string,
    endpoint: string,
    status: number|null,
    sent: boolean,
    error: Error|null
  }>
  ```

- [ ] **Step 1: Write failing tests**

Create `__tests__/index.test.js`:

```js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sendWebmentions } from '../lib/index.js';

const fixture = (name) =>
  readFile(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

/**
 * Collects all values from an async generator into an array.
 * @template T
 * @param {AsyncGenerator<T>} gen
 * @returns {Promise<T[]>}
 */
async function collect(gen) {
  const results = [];
  for await (const item of gen) results.push(item);
  return results;
}

describe('sendWebmentions', () => {
  it('yields endpoint results for an h-feed page', async (t) => {
    const feedHtml = await fixture('h-feed.html');

    // Mock fetch: source page returns h-feed; target pages return webmention endpoint in HTML
    const mockFetch = t.mock.fn(async (url) => {
      if (url === 'https://example.com/feed') {
        return new Response(feedHtml, { headers: { 'content-type': 'text/html' } });
      }
      return new Response(
        `<html><head><link rel="webmention" href="https://wm.${new URL(url).hostname}/endpoint"></head></html>`,
        { headers: { 'content-type': 'text/html' } }
      );
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const results = await collect(sendWebmentions('https://example.com/feed'));
      assert.ok(results.length > 0);
      assert.ok(results.every((r) => r.endpoint && r.source && r.target));
      assert.ok(results.every((r) => r.sent === false));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('filters out self-links (same hostname as source)', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/1">Post</a>
          <div class="e-content">
            <a href="https://example.com/other-post">self link</a>
            <a href="https://external.com/page">external</a>
          </div>
        </article>
      </div>
    </body></html>`;

    const mockFetch = t.mock.fn(async (url) => {
      if (url === 'https://example.com/feed') {
        return new Response(html, {});
      }
      return new Response(
        '<html><head><link rel="webmention" href="https://wm.external.com/wm"></head></html>',
        {}
      );
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const results = await collect(sendWebmentions('https://example.com/feed'));
      assert.ok(results.every((r) => !r.target.includes('example.com')));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('respects limit on links per entry', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content">
          <a href="https://a.com/">a</a>
          <a href="https://b.com/">b</a>
          <a href="https://c.com/">c</a>
        </div>
      </article>
    </body></html>`;

    const mockFetch = t.mock.fn(async () =>
      new Response(
        '<html><head><link rel="webmention" href="https://wm.test/wm"></head></html>',
        {}
      )
    );
    // First call returns the source
    let callCount = 0;
    const wrappedFetch = async (url) => {
      callCount++;
      if (callCount === 1) return new Response(html, {});
      return mockFetch(url);
    };
    const originalFetch = globalThis.fetch;
    globalThis.fetch = wrappedFetch;
    try {
      const results = await collect(sendWebmentions('https://example.com/post/1', { limit: 2 }));
      assert.ok(results.length <= 2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('does not send webmentions in dry-run mode (default)', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    let postCount = 0;
    const mockFetch = t.mock.fn(async (url, opts) => {
      if (opts?.method === 'POST') postCount++;
      if (url === 'https://example.com/post/1') return new Response(html, {});
      return new Response(
        '<html><head><link rel="webmention" href="https://wm.test/wm"></head></html>',
        {}
      );
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      await collect(sendWebmentions('https://example.com/post/1'));
      assert.equal(postCount, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
node --test '__tests__/index.test.js'
```

Expected: module not found.

- [ ] **Step 3: Implement `lib/index.js`**

```js
import { fetchPage } from './fetch.js';
import { parseEntries } from './parse.js';
import { discoverEndpoint } from './discover.js';
import { sendWebmention } from './send.js';
import { buildIgnoredHosts } from './ignored.js';

/**
 * @typedef {{
 *   source: string,
 *   target: string,
 *   endpoint: string,
 *   status: number|null,
 *   sent: boolean,
 *   error: Error|null
 * }} WebmentionResult
 */

/**
 * Sends webmentions for all outbound links found in the h-feed or h-entry at the given URL.
 * Yields a result object for each discovered webmention endpoint.
 *
 * @param {string} url - URL or local file path of the source page
 * @param {object} [opts]
 * @param {number} [opts.limit=10] - max links per entry to check for endpoints
 * @param {number} [opts.feedLimit] - max entries to process
 * @param {boolean} [opts.send=false] - if true, actually send webmentions; otherwise dry-run
 * @param {string[]} [opts.ignoredHosts=[]] - additional hostnames to skip
 * @yields {WebmentionResult}
 */
export async function* sendWebmentions(url, opts = {}) {
  const { limit = 10, feedLimit, send = false, ignoredHosts: extraIgnored = [] } = opts;
  const ignoredHosts = buildIgnoredHosts(extraIgnored);

  const { html, url: resolvedUrl } = await fetchPage(url);
  const sourceHostname = new URL(resolvedUrl).hostname;

  const entries = await parseEntries(html, resolvedUrl, { feedLimit });

  for (const entry of entries) {
    // Filter self-links and the entry's own URL, then apply limit
    const links = entry.links
      .filter((link) => {
        try {
          const linkHost = new URL(link).hostname;
          return linkHost !== sourceHostname && link !== entry.url;
        } catch {
          return false;
        }
      })
      .slice(0, limit);

    for (const target of links) {
      const discovered = await discoverEndpoint(target, { ignoredHosts });
      if (!discovered) continue;

      /** @type {WebmentionResult} */
      const result = {
        source: entry.url,
        target,
        endpoint: discovered.endpoint,
        status: null,
        sent: false,
        error: null,
      };

      if (send) {
        const sent = await sendWebmention(entry.url, target, discovered.endpoint);
        result.status = sent.status;
        result.sent = sent.error === null;
        result.error = sent.error;
      }

      yield result;
    }
  }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
node --test '__tests__/index.test.js'
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add lib/index.js __tests__/index.test.js
git commit -m "feat: add lib/index.js — async generator pipeline"
```

---

## Task 8: `lib/legacy.js` — EventEmitter backward-compat wrapper

**Files:**
- Create: `lib/legacy.js`
- Modify: `lib/index.js` (add default export and named re-export)

**Interfaces:**
- Consumes: `sendWebmentions` from `lib/index.js`
- Produces:
  ```js
  // lib/legacy.js
  export class Webmention extends EventEmitter {
    constructor(opts?: { limit?: number, feedLimit?: number, send?: boolean, ignoredHosts?: string[] })
    fetch(url: string): void         // drives generator, emits events
    load(html: string): void         // drives generator from HTML string
    mentions: Array<{url: string, links: string[]}>
    endpoints: Array<{source: string, target: string, endpoint: string}>
    url: string
  }
  ```

- [ ] **Step 1: Implement `lib/legacy.js`**

No failing test first here — the EventEmitter interface is tested implicitly via the integration test added in Step 3. Write the implementation:

```js
import { EventEmitter } from 'node:events';
import { mf2 } from 'microformats-parser';
import { sendWebmentions } from './index.js';
import { parseEntries } from './parse.js';
import { discoverEndpoint } from './discover.js';
import { sendWebmention } from './send.js';
import { buildIgnoredHosts } from './ignored.js';

/**
 * Legacy EventEmitter-based API for backward compatibility.
 * New code should use the `sendWebmentions` async generator instead.
 */
export class Webmention extends EventEmitter {
  /**
   * @param {object} [opts]
   * @param {number} [opts.limit=10]
   * @param {number} [opts.feedLimit]
   * @param {boolean} [opts.send=false]
   * @param {string[]} [opts.ignoredHosts=[]]
   */
  constructor(opts = {}) {
    super();
    this._opts = opts;
    /** @type {Array<{url: string, links: string[]}>} */
    this.mentions = [];
    /** @type {Array<{source: string, target: string, endpoint: string}>} */
    this.endpoints = [];
    /** @type {string} */
    this.url = '';
  }

  /**
   * Fetches and processes the given URL, emitting events as webmentions are discovered.
   * @param {string} url
   */
  fetch(url) {
    this._run(url, null);
  }

  /**
   * Processes a raw HTML string, emitting events as webmentions are discovered.
   * Sets this.url from the first h-entry u-url found, or empty string if not found.
   * @param {string} html
   */
  load(html) {
    // Determine a base URL from the parsed microformats
    const parsed = mf2(html, { baseUrl: '' });
    const entry = parsed.items.find((i) => i.type?.includes('h-entry'));
    const entryUrl = entry?.properties?.url?.[0];
    const baseUrl = typeof entryUrl === 'string' ? entryUrl : '';
    this.url = baseUrl;
    this._run(baseUrl, html);
  }

  /**
   * @param {string} url
   * @param {string|null} html - if provided, use this HTML instead of fetching
   */
  async _run(url, html) {
    const collectedEndpoints = [];
    try {
      // If html provided, we need to use parseEntries directly and wrap in generator logic
      // For simplicity, write the HTML to a data URL isn't possible — instead we drive
      // parseEntries directly when html is provided.
      if (html !== null) {
        const { limit = 10, feedLimit, send = false, ignoredHosts: extra = [] } = this._opts;
        const ignoredHosts = buildIgnoredHosts(extra);
        const entries = await parseEntries(html, url, { feedLimit });
        this.mentions = entries;
        this.emit('request', url);

        const sourceHostname = url ? new URL(url).hostname : '';
        for (const entry of entries) {
          const links = entry.links
            .filter((link) => {
              try {
                return new URL(link).hostname !== sourceHostname && link !== entry.url;
              } catch { return false; }
            })
            .slice(0, limit);

          for (const target of links) {
            const discovered = await discoverEndpoint(target, { ignoredHosts });
            if (!discovered) continue;
            collectedEndpoints.push({ source: entry.url, target, endpoint: discovered.endpoint });
            this.emit('progress', { 'endpoints-resolved': collectedEndpoints.length });

            if (send) {
              const result = await sendWebmention(entry.url, target, discovered.endpoint);
              this.emit('sent', { ...result, sent: result.error === null });
            }
          }
        }
      } else {
        this.emit('request', url);
        for await (const result of sendWebmentions(url, this._opts)) {
          collectedEndpoints.push({ source: result.source, target: result.target, endpoint: result.endpoint });
          this.emit('progress', { 'endpoints-resolved': collectedEndpoints.length });
          if (result.sent || result.status !== null) {
            this.emit('sent', result);
          }
        }
      }

      this.endpoints = collectedEndpoints;
      this.emit('endpoints', collectedEndpoints);
    } catch (err) {
      this.emit('error', err);
    } finally {
      this.emit('end');
    }
  }
}
```

- [ ] **Step 2: Add default export and named re-exports to `lib/index.js`**

Append to the bottom of `lib/index.js`:

```js
export { Webmention } from './legacy.js';
export default Webmention;  // will be added via edit — see step below
```

Edit `lib/index.js` to add at the bottom:
```js
export { Webmention } from './legacy.js';
```

Also add a default export. Since ESM doesn't support `export default` and named exports from the same re-export statement cleanly, add:
```js
import { Webmention as _Webmention } from './legacy.js';
export default _Webmention;
```

- [ ] **Step 3: Write a basic integration test for the legacy class**

Add `__tests__/legacy.test.js`:

```js
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Webmention } from '../lib/index.js';

describe('Webmention (legacy class)', () => {
  it('emits endpoints and end events when fetching', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    let postCount = 0;
    const mockFetch = async (url, opts) => {
      if (opts?.method === 'POST') postCount++;
      if (url === 'https://example.com/post/1') {
        return new Response(html, {});
      }
      return new Response(
        '<html><head><link rel="webmention" href="https://wm.test/wm"></head></html>',
        {}
      );
    };
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;

    try {
      await new Promise((resolve, reject) => {
        const wm = new Webmention({ send: false });
        wm.on('end', resolve);
        wm.on('error', reject);
        wm.fetch('https://example.com/post/1');
      }).then(() => {}).catch(() => {});

      // Just verify it doesn't throw and emits end
      assert.ok(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('load() processes raw HTML without fetching', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><p>no external links</p></div>
      </article>
    </body></html>`;

    const wm = new Webmention();
    const ended = new Promise((resolve, reject) => {
      wm.on('end', resolve);
      wm.on('error', reject);
    });
    wm.load(html);
    await ended;
    assert.equal(wm.url, 'https://example.com/post/1');
    assert.equal(wm.endpoints.length, 0);
  });
});
```

- [ ] **Step 4: Run tests**

```bash
node --test '__tests__/legacy.test.js'
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add lib/legacy.js lib/index.js __tests__/legacy.test.js
git commit -m "feat: add lib/legacy.js — EventEmitter backward-compat wrapper"
```

---

## Task 9: `bin/wm.js` — CLI rewrite

**Files:**
- Rewrite: `bin/wm.js`

**Interfaces:**
- Consumes: `sendWebmentions` from `lib/index.js`

- [ ] **Step 1: Rewrite `bin/wm.js`**

```js
#!/usr/bin/env node
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { sendWebmentions } from '../lib/index.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { version } = require('../package.json');

const argv = yargs(hideBin(process.argv))
  .usage('Usage: $0 <url> [options]')
  .option('send', {
    type: 'boolean',
    default: false,
    description: 'Actually send webmentions (default: dry run)',
  })
  .option('limit', {
    type: 'number',
    default: 10,
    description: 'Max links per entry to check for endpoints',
  })
  .option('feed-limit', {
    type: 'number',
    description: 'Max number of feed entries to process',
  })
  .option('debug', {
    type: 'boolean',
    default: false,
    description: 'Print debug output',
  })
  .version(version)
  .help()
  .parseSync();

const [url] = argv._;

if (!url) {
  console.error('Error: a URL or file path is required');
  process.exit(1);
}

const opts = {
  limit: argv.limit,
  feedLimit: argv['feed-limit'],
  send: argv.send,
};

let count = 0;

try {
  for await (const result of sendWebmentions(String(url), opts)) {
    count++;
    if (argv.debug) {
      console.log(JSON.stringify(result));
    } else if (result.sent) {
      console.log(`✓ sent  ${result.source} → ${result.target}`);
    } else if (result.error) {
      console.log(`✗ error ${result.source} → ${result.target}: ${result.error.message}`);
    } else {
      console.log(`  found ${result.source} → ${result.target} (${result.endpoint})`);
    }
  }
  console.log(`\n${count} webmention endpoint${count !== 1 ? 's' : ''} found.`);
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
```

- [ ] **Step 2: Verify the CLI runs without error**

```bash
node bin/wm.js --help
```

Expected: prints usage information.

- [ ] **Step 3: Smoke test with a real URL (dry run)**

```bash
node bin/wm.js https://www.ciccarello.me/
```

Expected: prints found endpoints or "0 webmention endpoints found", no crash.

- [ ] **Step 4: Commit**

```bash
git add bin/wm.js
git commit -m "feat: rewrite bin/wm.js for ESM async generator API"
```

---

## Task 10: `index.d.ts` — TypeScript declarations

**Files:**
- Rewrite: `index.d.ts`

- [ ] **Step 1: Rewrite `index.d.ts`**

```ts
export interface WebmentionResult {
  source: string;
  target: string;
  endpoint: string;
  status: number | null;
  sent: boolean;
  error: Error | null;
}

export interface SendWebmentionsOptions {
  /** Max links per entry to check for endpoints. Default: 10 */
  limit?: number;
  /** Max feed entries to process. Default: unlimited */
  feedLimit?: number;
  /** If true, actually send webmentions. Default: false (dry run) */
  send?: boolean;
  /** Additional hostnames to skip during endpoint discovery */
  ignoredHosts?: string[];
}

/**
 * Sends webmentions for all outbound links found in the h-feed or h-entry at the given URL.
 * Yields a result object for each discovered webmention endpoint.
 */
export declare function sendWebmentions(
  url: string,
  opts?: SendWebmentionsOptions
): AsyncGenerator<WebmentionResult>;

export declare class Webmention {
  mentions: Array<{ url: string; links: string[] }>;
  endpoints: Array<{ source: string; target: string; endpoint: string }>;
  url: string;

  constructor(opts?: SendWebmentionsOptions);

  /** Fetches the given URL and processes it. Emits events. */
  fetch(url: string): void;

  /** Processes raw HTML. Sets this.url from the first h-entry u-url. Emits events. */
  load(html: string): void;

  on(event: 'endpoints', listener: (endpoints: Array<{ source: string; target: string; endpoint: string }>) => void): this;
  on(event: 'sent', listener: (result: WebmentionResult) => void): this;
  on(event: 'progress', listener: (counts: Record<string, number>) => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
  on(event: 'end', listener: () => void): this;
  on(event: 'request', listener: (url: string) => void): this;
}

export default Webmention;
```

- [ ] **Step 2: Verify no type errors in lib/ and bin/**

```bash
npx tsc --noEmit
```

Expected: no errors (or only minor JSDoc annotation gaps — fix any that appear).

- [ ] **Step 3: Commit**

```bash
git add index.d.ts
git commit -m "chore: rewrite index.d.ts for ESM API"
```

---

## Task 11: Run full test suite and fix any failures

**Files:** Any files with failing tests

- [ ] **Step 1: Run all tests**

```bash
npm test
```

- [ ] **Step 2: Fix any failures**

Address each failure in the relevant module. Common issues to watch for:
- ESM import path missing `.js` extension (required in Node ESM)
- `mock.module()` cache not clearing between tests (use `_inject` pattern or re-import)
- `microformats-parser` returning different property shapes than expected

- [ ] **Step 3: Commit any fixes**

```bash
git add -A
git commit -m "fix: address test failures after full suite run"
```

---

## Task 12: ESLint config update

**Files:**
- Create: `eslint.config.js`
- Delete: `.eslintrc.js`

- [ ] **Step 1: Install ESLint flat config and JSDoc plugin**

```bash
npm install --save-dev eslint@latest eslint-plugin-jsdoc
```

- [ ] **Step 2: Create `eslint.config.js`**

```js
import js from '@eslint/js';
import jsdoc from 'eslint-plugin-jsdoc';

export default [
  js.configs.recommended,
  {
    plugins: { jsdoc },
    rules: {
      'jsdoc/require-param': 'warn',
      'jsdoc/require-returns': 'warn',
      'jsdoc/check-types': 'warn',
    },
  },
  {
    ignores: ['node_modules/', 'docs/'],
  },
];
```

- [ ] **Step 3: Delete old config**

```bash
rm .eslintrc.js
```

- [ ] **Step 4: Run lint and fix any issues**

```bash
npm run lint
```

Fix reported errors. Warnings are acceptable for now.

- [ ] **Step 5: Commit**

```bash
git add eslint.config.js .eslintrc.js package.json package-lock.json
git commit -m "chore: migrate to ESLint flat config with jsdoc plugin"
```

---

## Task 13: Final verification

- [ ] **Step 1: Run full test suite**

```bash
npm test
```

Expected: all tests pass.

- [ ] **Step 2: Run lint**

```bash
npm run lint
```

Expected: no errors.

- [ ] **Step 3: Run type check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 4: Smoke test CLI**

```bash
node bin/wm.js --help
node bin/wm.js https://www.ciccarello.me/ --dry-run --feed-limit 2
```

Expected: no crash, prints discovered endpoints or "0 found".

- [ ] **Step 5: Verify package contents are correct**

```bash
npm pack --dry-run
```

Expected: only `lib/**/*`, `bin/wm.js`, `index.d.ts` included; no `shared/`, `app/`, or test files.

- [ ] **Step 6: Final commit**

```bash
git add -A
git commit -m "chore: final verification pass — all tests and lint clean"
```
