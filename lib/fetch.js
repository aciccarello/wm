import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Detects whether a string is a local file path rather than a URL.
 * @param {string} url
 * @returns {boolean}
 */
function isLocalPath(url) {
  return url.startsWith('/') || url.startsWith('./') || url.startsWith('../');
}

/**
 * Fetches a page by URL or reads a local file.
 *
 * For HTTP/HTTPS URLs, follows redirects and returns the final URL.
 * The `timeoutMs` parameter only applies to HTTP requests; local file reads
 * are not subject to a timeout.
 *
 * For local paths (starting with `/`, `./`, or `../`), reads the file from disk.
 * Paths are resolved relative to `process.cwd()`, not the calling script's location.
 * When used programmatically with untrusted input, callers should validate the path
 * before passing it to this function to prevent path traversal (e.g., `../../etc/passwd`).
 *
 * The returned `url` for local files is a `file://` URL so it can be used as a
 * valid base URL for microformats parsing.
 *
 * @param {string} url - HTTP/HTTPS URL or local file path
 * @param {number} [timeoutMs=30000] - HTTP request timeout in milliseconds (not applied to local files)
 * @param {typeof fetch} [fetchImpl] - custom fetch implementation; defaults to globalThis.fetch
 * @returns {Promise<{html: string, url: string}>}
 */
export async function fetchPage(url, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = globalThis.fetch) {
  if (isLocalPath(url)) {
    const absolutePath = resolve(url);
    const html = await readFile(absolutePath, 'utf8');
    return { html, url: pathToFileURL(absolutePath).href };
  }

  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }

  const html = await response.text();
  return { html, url: response.url };
}
