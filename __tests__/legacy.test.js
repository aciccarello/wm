import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Webmention } from '../lib/index.js';
import { setupFetch } from './helpers/fetch-mock.js';

describe('Webmention (legacy class)', () => {
  it('emits endpoints and end events when fetching', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    setupFetch(t, async (url, opts) => {
      if (url === 'https://example.com/post/1') return new Response(html, {});
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    });

    const wm = new Webmention({ send: false });
    await new Promise((resolve, reject) => {
      wm.on('end', resolve);
      wm.on('error', reject);
      wm.fetch('https://example.com/post/1');
    });

    assert.equal(wm.endpoints.length, 1, 'should discover one endpoint');
    assert.equal(wm.endpoints[0].source, 'https://example.com/post/1');
    assert.equal(wm.endpoints[0].target, 'https://target.com/page');
    assert.equal(wm.endpoints[0].endpoint, 'https://wm.test/wm');
    // mentions contains entries that had discovered endpoints
    assert.equal(wm.mentions.length, 1);
    assert.equal(wm.mentions[0].url, 'https://example.com/post/1');
  });

  it('load() parses provided HTML without fetching the source URL', async () => {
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

  it('load() discovers webmention endpoints for links without fetching the source page', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    // load() must not fetch the source page — it's provided as a string.
    // It should still fetch target pages to discover endpoints.
    const mock = setupFetch(
      t,
      async () =>
        new Response(
          '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
          {}
        )
    );

    const wm = new Webmention({ send: false });
    await new Promise((resolve, reject) => {
      wm.on('end', resolve);
      wm.on('error', reject);
      wm.load(html);
    });

    assert.equal(wm.endpoints.length, 1, 'should discover one endpoint');
    assert.equal(wm.endpoints[0].source, 'https://example.com/post/1');
    assert.equal(wm.endpoints[0].target, 'https://target.com/page');
    assert.equal(wm.endpoints[0].endpoint, 'https://wm.test/wm');
    // Confirm no fetch was made for the source URL itself
    const sourceFetches = mock.calls.filter(
      ({ arguments: [url] }) => url === 'https://example.com/post/1'
    );
    assert.equal(
      sourceFetches.length,
      0,
      'load() should not fetch the source URL'
    );
  });

  it('emits structured log events with a type property during fetch processing', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    setupFetch(t, async (url) => {
      if (url === 'https://example.com/post/1') return new Response(html, {});
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    });

    const logEvents = [];
    const wm = new Webmention({ send: false });
    wm.on('log', (event) => logEvents.push(event));

    await new Promise((resolve, reject) => {
      wm.on('end', resolve);
      wm.on('error', reject);
      wm.fetch('https://example.com/post/1');
    });

    assert.ok(logEvents.length > 0, 'should emit at least one log event');
    assert.ok(
      logEvents.every(
        (e) => typeof e === 'object' && typeof e.type === 'string'
      ),
      'each log event should have a type string'
    );
  });

  it('load() with HTML containing no h-entry emits end without error', async () => {
    const html = `<!DOCTYPE html><html><body><p>plain page, no microformats</p></body></html>`;
    const wm = new Webmention();
    await new Promise((resolve, reject) => {
      wm.on('end', resolve);
      wm.on('error', reject);
      wm.load(html);
    });
    assert.equal(wm.url, '');
    assert.equal(wm.endpoints.length, 0);
  });
});
