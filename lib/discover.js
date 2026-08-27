import { mf2 } from 'microformats-parser';
import { fetchPage as defaultFetchPage } from './fetch.js';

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
 * @param {Function} [opts._fetch] - injectable fetch for testing (Response-like)
 * @returns {Promise<{target: string, endpoint: string}|null>}
 */
export async function discoverEndpoint(targetUrl, opts = {}) {
  const ignoredHosts = opts.ignoredHosts ?? new Set();

  const hostname = new URL(targetUrl).hostname;
  if (isIgnored(hostname, ignoredHosts)) return null;

  if (!opts._fetch && cache.has(targetUrl)) return cache.get(targetUrl) ?? null;

  let result = null;
  try {
    if (opts._fetch) {
      // Injectable fetch returns a Response-like object with headers and text()
      const response = await opts._fetch(targetUrl);
      const finalUrl = response.url ?? targetUrl;

      // Check Link header first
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
          try {
            const parsed = mf2(html, { baseUrl: finalUrl });
            const endpoint = parsed.rels?.webmention?.[0];
            if (endpoint) {
              result = { target: targetUrl, endpoint };
            }
          } catch {
            // mf2 throws on malformed/incomplete HTML; fall back to regex extraction
            const match = html.match(/<link[^>]+rel=["']?webmention["']?[^>]+href=["']([^"']+)["']/i)
              || html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']?webmention["']?/i);
            if (match) {
              try {
                const endpoint = new URL(match[1], finalUrl).href;
                result = { target: targetUrl, endpoint };
              } catch {
                // invalid URL, ignore
              }
            }
          }
        }
      }
    } else {
      // Default path uses lib/fetch.js which returns { html, url }
      const { html, url: finalUrl } = await defaultFetchPage(targetUrl);
      if (html) {
        const parsed = mf2(html, { baseUrl: finalUrl });
        const endpoint = parsed.rels?.webmention?.[0];
        if (endpoint) {
          result = { target: targetUrl, endpoint };
        }
      }
      cache.set(targetUrl, result);
    }
  } catch {
    result = null;
  }

  return result;
}
