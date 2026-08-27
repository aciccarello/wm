import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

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
 * @param {string} url - HTTP/HTTPS URL or local file path
 * @param {number} [timeoutMs=30000] - request timeout in milliseconds
 * @returns {Promise<{html: string, url: string}>}
 */
export async function fetchPage(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (isLocalPath(url)) {
    const absolutePath = resolve(url);
    const html = await readFile(absolutePath, 'utf8');
    return { html, url: absolutePath };
  }

  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} fetching ${url}`);
  }

  const html = await response.text();
  return { html, url: response.url };
}
