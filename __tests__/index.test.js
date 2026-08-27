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
        `<html><body><link rel="webmention" href="https://wm.${new URL(url).hostname}/endpoint"></body></html>`,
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
        '<html><body><link rel="webmention" href="https://wm.external.com/wm"></body></html>',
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
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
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
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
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
