import { fetchPage } from './fetch.js';
import { parseEntries } from './parse.js';
import { discoverEndpoint } from './discover.js';
import { sendWebmention } from './send.js';
import { buildIgnoredHosts } from './ignored.js';

/**
 * Filters an entry's outbound links — removes self-links (same hostname as
 * source or the entry's own URL) and applies the per-entry limit.
 *
 * Exported so the legacy class can use the same logic without duplication.
 *
 * @param {string[]} links - raw outbound links from the entry
 * @param {string} sourceHostname - hostname of the feed/source page
 * @param {string} entryUrl - canonical URL of the entry itself
 * @param {number} limit - max links to return
 * @returns {string[]}
 */
export function filterOutboundLinks(links, sourceHostname, entryUrl, limit) {
  return links
    .filter((link) => {
      try {
        const linkHost = new URL(link).hostname;
        return linkHost !== sourceHostname && link !== entryUrl;
      } catch {
        return false;
      }
    })
    .slice(0, limit);
}

/**
 * @typedef {{
 *   source: string,
 *   target: string,
 *   endpoint: string,
 *   status: number|null,
 *   sent: boolean,
 *   error: Error|null
 * }} WebmentionResult
 */

/**
 * @typedef {{ type: string, [key: string]: unknown }} LogEvent
 */

/**
 * Sends webmentions for all outbound links found in the h-feed or h-entry at the given URL.
 * Yields a result object for each discovered webmention endpoint.
 *
 * Error handling:
 * - Fetching the source page (the URL argument) is fatal — if it fails, the generator
 *   throws and no results are yielded. Wrap the for-await loop in a try/catch.
 * - Per-target discovery failures are non-fatal: if no endpoint is found, an
 *   'endpoint:none' log event is emitted and that target is skipped.
 * - Send failures are non-fatal: the result is yielded with result.error set and
 *   a 'send:error' log event is emitted.
 *
 * @param {string} url - URL or local file path of the source page
 * @param {object} [opts]
 * @param {number} [opts.limit=10] - max links per entry to check for endpoints
 * @param {number} [opts.feedLimit=10] - max entries to process
 * @param {boolean} [opts.send=false] - if true, actually send webmentions; otherwise dry-run
 * @param {string[]} [opts.ignoredHosts=[]] - additional hostnames to skip
 * @param {string} [opts.since] - ISO 8601 date string; only entries published or updated strictly after this date are included
 * @param {boolean} [opts.allowLocal=false] - if true, allow discovery against localhost and private IP addresses
 * @param {typeof fetch} [opts.fetchWrapper] - custom fetch implementation for all HTTP requests; useful for proxying in browser environments
 * @param {string} [opts.html] - pre-fetched HTML; if provided the url is used as the base URL and no fetch is made for the source page
 * @param {(event: LogEvent) => void} [opts.log] - optional callback for structured log events
 * @yields {WebmentionResult}
 */
export async function* discoverAndSendWebmentions(url, opts = {}) {
  const {
    limit = 10,
    feedLimit = 10,
    send = false,
    ignoredHosts: extraIgnored = [],
    since,
    allowLocal = false,
    fetchWrapper,
    html: providedHtml,
    log,
  } = opts;
  const ignoredHosts = buildIgnoredHosts(extraIgnored);
  const emit = log ?? (() => {});

  let html, effectiveUrl;
  if (providedHtml != null) {
    html = providedHtml;
    effectiveUrl = url;
  } else {
    const fetched = await fetchPage(url, undefined, fetchWrapper);
    html = fetched.html;
    effectiveUrl = fetched.url || url;
  }
  const sourceHostname = effectiveUrl ? new URL(effectiveUrl).hostname : '';

  const entries = await parseEntries(html, effectiveUrl, {
    feedLimit,
    since,
    fetchWrapper,
  });

  for (const entry of entries) {
    emit({ type: 'entry', url: entry.url });

    const links = filterOutboundLinks(
      entry.links,
      sourceHostname,
      entry.url,
      limit
    );

    for (const target of links) {
      const discovered = await discoverEndpoint(target, {
        ignoredHosts,
        allowLocal,
        fetchWrapper,
      });
      if (!discovered) {
        emit({ type: 'endpoint:none', target });
        continue;
      }

      emit({ type: 'endpoint:found', target, endpoint: discovered.endpoint });

      /** @type {WebmentionResult} */
      const result = {
        source: entry.url,
        target,
        endpoint: discovered.endpoint,
        status: null,
        sent: false,
        error: null,
      };

      if (send) {
        const sent = await sendWebmention(
          entry.url,
          target,
          discovered.endpoint,
          {
            fetchWrapper,
          }
        );
        result.status = sent.status;
        result.sent = sent.error === null;
        result.error = sent.error;
        if (sent.error) {
          emit({
            type: 'send:error',
            source: entry.url,
            target,
            endpoint: discovered.endpoint,
            error: sent.error,
          });
        }
      }

      yield result;
    }
  }
}
