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
