import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseEntries, fetchLatestPostDate } from '../lib/parse.js';
import { mockResponseFetch } from './helpers/fetch-mock.js';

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
    const entries = await parseEntries(html, 'https://example.com/', {
      feedLimit: 1,
    });
    assert.equal(entries.length, 1);
  });

  it('filters entries published after the since date', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/new">New post</a>
          <time class="dt-published" datetime="2024-03-01T12:00:00Z"></time>
          <div class="e-content"><a href="https://target-new.com/">link</a></div>
        </article>
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/old">Old post</a>
          <time class="dt-published" datetime="2024-01-01T12:00:00Z"></time>
          <div class="e-content"><a href="https://target-old.com/">link</a></div>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/', {
      since: '2024-02-01T00:00:00Z',
    });
    assert.equal(entries.length, 1);
    assert.equal(entries[0].url, 'https://example.com/post/new');
  });

  it('excludes entries published exactly at the since date', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/exact">Exact post</a>
          <time class="dt-published" datetime="2024-02-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://target-exact.com/">link</a></div>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/', {
      since: '2024-02-01T00:00:00Z',
    });
    assert.equal(entries.length, 0);
  });

  it('includes entries updated after the since date even if published before', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/updated">Updated post</a>
          <time class="dt-published" datetime="2024-01-01T00:00:00Z"></time>
          <time class="dt-updated" datetime="2024-03-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://target.com/">link</a></div>
        </article>
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/old">Old post</a>
          <time class="dt-published" datetime="2024-01-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://target-old.com/">link</a></div>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/', {
      since: '2024-02-01T00:00:00Z',
    });
    assert.equal(entries.length, 1);
    assert.equal(
      entries[0].url,
      'https://example.com/post/updated',
      'entry updated after since should be included even if published before'
    );
  });

  it('includes entries where either published or updated is after the since date', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/new-published">New published</a>
          <time class="dt-published" datetime="2024-03-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://t1.com/">link</a></div>
        </article>
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/old-updated">Old published, recently updated</a>
          <time class="dt-published" datetime="2024-01-01T00:00:00Z"></time>
          <time class="dt-updated" datetime="2024-03-15T00:00:00Z"></time>
          <div class="e-content"><a href="https://t2.com/">link</a></div>
        </article>
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/old">Old post, no update</a>
          <time class="dt-published" datetime="2024-01-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://t3.com/">link</a></div>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/', {
      since: '2024-02-01T00:00:00Z',
    });
    assert.equal(entries.length, 2);
    assert.ok(
      entries.some((e) => e.url === 'https://example.com/post/new-published')
    );
    assert.ok(
      entries.some((e) => e.url === 'https://example.com/post/old-updated')
    );
  });

  it('includes all entries when since is not provided', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/a">Post A</a>
          <time class="dt-published" datetime="2024-01-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://target-a.com/">link</a></div>
        </article>
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/b">Post B</a>
          <time class="dt-published" datetime="2023-01-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://target-b.com/">link</a></div>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/');
    assert.equal(entries.length, 2);
  });

  it('feedLimit applies after since filtering so all matching entries are counted before limiting', async () => {
    // Feed has 3 entries: old first, then 2 new. feedLimit is 2.
    // If feedLimit ran BEFORE since, the first 2 (old + new-1) would be taken,
    // and since would then filter out old, leaving only 1 result — test would fail.
    // Correct order: since filters first (old removed), then feedLimit takes 2 new ones.
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/old">Old</a>
          <time class="dt-published" datetime="2024-01-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://t1.com/">link</a></div>
        </article>
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/new-1">New 1</a>
          <time class="dt-published" datetime="2024-03-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://t2.com/">link</a></div>
        </article>
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/new-2">New 2</a>
          <time class="dt-published" datetime="2024-04-01T00:00:00Z"></time>
          <div class="e-content"><a href="https://t3.com/">link</a></div>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/', {
      since: '2024-02-01T00:00:00Z',
      feedLimit: 2,
    });
    assert.equal(entries.length, 2, 'both new entries should be returned');
    assert.ok(
      entries.every((e) => e.url.includes('new')),
      'old entry should be excluded'
    );
  });

  it('fetches full entry page when entry has only a summary', async () => {
    const html = await fixture('h-entry-summary.html');
    const fullHtml = await fixture('h-entry-full.html');

    // Inject fetchWrapper that returns the full entry HTML
    const entries = await parseEntries(html, 'https://example.com/', {
      fetchWrapper: mockResponseFetch({
        body: fullHtml,
        url: 'https://example.com/post/3',
      }),
    });

    assert.equal(entries.length, 1);
    assert.ok(entries[0].links.includes('https://target4.com/page'));
    // Should NOT include links from other entries on the fetched page
    assert.ok(!entries[0].links.includes('https://target5.com/page'));
  });

  it('finds matching entry when full page wraps entries in an h-feed', async () => {
    const summaryHtml = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/9">Post 9</a>
          <p class="p-summary">Summary only.</p>
        </article>
      </div>
    </body></html>`;
    const fullPageHtml = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/9">Post 9</a>
          <div class="e-content"><p>Full content with <a href="https://target9.com/page">target9</a>.</p></div>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(summaryHtml, 'https://example.com/', {
      fetchWrapper: mockResponseFetch({
        body: fullPageHtml,
        url: 'https://example.com/post/9',
      }),
    });
    assert.equal(entries.length, 1);
    assert.ok(entries[0].links.includes('https://target9.com/page'));
  });

  it('treats a single h-entry page as one entry when u-url matches page URL', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/5">Post</a>
        <div class="e-content"><a href="https://target.com/">link</a></div>
      </article>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/post/5');
    assert.equal(entries.length, 1);
    assert.ok(entries[0].links.includes('https://target.com/'));
  });

  it('returns no entries when page has no h-feed and no h-entry matching the page URL', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/different-post">Other post</a>
        <div class="e-content"><a href="https://target.com/">link</a></div>
      </article>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/post/5');
    assert.equal(entries.length, 0);
  });

  it('does not infer multiple top-level h-entries as an h-feed', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/a">Post A</a>
        <div class="e-content"><a href="https://target-a.com/">link</a></div>
      </article>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/b">Post B</a>
        <div class="e-content"><a href="https://target-b.com/">link</a></div>
      </article>
    </body></html>`;
    // Neither entry URL matches the page URL, so no entries returned
    const entries = await parseEntries(html, 'https://example.com/');
    assert.equal(entries.length, 0);
  });

  it('extracts interaction property links (in-reply-to, like-of, etc)', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/5">Post</a>
        <a class="u-in-reply-to" href="https://reply-target.com/post">reply</a>
        <div class="e-content"><p>content</p></div>
      </article>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/post/5');
    assert.ok(entries[0].links.includes('https://reply-target.com/post'));
  });

  it('extracts u-* property links even when there is no e-content', async () => {
    // An h-entry for a read-of, watch-of, listen-of etc. may have no e-content
    // but still has a u-* property pointing to the target — that URL should be
    // returned as a link so webmentions can be sent to it.
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/read/1">Read post</a>
        <a class="u-read-of" href="https://book.example.com/isbn/123">Book</a>
      </article>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/read/1');
    assert.equal(entries.length, 1);
    assert.ok(
      entries[0].links.includes('https://book.example.com/isbn/123'),
      'u-read-of link should be extracted even without e-content'
    );
  });

  it('treats h-recipe the same as h-entry on a single-post page', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-recipe">
        <a class="u-url" href="https://example.com/recipes/tacos">Tacos</a>
        <div class="e-content"><a href="https://source.com/original">original</a></div>
      </article>
    </body></html>`;
    const entries = await parseEntries(
      html,
      'https://example.com/recipes/tacos'
    );
    assert.equal(entries.length, 1);
    assert.ok(entries[0].links.includes('https://source.com/original'));
  });

  it('treats h-recipe children of an h-feed as entries', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-recipe">
          <a class="u-url" href="https://example.com/recipes/tacos">Tacos</a>
          <div class="e-content"><a href="https://source.com/taco">taco link</a></div>
        </article>
        <article class="h-recipe">
          <a class="u-url" href="https://example.com/recipes/pizza">Pizza</a>
          <div class="e-content"><a href="https://source.com/pizza">pizza link</a></div>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/recipes/');
    assert.equal(entries.length, 2);
    assert.ok(entries[0].links.includes('https://source.com/taco'));
    assert.ok(entries[1].links.includes('https://source.com/pizza'));
  });

  it('returns no entries when page has no h-feed, h-entry, or h-recipe', async () => {
    const html = `<!DOCTYPE html><html><body><p>plain page</p></body></html>`;
    const entries = await parseEntries(html, 'https://example.com/');
    assert.equal(entries.length, 0);
  });

  it('respects feedLimit when entries require fetching full pages (real-world fixture)', async () => {
    const BASE = 'https://www.ciccarello.me';
    const feedUrl = `${BASE}/posts/all/`;
    const feedHtml = await fixture('ciccarello-posts-all.html');

    // Map each entry URL to its saved fixture file.
    // The feed entries have only p-summary, so parseEntries fetches each entry's full page.
    // fetchWrapper is injected to serve the local fixtures instead of making real network calls.
    const entryFixtures = {
      [`${BASE}/posts/2026/08/27/good-idea-problems/`]:
        'ciccarello-good-idea-problems.html',
      [`${BASE}/posts/2026/08/27/omnibear-wp-fix/`]:
        'ciccarello-omnibear-wp-fix.html',
      [`${BASE}/posts/2026/08/26/supergirl-surf/`]:
        'ciccarello-supergirl-surf.html',
      [`${BASE}/posts/2026/08/25/2f0bd/`]: 'ciccarello-2f0bd.html',
    };
    const fetchWrapper = async (url) => {
      const html = await fixture(entryFixtures[url]);
      return mockResponseFetch({ body: html, url })(url);
    };

    const entries = await parseEntries(feedHtml, feedUrl, {
      feedLimit: 4,
      fetchWrapper,
    });

    assert.equal(
      entries.length,
      4,
      'feedLimit: 4 should produce exactly 4 entries'
    );

    // Verify the first 4 entry URLs match the fixture snapshot
    assert.equal(
      entries[0].url,
      `${BASE}/posts/2026/08/27/good-idea-problems/`
    );
    assert.equal(entries[1].url, `${BASE}/posts/2026/08/27/omnibear-wp-fix/`);
    assert.equal(entries[2].url, `${BASE}/posts/2026/08/26/supergirl-surf/`);
    assert.equal(entries[3].url, `${BASE}/posts/2026/08/25/2f0bd/`);

    // Verify links extracted from real microformats markup in each entry fixture
    // Entry 1: no links in e-content but has u-bridgy-fed and u-octothorpe properties
    assert.ok(entries[0].links.includes('https://fed.brid.gy/'));
    assert.ok(
      !entries[0].links.some((l) => l.startsWith('https://www.ciccarello.me')),
      'self-links should not appear'
    );
    // Entry 2: links to jacobandersen.dev from e-content
    assert.ok(entries[1].links.includes('https://jacobandersen.dev/'));
    // Entry 3: links to the Supergirl Surf Pro contest page
    assert.ok(
      entries[2].links.includes('https://supergirlsurfpro.com/surf-contest/')
    );
    // Entry 4: in-reply-to artlung.com post (interaction property link)
    assert.ok(
      entries[3].links.includes('https://artlung.com/blog/2026/08/24/chomp/')
    );
  });

  it('returns empty links (not an error) when fetching a summary entry page fails', async () => {
    // Test #9: failed per-entry fetch should silently produce empty links, not throw
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/1">Post</a>
          <p class="p-summary">Summary only</p>
        </article>
      </div>
    </body></html>`;
    const entries = await parseEntries(html, 'https://example.com/', {
      fetchWrapper: async () => {
        throw new Error('network error');
      },
    });
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0].links, []);
  });

  it('returns no entries when h-entry has no u-url and cannot match page URL', async () => {
    // Test #16: h-entry with no u-url — entryUrl falls back to the page URL
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;
    // The entry has no u-url, so it won't match the page URL filter on a no-feed page.
    // It should return 0 entries.
    const entries = await parseEntries(html, 'https://example.com/post/1');
    assert.equal(
      entries.length,
      0,
      'entry with no u-url cannot match page URL, yields no entries'
    );
  });

  it('finds matching entry when fetched page u-url has a trailing slash added by redirect', async () => {
    // #11: if fetchPage follows a redirect and the final URL gains a trailing slash,
    // findMatchingEntry should still match the entry.
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/1">Post</a>
          <p class="p-summary">Summary only</p>
        </article>
      </div>
    </body></html>`;

    // The full page u-url has a trailing slash (post-redirect URL)
    const fullHtml = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1/">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    // fetchWrapper returns the redirected URL with trailing slash
    const entries = await parseEntries(html, 'https://example.com/', {
      fetchWrapper: mockResponseFetch({
        body: fullHtml,
        url: 'https://example.com/post/1/',
      }),
    });
    assert.equal(entries.length, 1);
    assert.ok(
      entries[0].links.includes('https://target.com/page'),
      'should extract links despite trailing slash redirect'
    );
  });
});

describe('fetchLatestPostDate', () => {
  it('returns the maximum date across dt-published and dt-updated', async () => {
    // Later date is in the SECOND entry to confirm max is computed, not first.
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <time class="dt-published" datetime="2024-01-10">Jan 10</time>
        </article>
        <article class="h-entry">
          <time class="dt-published" datetime="2024-01-15">Jan 15</time>
        </article>
      </div>
    </body></html>`;
    const date = await fetchLatestPostDate('https://example.com/', {
      fetchWrapper: mockResponseFetch({
        body: html,
        url: 'https://example.com/',
      }),
    });
    assert.ok(date instanceof Date);
    assert.equal(date.toISOString().slice(0, 10), '2024-01-15');
  });

  it('considers dt-updated when it is later than dt-published', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <time class="dt-published" datetime="2024-01-10">Jan 10</time>
          <time class="dt-updated" datetime="2024-06-01">Jun 1</time>
        </article>
      </div>
    </body></html>`;
    const date = await fetchLatestPostDate('https://example.com/', {
      fetchWrapper: mockResponseFetch({
        body: html,
        url: 'https://example.com/',
      }),
    });
    assert.ok(date instanceof Date);
    assert.equal(
      date.toISOString().slice(0, 10),
      '2024-06-01',
      'should return dt-updated when it is later than dt-published'
    );
  });

  it('returns null when no date properties found', async () => {
    const date = await fetchLatestPostDate('https://example.com/', {
      fetchWrapper: mockResponseFetch({
        body: '<html><body><p>no dates</p></body></html>',
        url: 'https://example.com/',
      }),
    });
    assert.equal(date, null);
  });

  it('fetches a URL and returns the latest post date', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <time class="dt-published" datetime="2024-03-01T00:00:00Z"></time>
        </article>
      </div>
    </body></html>`;

    const result = await fetchLatestPostDate('https://example.com/feed', {
      fetchWrapper: mockResponseFetch({
        body: html,
        url: 'https://example.com/feed',
      }),
    });
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString().slice(0, 10), '2024-03-01');
  });

  it('uses the response URL as the base URL for microformats parsing', async () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <time class="dt-published" datetime="2024-05-01T00:00:00Z"></time>
        </article>
      </div>
    </body></html>`;

    const result = await fetchLatestPostDate('https://example.com/old-feed', {
      fetchWrapper: mockResponseFetch({
        body: html,
        url: 'https://example.com/feed/', // redirected URL
      }),
    });
    assert.ok(result instanceof Date);
    assert.equal(result.toISOString().slice(0, 10), '2024-05-01');
  });
});
