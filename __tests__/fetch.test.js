import { describe, it, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

describe('fetchPage', () => {
  beforeEach(() => mock.restoreAll());

  it('fetches an HTTP URL and returns html and final url', async (t) => {
    // Mock global fetch
    const mockFetch = t.mock.fn(async () => ({
      ok: true,
      url: 'https://example.com/final',
      text: async () => '<html><body>hello</body></html>',
    }));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      const result = await fetchPage('https://example.com/');
      assert.equal(result.html, '<html><body>hello</body></html>');
      assert.equal(result.url, 'https://example.com/final');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('reads a local file when path starts with /', async () => {
    // Write a temp file and read it
    const { writeFile, unlink } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const tmpPath = join(tmpdir(), 'fetch-test.html');
    await writeFile(tmpPath, '<html>local</html>');
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      const result = await fetchPage(tmpPath);
      assert.equal(result.html, '<html>local</html>');
      assert.equal(result.url, tmpPath);
    } finally {
      await unlink(tmpPath);
    }
  });

  it('reads a local file when path starts with ./', async () => {
    const { writeFile, unlink } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const tmpPath = join(process.cwd(), 'fetch-test-relative.html');
    await writeFile(tmpPath, '<html>relative</html>');
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      const result = await fetchPage('./fetch-test-relative.html');
      assert.equal(result.html, '<html>relative</html>');
    } finally {
      await unlink(tmpPath);
    }
  });

  it('throws on HTTP error status', async () => {
    const mockFetch = async () => ({
      ok: false,
      status: 404,
      url: 'https://example.com/',
      text: async () => 'Not Found',
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = mockFetch;
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      await assert.rejects(() => fetchPage('https://example.com/404'), /404/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
