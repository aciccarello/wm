import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sendWebmention } from '../lib/send.js';
import { setupFetch } from './helpers/fetch-mock.js';

describe('sendWebmention', () => {
  it('sends a POST with source and target as form-encoded body', async (t) => {
    const mock = setupFetch(t, async () => ({ ok: true, status: 202 }));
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
    const [, opts] = mock.calls[0].arguments;
    assert.equal(opts.method, 'POST');
    assert.ok(
      opts.body.includes(
        'source=' + encodeURIComponent('https://source.com/post')
      ),
      'source should be URL-encoded'
    );
    assert.ok(
      opts.body.includes(
        'target=' + encodeURIComponent('https://target.com/page')
      ),
      'target should be URL-encoded'
    );
  });

  it('returns an error object on non-2xx response without throwing', async (t) => {
    setupFetch(t, async () => ({ ok: false, status: 500 }));
    const result = await sendWebmention(
      'https://source.com/post',
      'https://target.com/page',
      'https://endpoint.com/wm'
    );
    assert.ok(result.error instanceof Error);
    assert.equal(result.status, 500);
  });

  it('returns an error object on network failure without throwing', async (t) => {
    setupFetch(t, async () => {
      throw new Error('network error');
    });
    const result = await sendWebmention(
      'https://source.com/post',
      'https://target.com/page',
      'https://endpoint.com/wm'
    );
    assert.ok(result.error instanceof Error);
    assert.equal(result.status, null);
  });

  it('passes AbortSignal.timeout to the fetch call', async (t) => {
    // #27: verify that a timeout signal is included in the request
    let capturedSignal = null;
    setupFetch(t, async (url, opts) => {
      capturedSignal = opts?.signal ?? null;
      return { ok: true, status: 202 };
    });
    await sendWebmention(
      'https://source.com/',
      'https://target.com/',
      'https://endpoint.com/wm'
    );
    assert.ok(
      capturedSignal instanceof AbortSignal,
      'should pass an AbortSignal to fetch'
    );
  });

  it('uses fetchWrapper option to make HTTP requests', async (t) => {
    let called = false;
    const result = await sendWebmention(
      'https://source.com/post',
      'https://target.com/page',
      'https://endpoint.com/wm',
      {
        fetchWrapper: async () => {
          called = true;
          return { ok: true, status: 202 };
        },
      }
    );
    assert.ok(called, 'fetchWrapper should have been called');
    assert.equal(result.status, 202);
    assert.equal(result.error, null);
  });
});
