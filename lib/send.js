/**
 * @typedef {{ source: string, target: string, endpoint: string, status: number|null, error: Error|null }} SendResult
 */

/**
 * Sends a webmention via HTTP POST to the given endpoint.
 *
 * @param {string} source - the URL of the page sending the webmention
 * @param {string} target - the URL being mentioned
 * @param {string} endpoint - the webmention endpoint URL
 * @param {object} [opts]
 * @param {typeof fetch} [opts._fetch] - injectable fetch for testing; defaults to globalThis.fetch
 * @returns {Promise<SendResult>}
 */
export async function sendWebmention(source, target, endpoint, opts = {}) {
  const fetchFn = opts._fetch ?? globalThis.fetch;
  const body = new URLSearchParams({ source, target }).toString();
  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!response.ok) {
      return {
        source,
        target,
        endpoint,
        status: response.status,
        error: new Error(`Webmention endpoint returned HTTP ${response.status}`),
      };
    }
    return { source, target, endpoint, status: response.status, error: null };
  } catch (err) {
    return { source, target, endpoint, status: null, error: /** @type {Error} */ (err) };
  }
}
