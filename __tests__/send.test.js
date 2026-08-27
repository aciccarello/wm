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
