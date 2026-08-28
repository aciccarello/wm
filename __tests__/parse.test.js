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
    const mockFetch = async () => ({ html: fullPageHtml, url: 'https://example.com/post/9' });
    const entries = await parseEntries(summaryHtml, 'https://example.com/', { _fetchPage: mockFetch });
    assert.equal(entries.length, 1);
    assert.ok(entries[0].links.includes('https://target9.com/page'));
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

  it('respects feedLimit on a real-world h-feed fixture (ciccarello.me/posts/all/)', async () => {
    const BASE = 'https://www.ciccarello.me';
    const feedUrl = `${BASE}/posts/all/`;
    const feedHtml = await fixture('ciccarello-posts-all.html');

    // Map each entry URL to its saved fixture file.
    // The feed entries have only p-summary, so parseEntries fetches each entry's full page.
    // _fetchPage is injected to serve the local fixtures instead of making real network calls.
    const entryFixtures = {
      [`${BASE}/posts/2026/08/27/good-idea-problems/`]: 'ciccarello-good-idea-problems.html',
      [`${BASE}/posts/2026/08/27/omnibear-wp-fix/`]: 'ciccarello-omnibear-wp-fix.html',
      [`${BASE}/posts/2026/08/26/supergirl-surf/`]: 'ciccarello-supergirl-surf.html',
      [`${BASE}/posts/2026/08/25/2f0bd/`]: 'ciccarello-2f0bd.html',
    };
    const fetchPage = async (url) => ({
      html: await fixture(entryFixtures[url]),
      url,
    });

    const entries = await parseEntries(feedHtml, feedUrl, { feedLimit: 4, _fetchPage: fetchPage });

    assert.equal(entries.length, 4, 'feedLimit: 4 should produce exactly 4 entries');

    // Verify the first 4 entry URLs match the fixture snapshot
    assert.equal(entries[0].url, `${BASE}/posts/2026/08/27/good-idea-problems/`);
    assert.equal(entries[1].url, `${BASE}/posts/2026/08/27/omnibear-wp-fix/`);
    assert.equal(entries[2].url, `${BASE}/posts/2026/08/26/supergirl-surf/`);
    assert.equal(entries[3].url, `${BASE}/posts/2026/08/25/2f0bd/`);

    // Verify links extracted from real microformats markup in each entry fixture
    // Entry 1: no links in e-content but has u-bridgy-fed and u-octothorpe properties
    assert.ok(entries[0].links.includes('https://fed.brid.gy/'));
    assert.ok(!entries[0].links.some((l) => l.startsWith('https://www.ciccarello.me')), 'self-links should not appear');
    // Entry 2: links to jacobandersen.dev from e-content
    assert.ok(entries[1].links.includes('https://jacobandersen.dev/'));
    // Entry 3: links to the Supergirl Surf Pro contest page
    assert.ok(entries[2].links.includes('https://supergirlsurfpro.com/surf-contest/'));
    // Entry 4: in-reply-to artlung.com post (interaction property link)
    assert.ok(entries[3].links.includes('https://artlung.com/blog/2026/08/24/chomp/'));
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
