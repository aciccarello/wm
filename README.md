# @aciccarello/webmention

A lightweight Node.js library for sending [webmentions](https://www.w3.org/TR/webmention/) from sites that use [microformats](https://microformats.org/). No external service required, no token needed.

This package was created as a simpler, low-dependency alternative to existing webmention senders. It focuses purely on sites marked up with microformats — no RSS/Atom feed support, no web UI. If your site publishes `h-feed` or `h-entry` markup, this tool will find your outbound links, discover webmention endpoints, and send notifications.

Forked from [@rem](https://remysharp.com)'s [`@remy/webmention`](https://www.npmjs.com/package/@remy/webmention) and substantially rewritten.

## Installation

```sh
npm install @aciccarello/webmention
```

Requires Node.js 22 or later.

## CLI Usage

```sh
# Dry run — discover endpoints without sending
npx webmention https://yoursite.com/posts/all/

# Actually send webmentions
npx webmention https://yoursite.com/posts/all/ --send

# Only process entries published after a given date
npx webmention https://yoursite.com/posts/all/ --send --since 2024-06-01T00:00:00Z

# Limit to the 3 most recent feed entries
npx webmention https://yoursite.com/posts/all/ --send --feed-limit 3

# Read a local HTML file instead of fetching a URL
npx webmention ./dist/index.html --send
```

### CLI Options

| Option | Default | Description |
|--------|---------|-------------|
| `--send` | false | Actually send webmentions (default is dry run) |
| `--limit n` | 10 | Max outbound links per entry to check |
| `--feed-limit n` | — | Max feed entries to process |
| `--since <date>` | — | ISO 8601 date; only entries published after this date |
| `--allow-local` | false | Allow discovery against localhost and private IPs |
| `--debug` | false | Print full result objects as JSON |
| `--version` | | Print version |
| `--help` | | Print help |

### Use in a build workflow

```json
{
  "scripts": {
    "postbuild": "webmention https://yoursite.com/posts/all/ --send --feed-limit 5"
  }
}
```

## API Usage

### `discoverAndSendWebmentions(url, opts)` — async generator

The primary API. Fetches the page at `url`, parses microformats to find entries and their outbound links, discovers webmention endpoints, and optionally sends webmentions. Yields a result object for each discovered endpoint.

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
| `feedLimit` | number | — | Max feed entries to process |
| `since` | string | — | ISO 8601 date; filter entries by published date |
| `ignoredHosts` | string[] | — | Additional hostnames to skip |
| `allowLocal` | boolean | false | Allow localhost and private IPs |

### `discoverEndpoint(targetUrl, opts)` — single URL discovery

Finds the webmention endpoint for one URL. Checks the HTTP `Link` header first, then the HTML body.

```js
import { discoverEndpoint } from '@aciccarello/webmention';

const result = await discoverEndpoint('https://example.com/some-post');
if (result) {
  console.log(result.endpoint); // 'https://webmention.example.com/endpoint'
}
```

### `sendWebmention(source, target, endpoint)` — single send

Sends one webmention via HTTP POST. Never throws — errors are returned in the result object.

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

### Legacy EventEmitter API

For backward compatibility, the package also exports a `Webmention` class with an EventEmitter interface.

```js
import Webmention from '@aciccarello/webmention';

const wm = new Webmention({ send: true });
wm.on('endpoints', (endpoints) => console.log(endpoints));
wm.on('sent', (result) => console.log('sent', result));
wm.on('end', () => console.log('done'));
wm.fetch('https://yoursite.com/posts/all/');
```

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
    <p class="p-summary">A short summary — the library will fetch the full post URL to find links.</p>
  </article>
</div>
```

**Key properties:**

- `h-feed` — marks the container as a feed
- `h-entry` — marks each post
- `u-url` — the canonical URL of the entry; required for the library to identify which entry it's looking at
- `dt-published` — publication date; used for `--since` filtering
- `e-content` — full HTML content; links inside are extracted directly
- `p-summary` — if present instead of `e-content`, the library fetches `u-url` to get the full content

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

## License

MIT
