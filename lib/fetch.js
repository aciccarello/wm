const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * True when running in a Node.js environment.
 * Checked via globalThis.process.versions.node to avoid false positives from
 * bundler process polyfills that don't set versions.node.
 */
const isNode = typeof globalThis.process?.versions?.node === 'string';

/**
 * Detects whether a string is a local file path rather than a URL.
 * Only possible in Node.js — always returns false in browser environments.
 * @param {string} url
 * @returns {boolean}
 */
function isLocalPath(url) {
  return (
    isNode &&
    (url.startsWith('/') || url.startsWith('./') || url.startsWith('../'))
  );
}

/**
 * Fetches a page by URL or reads a local file.
 *
 * For HTTP/HTTPS URLs, follows redirects and returns the final URL.
 * The `timeoutMs` parameter only applies to HTTP requests; local file reads
 * are not subject to a timeout.
 *
 * For local paths (starting with `/`, `./`, or `../`), reads the file from disk.
 * This requires a Node.js environment — browser environments do not support
 * local file reads. Paths are resolved relative to `process.cwd()`, not the
 * calling script's location. When used programmatically with untrusted input,
 * callers should validate the path before passing it to prevent path traversal
 * (e.g., `../../etc/passwd`).
 *
 * The returned `url` for local files is a `file://` URL so it can be used as a
 * valid base URL for microformats parsing.
 *
 * @param {string} url - HTTP/HTTPS URL or local file path
 * @param {number} [timeoutMs=30000] - HTTP request timeout in milliseconds (not applied to local files)
 * @param {typeof fetch} [fetchImpl] - custom fetch implementation; defaults to globalThis.fetch
 * @returns {Promise<{html: string, url: string}>}
 */
export async function fetchPage(
  url,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch
) {
  if (isLocalPath(url)) {
    // Node-specific modules loaded via dynamic import. isLocalPath() returns
    // false in browser environments so this branch never executes there,
    // though bundlers may not eliminate it entirely from the output bundle.
    const { readFile } = await import('node:fs/promises');
    const { resolve } = await import('node:path');
    const { pathToFileURL } = await import('node:url');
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
