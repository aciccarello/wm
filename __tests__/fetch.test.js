import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setupFetch } from './helpers/fetch-mock.js';

describe('fetchPage', () => {
  it('fetches an HTTP URL and returns html and final url', async (t) => {
    setupFetch(t, async () => ({
      ok: true,
      url: 'https://example.com/final',
      text: async () => '<html><body>hello</body></html>',
    }));
    const { fetchPage } = await import('../lib/fetch.js');
    const result = await fetchPage('https://example.com/');
    assert.equal(result.html, '<html><body>hello</body></html>');
    assert.equal(result.url, 'https://example.com/final');
  });

  it('reads a local file when path starts with /', async () => {
    const { writeFile, unlink } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const tmpPath = join(tmpdir(), 'fetch-test.html');
    await writeFile(tmpPath, '<html>local</html>');
    try {
      const { fetchPage } = await import('../lib/fetch.js');
      const result = await fetchPage(tmpPath);
      assert.equal(result.html, '<html>local</html>');
      assert.ok(
        result.url.startsWith('file://'),
        'local file url should be a file:// URL'
      );
      assert.ok(result.url.includes('fetch-test.html'));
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
      assert.ok(
        result.url.startsWith('file://'),
        'relative path url should be a file:// URL'
      );
      assert.ok(result.url.includes('fetch-test-relative.html'));
    } finally {
      await unlink(tmpPath);
    }
  });

  it('rejects when response status is not ok', async (t) => {
    setupFetch(t, async () => ({
      ok: false,
      status: 404,
      url: 'https://example.com/',
      text: async () => 'Not Found',
    }));
    const { fetchPage } = await import('../lib/fetch.js');
    await assert.rejects(() => fetchPage('https://example.com/404'), /404/);
  });
});
