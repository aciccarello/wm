import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { discoverAndSendWebmentions } from '../lib/index.js';
import { setupFetch } from './helpers/fetch-mock.js';

const fixture = (name) =>
  readFile(new URL(`fixtures/${name}`, import.meta.url), 'utf8');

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

describe('discoverAndSendWebmentions', () => {
  it('yields endpoint results for an h-feed page', async (t) => {
    const feedHtml = await fixture('h-feed.html');
    setupFetch(t, async (url) => {
      if (url === 'https://example.com/feed') {
        return new Response(feedHtml, {
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response(
        `<html><body><link rel="webmention" href="https://wm.${new URL(url).hostname}/endpoint"></body></html>`,
        { headers: { 'content-type': 'text/html' } }
      );
    });
    const results = await collect(
      discoverAndSendWebmentions('https://example.com/feed')
    );
    // h-feed fixture has 2 entries with 3 external links total
    assert.equal(results.length, 3);
    // All results come from the feed source
    assert.ok(
      results.every(
        (r) =>
          r.source === 'https://example.com/post/1' ||
          r.source === 'https://example.com/post/2'
      )
    );
    // Endpoints are derived from each target's hostname per the mock
    assert.ok(
      results.every(
        (r) =>
          r.endpoint === `https://wm.${new URL(r.target).hostname}/endpoint`
      )
    );
    assert.ok(results.every((r) => r.sent === false));
    // Each target gets a webmention endpoint derived from its hostname
    assert.ok(results.some((r) => r.target === 'https://target1.com/page'));
    assert.ok(results.some((r) => r.target === 'https://target2.com/page'));
    assert.ok(results.some((r) => r.target === 'https://target3.com/page'));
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

    setupFetch(t, async (url) => {
      if (url === 'https://example.com/feed') {
        return new Response(html, {});
      }
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.external.com/wm"></body></html>',
        {}
      );
    });
    const results = await collect(
      discoverAndSendWebmentions('https://example.com/feed')
    );
    assert.ok(results.every((r) => !r.target.includes('example.com')));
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

    const mock = setupFetch(t, async (url) => {
      if (url === 'https://example.com/post/1') return new Response(html, {});
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    });
    const results = await collect(
      discoverAndSendWebmentions('https://example.com/post/1', { limit: 2 })
    );
    // Entry has 3 links but limit is 2, so at most 2 results
    assert.equal(results.length, 2);
  });

  it('does not send webmentions in dry-run mode (default)', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    const mock = setupFetch(t, async (url, opts) => {
      if (url === 'https://example.com/post/1') return new Response(html, {});
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    });
    await collect(discoverAndSendWebmentions('https://example.com/post/1'));
    const postCalls = mock.calls.filter(
      ({ arguments: [, opts] }) => opts?.method === 'POST'
    );
    assert.equal(postCalls.length, 0);
  });

  it('filters entries by since date, only yielding results for newer entries', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/new">New post</a>
          <time class="dt-published" datetime="2024-03-01T12:00:00Z"></time>
          <div class="e-content"><a href="https://target-new.com/page">link</a></div>
        </article>
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/old">Old post</a>
          <time class="dt-published" datetime="2024-01-01T12:00:00Z"></time>
          <div class="e-content"><a href="https://target-old.com/page">link</a></div>
        </article>
      </div>
    </body></html>`;

    setupFetch(t, async (url) => {
      if (url === 'https://example.com/feed') return new Response(html, {});
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    });

    const results = await collect(
      discoverAndSendWebmentions('https://example.com/feed', {
        since: '2024-02-01T00:00:00Z',
      })
    );
    assert.ok(
      results.every((r) => r.source === 'https://example.com/post/new'),
      'only new post should be the source'
    );
    assert.ok(
      !results.some((r) => r.source === 'https://example.com/post/old'),
      'old post should be filtered out'
    );
  });

  it('sends webmentions and reports sent=true when send:true', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    setupFetch(t, async (url, opts) => {
      if (url === 'https://example.com/post/1') return new Response(html, {});
      if (opts?.method === 'POST') return new Response('', { status: 202 });
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/endpoint"></body></html>',
        {}
      );
    });

    const results = await collect(
      discoverAndSendWebmentions('https://example.com/post/1', { send: true })
    );
    assert.ok(results.length > 0, 'should yield at least one result');
    assert.ok(
      results.every((r) => r.sent === true),
      'all results should be marked sent'
    );
    assert.ok(
      results.every((r) => r.status === 202),
      'status should be 202'
    );
    assert.ok(
      results.every((r) => r.error === null),
      'no errors'
    );
  });

  it('reports sent=false and error when the endpoint returns an error status', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    setupFetch(t, async (url, opts) => {
      if (url === 'https://example.com/post/1') return new Response(html, {});
      if (opts?.method === 'POST') return new Response('', { status: 500 });
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/endpoint"></body></html>',
        {}
      );
    });

    const results = await collect(
      discoverAndSendWebmentions('https://example.com/post/1', { send: true })
    );
    assert.ok(results.length > 0);
    assert.ok(
      results.every((r) => r.sent === false),
      'sent should be false on error'
    );
    assert.ok(
      results.every((r) => r.error instanceof Error),
      'error should be set'
    );
  });

  it('calls log callback with entry and endpoint events', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <div class="h-feed">
        <article class="h-entry">
          <a class="u-url" href="https://example.com/post/1">Post</a>
          <div class="e-content"><a href="https://target.com/page">link</a></div>
        </article>
      </div>
    </body></html>`;

    setupFetch(t, async (url) => {
      if (url === 'https://example.com/feed') return new Response(html, {});
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    });

    const logEvents = [];
    await collect(
      discoverAndSendWebmentions('https://example.com/feed', {
        log: (event) => logEvents.push(event),
      })
    );

    const types = logEvents.map((e) => e.type);
    assert.ok(types.includes('entry'), 'should log each entry processed');
    assert.ok(
      types.includes('endpoint:found'),
      'should log when endpoint is discovered'
    );

    const entryEvent = logEvents.find((e) => e.type === 'entry');
    assert.equal(entryEvent.url, 'https://example.com/post/1');

    const endpointEvent = logEvents.find((e) => e.type === 'endpoint:found');
    assert.equal(endpointEvent.target, 'https://target.com/page');
    assert.equal(endpointEvent.endpoint, 'https://wm.test/wm');
  });

  it('calls log callback with endpoint:none when no endpoint found', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/2">Post</a>
        <div class="e-content"><a href="https://no-wm-target.com/page">link</a></div>
      </article>
    </body></html>`;

    setupFetch(t, async (url) => {
      if (url === 'https://example.com/post/2') return new Response(html, {});
      return new Response('<html><body>no webmention here</body></html>', {});
    });

    const logEvents = [];
    await collect(
      discoverAndSendWebmentions('https://example.com/post/2', {
        log: (event) => logEvents.push(event),
      })
    );

    const noneEvent = logEvents.find((e) => e.type === 'endpoint:none');
    assert.ok(noneEvent, 'should log when no endpoint is found');
    assert.equal(noneEvent.target, 'https://no-wm-target.com/page');
  });

  it('throws when the initial source page fetch fails', async (t) => {
    setupFetch(t, async () => {
      throw new Error('network error');
    });
    await assert.rejects(
      () => collect(discoverAndSendWebmentions('https://example.com/feed')),
      /network error/,
      'fetchPage failure should throw out of the generator'
    );
  });

  it('filters links when source hostname differs only by case', async (t) => {
    // URL() normalises EXAMPLE.COM to example.com, so self-link filtering works
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content">
          <a href="HTTPS://EXAMPLE.COM/other">uppercase self-link</a>
          <a href="https://external.com/page">external</a>
        </div>
      </article>
    </body></html>`;

    setupFetch(t, async (url) => {
      if (url === 'https://example.com/post/1') return new Response(html, {});
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    });

    const results = await collect(
      discoverAndSendWebmentions('https://example.com/post/1')
    );
    assert.ok(
      results.every((r) => !r.target.toLowerCase().includes('example.com')),
      'uppercase self-links should be filtered'
    );
  });

  it('emits send:error log event when the endpoint returns an error', async (t) => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    setupFetch(t, async (url, opts) => {
      if (url === 'https://example.com/post/1') return new Response(html, {});
      if (opts?.method === 'POST') return new Response('', { status: 500 });
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    });

    const logEvents = [];
    const results = await collect(
      discoverAndSendWebmentions('https://example.com/post/1', {
        send: true,
        log: (e) => logEvents.push(e),
      })
    );

    const sendError = logEvents.find((e) => e.type === 'send:error');
    assert.ok(sendError, 'should emit send:error log event on send failure');
    assert.equal(sendError.target, 'https://target.com/page');
    assert.ok(results[0].error instanceof Error, 'result.error should be set');
    assert.equal(results[0].sent, false);
  });

  it('uses fetchWrapper option to make all HTTP requests', async () => {
    const html = `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><a href="https://target.com/page">link</a></div>
      </article>
    </body></html>`;

    const fetchedUrls = [];
    const customFetch = async (url, opts) => {
      fetchedUrls.push(url);
      if (url === 'https://example.com/post/1') return new Response(html, {});
      if (opts?.method === 'POST') return new Response('', { status: 202 });
      return new Response(
        '<html><body><link rel="webmention" href="https://wm.test/wm"></body></html>',
        {}
      );
    };

    const results = await collect(
      discoverAndSendWebmentions('https://example.com/post/1', {
        send: true,
        fetchWrapper: customFetch,
      })
    );

    assert.ok(fetchedUrls.length > 0, 'custom fetch should have been called');
    assert.ok(
      fetchedUrls.includes('https://example.com/post/1'),
      'source URL should be fetched via custom fetch'
    );
    assert.ok(
      fetchedUrls.includes('https://target.com/page'),
      'target URL should be fetched via custom fetch'
    );
    assert.equal(results[0].sent, true);
  });
});
