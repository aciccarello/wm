/**
 * @typedef {{ source: string, target: string, endpoint: string, status: number|null, error: Error|null }} SendResult
 */

const DEFAULT_SEND_TIMEOUT_MS = 30_000;

/**
 * Sends a webmention via HTTP POST to the given endpoint.
 * Never throws — errors are returned in the result object.
 *
 * @param {string} source - the URL of the page sending the webmention
 * @param {string} target - the URL being mentioned
 * @param {string} endpoint - the webmention endpoint URL
 * @param {object} [opts]
 * @param {typeof fetch} [opts.fetchWrapper] - custom fetch implementation; useful for proxying requests in browser environments. Defaults to globalThis.fetch.
 * @param {number} [opts.timeoutMs=30000] - request timeout in milliseconds
 * @returns {Promise<SendResult>}
 */
export async function sendWebmention(source, target, endpoint, opts = {}) {
  const fetchFn = opts.fetchWrapper ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_SEND_TIMEOUT_MS;
  const body = new URLSearchParams({ source, target }).toString();
  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      return {
        source,
        target,
        endpoint,
        status: response.status,
        error: new Error(
          `Webmention endpoint returned HTTP ${response.status}`
        ),
      };
    }
    return { source, target, endpoint, status: response.status, error: null };
  } catch (err) {
    return {
      source,
      target,
      endpoint,
      status: null,
      error: /** @type {Error} */ (err),
    };
  }
}
