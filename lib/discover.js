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
 * Checks whether a hostname is a local/private address that should be blocked
 * by default to prevent accidental requests to internal services.
 * Covers: localhost, IPv6 loopback, and RFC 1918 private IPv4 ranges.
 * @param {string} hostname
 * @returns {boolean}
 */
function isLocalHost(hostname) {
  if (hostname === 'localhost' || hostname === '[::1]') return true;
  if (hostname === '') return true; // file:// URLs have empty hostname
  if (hostname.endsWith('.local')) return true;
  // IPv4-mapped IPv6 loopback
  if (hostname === '[::ffff:7f00:1]' || hostname === '[::ffff:127.0.0.1]') return true;
  // IPv4: 10.x.x.x, 172.16-31.x.x, 192.168.x.x, 127.x.x.x
  if (/^10\./.test(hostname)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return true;
  if (/^192\.168\./.test(hostname)) return true;
  if (/^127\./.test(hostname)) return true;
  return false;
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
 * Clears the endpoint discovery cache. Useful for testing.
 */
export function clearEndpointCache() {
  cache.clear();
}

/**
 * Discovers the webmention endpoint for a target URL.
 * Checks the Link response header first, then the HTML body.
 * Results are cached per target URL (skipped when _fetch is injected).
 *
 * By default, local/private addresses (localhost, 127.x, 10.x, 172.16-31.x,
 * 192.168.x, [::1]) are blocked. Pass allowLocal: true to enable them.
 *
 * @param {string} targetUrl
 * @param {object} [opts]
 * @param {Set<string>} [opts.ignoredHosts] - hostnames to skip without fetching
 * @param {boolean} [opts.allowLocal=false] - if true, allow local/private addresses
 * @param {Function} [opts._fetch] - injectable fetch (defaults to globalThis.fetch)
 * @returns {Promise<{target: string, endpoint: string}|null>}
 */
export async function discoverEndpoint(targetUrl, opts = {}) {
  const ignoredHosts = opts.ignoredHosts ?? new Set();
  const allowLocal = opts.allowLocal ?? false;
  const fetchFn = opts._fetch ?? globalThis.fetch;

  const hostname = new URL(targetUrl).hostname;
  if (!allowLocal && isLocalHost(hostname)) return null;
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
        const parsed = mf2(html, { baseUrl: finalUrl });
        const endpoint = parsed.rels?.webmention?.[0] ?? null;
        if (endpoint) {
          result = { target: targetUrl, endpoint };
        }
      }
    }
  } catch {
    result = null;
  }

  if (result !== null && !opts._fetch) cache.set(targetUrl, result);
  return result;
}
