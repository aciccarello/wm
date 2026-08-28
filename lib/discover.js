import { mf2 } from 'microformats-parser';

const DEFAULT_DISCOVER_TIMEOUT_MS = 30_000;

/**
 * Parses an HTTP Link header value and returns the first URL with rel=webmention.
 * Handles multiple link entries separated by commas.
 * Note: The split regex `,(?=\s*<)` handles standard RFC 5988 Link header format.
 * Edge cases with commas inside quoted strings are not handled.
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
    if (
      rels.some((r) => r === 'webmention' || r === 'http://webmention.org/')
    ) {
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
 * Covers: localhost, .local mDNS, IPv6 loopback, IPv4-mapped IPv6 loopback/private,
 * file:// (empty hostname), and RFC 1918 private IPv4 ranges.
 * @param {string} hostname
 * @returns {boolean}
 */
function isLocalHost(hostname) {
  if (hostname === 'localhost' || hostname === '[::1]') return true;
  if (hostname === '') return true; // file:// URLs have empty hostname
  if (hostname.endsWith('.local')) return true;

  // IPv4-mapped IPv6 addresses: [::ffff:w.x.y.z] or [::ffff:WWXX:YYZZ] (hex form)
  // Node normalises these to hex, e.g. [::ffff:7f00:1] for 127.0.0.1
  const ipv4MappedHex = hostname.match(/^\[::ffff:([0-9a-f]+):([0-9a-f]+)\]$/i);
  if (ipv4MappedHex) {
    // Only the high 16-bit group is needed to check the first two octets,
    // which is sufficient for all private/loopback range comparisons.
    const hi = parseInt(ipv4MappedHex[1], 16);
    const a = hi >> 8,
      b = hi & 0xff;
    // Check if the decoded IPv4 is in a private/loopback range
    if (a === 127) return true; // 127.x.x.x loopback
    if (a === 10) return true; // 10.x.x.x
    if (a === 192 && b === 168) return true; // 192.168.x.x
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16-31.x.x
    return false;
  }

  // IPv4: same private/loopback ranges as above but accessed directly without IPv6 mapping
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
      if (hostname === pattern.slice(1) || hostname.endsWith(pattern))
        return true;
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
 * Results are cached per target URL (skipped when fetchWrapper is provided).
 *
 * By default, local/private addresses (localhost, .local, 127.x, 10.x, 172.16-31.x,
 * 192.168.x, [::1], file://) are blocked. Pass allowLocal: true to enable them.
 * The same local-address check is applied to the discovered endpoint URL before
 * any POST is made, preventing SSRF via a malicious target page.
 *
 * Returns null for invalid URLs rather than throwing.
 *
 * @param {string} targetUrl
 * @param {object} [opts]
 * @param {string[]|Set<string>} [opts.ignoredHosts] - hostnames to skip without fetching
 * @param {boolean} [opts.allowLocal=false] - if true, allow local/private addresses
 * @param {typeof fetch} [opts.fetchWrapper] - custom fetch implementation; useful for proxying requests in browser environments. Defaults to globalThis.fetch. Results are not cached when fetchWrapper is provided.
 * @param {number} [opts.timeoutMs=30000] - request timeout in milliseconds
 * @returns {Promise<{target: string, endpoint: string}|null>}
 */
export async function discoverEndpoint(targetUrl, opts = {}) {
  const ignoredHostsInput = opts.ignoredHosts ?? [];
  const ignoredHosts =
    ignoredHostsInput instanceof Set
      ? ignoredHostsInput
      : new Set(ignoredHostsInput);
  const allowLocal = opts.allowLocal ?? false;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_DISCOVER_TIMEOUT_MS;
  const fetchFn = opts.fetchWrapper ?? globalThis.fetch;

  // Return null for invalid URLs rather than throwing
  let hostname;
  try {
    hostname = new URL(targetUrl).hostname;
  } catch {
    return null;
  }

  if (!allowLocal && isLocalHost(hostname)) return null;
  if (isIgnored(hostname, ignoredHosts)) return null;

  if (!opts.fetchWrapper && cache.has(targetUrl))
    return cache.get(targetUrl) ?? null;

  let result = null;
  try {
    const response = await fetchFn(targetUrl, {
      signal: AbortSignal.timeout(timeoutMs),
    });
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

  // Validate the discovered endpoint URL against the same local-address rules
  // to prevent SSRF via a malicious target page advertising an internal endpoint.
  if (result && !allowLocal) {
    try {
      const endpointHostname = new URL(result.endpoint).hostname;
      if (isLocalHost(endpointHostname)) result = null;
    } catch {
      result = null;
    }
  }

  if (result !== null && !opts.fetchWrapper) cache.set(targetUrl, result);
  return result;
}
