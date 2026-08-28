# @aciccarello/webmention

A lightweight Node.js library for sending [webmentions](https://www.w3.org/TR/webmention/) from sites that use [microformats](https://microformats.org/).

This package was created as a simpler, low-dependency alternative to existing webmention senders.
It is written using modern JavaScript APIs with both a CLI and collection of exported functions.
It focuses on providing base webmention sending functions and more complex tools for sites marked up with microformats.
If your site publishes `h-feed` or `h-entry` markup, this tool will find your outbound links, discover webmention endpoints, and send notifications.

Originally forked from [@remy](https://remysharp.com)'s [`@remy/webmention`](https://www.npmjs.com/package/@remy/webmention) and substantially rewritten.
Note that RSS/Atom feed support was dropped.

## Installation

```sh
npm install @aciccarello/webmention
```

Requires Node.js 22 or later for CLI and Node.js usage. The core API is also compatible with browser environments via a bundler — see [Browser usage](#browser-usage).

## CLI Usage

```sh
# Dry run — discover endpoints without sending
npx @aciccarello/webmention https://yoursite.com/posts/all/

# Actually send webmentions
npx @aciccarello/webmention https://yoursite.com/posts/all/ --send

# Only process entries published after a given date
npx @aciccarello/webmention https://yoursite.com/posts/all/ --send --since 2024-06-01T00:00:00Z

# Limit to the 3 most recent feed entries
npx @aciccarello/webmention https://yoursite.com/posts/all/ --send --feed-limit 3

# Read a local HTML file instead of fetching a URL
npx @aciccarello/webmention ./dist/index.html --send
```

### CLI Options

| Option | Default | Description |
|--------|---------|-------------|
| `--send` | false | Actually send webmentions (default is dry run) |
| `--limit n` | 10 | Max outbound links per entry to check |
| `--feed-limit n` | 10 | Max feed entries to process |
| `--since <date>` | — | ISO 8601 date; only send for entries published/updated after this date |
| `--allow-local` | false | Allow discovery against localhost and private IPs |
| `--debug` | false | Print full result objects as JSON |
| `--version` | | Print version |
| `--help` | | Print help |

## API Usage

### `discoverAndSendWebmentions(url, opts)` — async generator

The primary, complex API. Fetches the page at `url`, parses microformats to find entries and their outbound links, discovers webmention endpoints, and optionally sends webmentions. Yields a result object for each discovered endpoint.

```js
import { discoverAndSendWebmentions } from '@aciccarello/webmention';

for await (const result of discoverAndSendWebmentions('https://yoursite.com/posts/all/', {
  send: true,
  feedLimit: 5,
  since: '2024-06-01T00:00:00Z',
})) {
  if (result.sent) {
    console.log(`Sent: ${result.source} → ${result.target}`);
  } else if (result.error) {
    console.error(`Failed: ${result.target}`, result.error.message);
  } else {
    console.log(`Found endpoint: ${result.endpoint} for ${result.target}`);
  }
}
```

**Options:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `send` | boolean | false | Send webmentions; false = dry run |
| `limit` | number | 10 | Max outbound links per entry to check |
| `feedLimit` | number | 10 | Max feed entries to process |
| `since` | string | — | ISO 8601 date; only include entries published or updated after this date |
| `ignoredHosts` | string[] | — | Additional hostnames to skip during endpoint discovery |
| `allowLocal` | boolean | false | Allow discovery against localhost and private IPs |
| `fetchWrapper` | function | — | Custom fetch implementation for all HTTP requests; useful for proxying in browser environments |
| `html` | string | — | Pre-fetched HTML; if provided the `url` is used as the base URL and no source page fetch is made |
| `log` | function | — | Callback for structured log events: `{ type: 'entry' \| 'endpoint:found' \| 'endpoint:none' \| 'send:error', ... }` |

### `discoverEndpoint(targetUrl, opts)` — single URL discovery

Finds the webmention endpoint for one URL. Checks the HTTP `Link` header first, then the HTML body. Returns `null` for invalid URLs, ignored hosts, local/private addresses, or when no endpoint is found. The discovered endpoint URL is also validated against local-address rules to prevent SSRF.

Results are cached per URL within a process. If you need to re-discover an endpoint (e.g. in a long-running server), call `clearEndpointCache()`. Caching is automatically skipped when `fetchWrapper` is provided.

```js
import { discoverEndpoint, clearEndpointCache } from '@aciccarello/webmention';

const result = await discoverEndpoint('https://example.com/some-post');
if (result) {
  console.log(result.target);   // 'https://example.com/some-post'
  console.log(result.endpoint); // 'https://webmention.example.com/endpoint'
}

// Clear the cache if you need fresh discovery results
clearEndpointCache();
```

**Options:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `ignoredHosts` | string[] | — | Hostnames to skip without fetching |
| `allowLocal` | boolean | false | Allow discovery against localhost and private IPs |
| `fetchWrapper` | function | — | Custom fetch implementation |
| `timeoutMs` | number | 30000 | Request timeout in milliseconds |

### `fetchLatestPostDate(url, opts)` — find most recent published or updated date

Fetches a page and returns the most recent `dt-published` or `dt-updated` date found in its microformats. Useful for determining a `since` cutoff before the next run of `discoverAndSendWebmentions`.

Returns `null` if no date properties are found.

```js
import { fetchLatestPostDate } from '@aciccarello/webmention';

const latest = await fetchLatestPostDate('https://yoursite.com/posts/all/');
if (latest) {
  console.log('Latest post date:', latest.toISOString());
  // Pass to discoverAndSendWebmentions on next run:
  // discoverAndSendWebmentions(url, { since: latest.toISOString() })
}
```

**Options:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `fetchWrapper` | function | — | Custom fetch implementation |
| `timeoutMs` | number | 30000 | Request timeout in milliseconds |

### `sendWebmention(source, target, endpoint, opts)` — single send

Sends one webmention via HTTP POST. Never throws — errors are returned in the result object. A 30-second timeout is applied by default.

```js
import { sendWebmention } from '@aciccarello/webmention';

const result = await sendWebmention(
  'https://yoursite.com/post/1',   // source
  'https://example.com/post/2',    // target you are mentioning
  'https://webmention.example.com/endpoint'
);

if (result.error) {
  console.error(result.error.message);
} else {
  console.log('Sent, status:', result.status);
}
```

**Options:**

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `fetchWrapper` | function | — | Custom fetch implementation |
| `timeoutMs` | number | 30000 | Request timeout in milliseconds |

### Legacy EventEmitter API

For backward compatibility, the package also exports a `Webmention` class with an EventEmitter interface. The `sent` event emits `endpoint` as `{ url, type }` for compatibility with callers that used the original library.

```js
import Webmention from '@aciccarello/webmention';

const wm = new Webmention({ send: true });
wm.on('endpoints', (endpoints) => console.log(endpoints));
wm.on('sent', (result) => {
  console.log(`Sent to ${result.endpoint.url}`);
  if (result.error) console.error(result.error);
});
wm.on('end', () => console.log('done'));
wm.fetch('https://yoursite.com/posts/all/');
```

**Constructor options:** accepts the same options as `discoverAndSendWebmentions` except `html` and `log`. The `since` option is only applied when using `fetch()`, not `load()`.

**Events:**

| Event | Payload | Description |
|-------|---------|-------------|
| `endpoints` | `Array<{source, target, endpoint}>` | All discovered endpoints, emitted once at the end |
| `sent` | `{source, target, endpoint: {url, type}, status, error}` | Each webmention sent (only when `send: true`) |
| `log` | `{type, ...}` | Structured log events (entry found, endpoint discovery results) |
| `progress` | `{'endpoints-resolved': number}` | Running count of endpoints discovered |
| `error` | `Error` | Fatal error; processing stops |
| `end` | — | Processing complete |
| `request` | `string` | URL of the source page being processed |

## Browser usage

The core API (`discoverAndSendWebmentions`, `discoverEndpoint`, `sendWebmention`, `fetchLatestPostDate`) is browser-compatible. The legacy `Webmention` class is excluded from the browser build as it depends on Node.js's `EventEmitter`. Attempting to import it in a browser bundle will result in `undefined`.

When bundling for the browser, bundlers that respect the `browser` export condition (Vite, webpack, Rollup, Parcel) will automatically use the browser entry point:

```js
// ✅ works in browser
import { discoverAndSendWebmentions } from '@aciccarello/webmention';

// ❌ Webmention class is not available in browser builds
import Webmention from '@aciccarello/webmention'; // undefined in browser
```

### CORS

`discoverEndpoint` fetches third-party URLs to find webmention endpoints. In a browser these requests are subject to [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS) — most personal sites do not set `Access-Control-Allow-Origin` headers, so direct discovery will be blocked.

The solution is to route discovery requests through a same-origin proxy on your server using the `fetchWrapper` option:

```js
import { discoverAndSendWebmentions } from '@aciccarello/webmention';

// Route discovery fetches through your server-side proxy.
// The proxy fetches the target URL server-side and returns the response.
// Send requests go directly to the endpoint (same-origin POST is fine).
const fetchWrapper = async (url, opts) => {
  if (opts?.method === 'POST') {
    // Send webmentions directly — no CORS issue for POST to a known endpoint
    return fetch(url, opts);
  }
  // Proxy GET requests for endpoint discovery
  return fetch(`/api/webmention-proxy?url=${encodeURIComponent(url)}`);
};

for await (const result of discoverAndSendWebmentions('https://yoursite.com/feed', {
  send: true,
  fetchWrapper,
})) {
  console.log(result);
}
```

Your proxy endpoint (`/api/webmention-proxy`) should fetch the requested URL server-side and return the response body and headers (particularly `Link` headers, which carry webmention endpoint declarations).

## Migrating from `@remy/webmention`

### ESM preferred; limited CJS support

This package is written as ESM. The full API (`discoverAndSendWebmentions`, `discoverEndpoint`, `sendWebmention`) is only available via ESM `import`.

For CommonJS callers, a CJS wrapper is provided that exposes **only the legacy `Webmention` class**. Using it will emit a deprecation warning at runtime.

```js
// ✅ ESM — full API available
import { discoverAndSendWebmentions } from '@aciccarello/webmention';
import Webmention from '@aciccarello/webmention';

// ✅ CJS — legacy class only, deprecation warning emitted
const Webmention = require('@aciccarello/webmention');

// ✅ dynamic import in CJS — full API, no deprecation warning
const { discoverAndSendWebmentions } = await import('@aciccarello/webmention');
```

### RSS/Atom feeds not supported

This library only processes pages with microformats markup (`h-feed`, `h-entry`). If you were passing an RSS or Atom feed URL, switch to your site's HTML feed page instead and ensure it and the post pages are correctly marked up (see [Required Microformats](#required-microformats)).

### `sent` result shape

If you continue using the legacy `Webmention` class, the `sent` event shape is unchanged — `result.endpoint` is still `{ url, type }`.

If you migrate to the new `discoverAndSendWebmentions` generator, `result.endpoint` is a plain string (the endpoint URL directly) rather than an object.


## Required Microformats

This library reads microformats markup from your pages. Here is the markup it expects.

### Feed page (`h-feed`)

A page listing multiple posts. The library reads the `h-feed` container and processes each `h-entry` child.

```html
<div class="h-feed">
  <article class="h-entry">
    <a class="u-url" href="https://yoursite.com/posts/hello-world/">Hello World</a>
    <time class="dt-published" datetime="2024-06-15T12:00:00Z">June 15, 2024</time>
    <div class="e-content">
      <p>I enjoyed reading <a href="https://example.com/interesting-post">this post</a>.</p>
    </div>
  </article>
  <article class="h-entry">
    <a class="u-url" href="https://yoursite.com/posts/a-reply/">A Reply</a>
    <time class="dt-published" datetime="2024-06-10T09:00:00Z">June 10, 2024</time>
    <p class="p-summary">A short summary — no e-content, so the library will fetch the full post URL to extract links.</p>
  </article>
</div>
```

**Key properties:**

- `h-feed` — marks the container as a feed
- `h-entry` — marks each post
- `u-url` — the canonical URL of the entry; required for the library to identify which entry it's looking at
- `dt-published` — publication date; used for `--since` filtering
- `e-content` — full HTML content; links inside are extracted directly
- `p-summary` — if an entry has no `e-content`, the library fetches `u-url` to get the full page content and extract links from there

### Single post page (`h-entry`)

A single post page. The library matches the `h-entry` whose `u-url` equals the page URL.

```html
<article class="h-entry">
  <a class="u-url" href="https://yoursite.com/posts/hello-world/">Hello World</a>
  <time class="dt-published" datetime="2024-06-15T12:00:00Z">June 15, 2024</time>
  <div class="e-content">
    <p>I enjoyed reading <a href="https://example.com/interesting-post">this post</a>.</p>
  </div>
</article>
```

### Interaction properties

Links to other posts via interaction properties are also picked up and sent webmentions:

```html
<article class="h-entry">
  <a class="u-url" href="https://yoursite.com/posts/my-reply/">My Reply</a>
  <!-- in-reply-to, like-of, repost-of, bookmark-of, mention-of -->
  <a class="u-in-reply-to" href="https://example.com/original-post">In reply to this post</a>
  <div class="e-content">
    <p>Great post!</p>
  </div>
</article>
```

Supported interaction properties: `u-in-reply-to`, `u-like-of`, `u-repost-of`, `u-bookmark-of`, `u-mention-of`.

Arbitrary `u-*` URL properties (e.g. `u-bridgy-fed`) are also sent webmentions.

### Recipes (`h-recipe`)

`h-recipe` items are treated identically to `h-entry` — both as single-post pages and as children of an `h-feed`.

## FAQ

### Why drop RSS support?

Because parsing RSS is additional complexity and included other libraries.
Plus, when I used RSS for webmention sending in the past I kept finding there were URLs like syndication links that I kept forgetting to add to my RSS feed template.
Sticking with h-feeds makes it easier to parse, easier to debug, and gives fewer ways for me to mess things up.

### How can I use this with Netlify?

You're in luck! This is my use case. See https://github.com/aciccarello/netlify-plugin-webmentions for instructions.

### My site's microformats structure is not supported. Can you fix the library?

Possibly! I've been fairly opinionated about feed and h-entry parsing so ideally you'd "improve" your markup.
But if you have a valid use case and it's not too much complexity I'm open to suggestions.

### Can you add X feature?

Possibly! But as a heads up, my goal is simplicity, NOT to add all possible features. 
Your request may get rejected.
It's not personal.
In general, if a new dependency is needed I will probably decline.

### Are PRs welcome?

Yes! Please be sure to include appropriate tests and a full explanation of your use case.

### What is with the legacy API?

That API is to make it somewhat easier to migrate from the [original library](https://github.com/remy/wm) which had an event emitter architecture.
But support hasn't been fully tested and it may be removed in some future release (undecided).

### Did you use AI to write this?

Yes, I would not have been able to rewrite the service in a day on my own.
I've focused on a broad test suite and done my best to check quality but as with most of my open source code I make no guarantees.

## License

MIT
