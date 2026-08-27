import { mf2 } from 'microformats-parser';

/**
 * Parses an HTTP Link header value and returns the first URL with rel=webmention.
 * Handles multiple link entries separated by commas.
 * @param {string} header - raw Link header value
 * @param {string} baseUrl - base URL for resolving relative endpoints
 * @returns {string|null}
 */
function parseLinkHeader(header, baseUrl) {
  const entries = header.split(/,(?=\s*<)/);
  for (const entry of entries) {
    const urlMatch = entry.match(/<([^>]*)>/);
    if (!urlMatch) continue;
    const rels = [];
    const relMatch = entry.match(/\brel=["']?([^"',;]+)["']?/i);
    if (relMatch) {
      rels.push(...relMatch[1].trim().split(/\s+/));
    }
    if (rels.some((r) => r === 'webmention' || r === 'http://webmention.org/')) {
      try {
        return new URL(urlMatch[1], baseUrl).href;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Checks whether a hostname matches an entry in the ignored hosts set.
 * Entries starting with `.` match the domain and all subdomains.
 * @param {string} hostname
 * @param {Set<string>} ignoredHosts
 * @returns {boolean}
 */
function isIgnored(hostname, ignoredHosts) {
  for (const pattern of ignoredHosts) {
    if (pattern.startsWith('.')) {
      if (hostname === pattern.slice(1) || hostname.endsWith(pattern)) return true;
    } else {
      if (hostname === pattern) return true;
    }
  }
  return false;
}

/** @type {Map<string, {target: string, endpoint: string}|null>} */
const cache = new Map();

/**
 * Discovers the webmention endpoint for a target URL.
 * Checks the Link response header first, then the HTML body.
 * Results are cached per target URL (skipped when _fetch is injected).
 *
 * @param {string} targetUrl
 * @param {object} [opts]
 * @param {Set<string>} [opts.ignoredHosts] - hostnames to skip without fetching
 * @param {Function} [opts._fetch] - injectable fetch (defaults to globalThis.fetch)
 * @returns {Promise<{target: string, endpoint: string}|null>}
 */
export async function discoverEndpoint(targetUrl, opts = {}) {
  const ignoredHosts = opts.ignoredHosts ?? new Set();
  const fetchFn = opts._fetch ?? globalThis.fetch;

  const hostname = new URL(targetUrl).hostname;
  if (isIgnored(hostname, ignoredHosts)) return null;

  if (!opts._fetch && cache.has(targetUrl)) return cache.get(targetUrl) ?? null;

  let result = null;
  try {
    const response = await fetchFn(targetUrl);
    const finalUrl = response.url || targetUrl;

    // Check Link header first (per Webmention spec)
    const linkHeader = response.headers?.get('link');
    if (linkHeader) {
      const endpoint = parseLinkHeader(linkHeader, finalUrl);
      if (endpoint) {
        result = { target: targetUrl, endpoint };
      }
    }

    // Fall back to HTML body
    if (!result) {
      const html = await response.text();
      if (html) {
        let endpoint = null;
        try {
          const parsed = mf2(html, { baseUrl: finalUrl });
          endpoint = parsed.rels?.webmention?.[0] ?? null;
        } catch {
          // mf2 may fail on minimal HTML; fall back to regex
          const match = html.match(/<link[^>]+rel=["']?webmention["']?[^>]+href=["']([^"']+)["']/i)
            || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']?webmention["']?/i);
          if (match) {
            try {
              endpoint = new URL(match[1], finalUrl).href;
            } catch {
              // invalid URL, leave null
            }
          }
        }
        if (endpoint) {
          result = { target: targetUrl, endpoint };
        }
      }
    }
  } catch {
    result = null;
  }

  if (!opts._fetch) cache.set(targetUrl, result);
  return result;
}
