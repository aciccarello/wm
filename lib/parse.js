import { mf2 } from 'microformats-parser';
import { fetchPage as defaultFetchPage } from './fetch.js';

/**
 * @typedef {{ url: string, links: string[] }} Entry
 */

/**
 * Returns true if the mf2 item is an h-entry or h-recipe.
 * @param {{ type?: string[] }} item
 * @returns {boolean}
 */
function isEntry(item) {
  return !!(item.type?.includes('h-entry') || item.type?.includes('h-recipe'));
}

/**
 * Extracts a flat array of href strings from an mf2 item's e-content html.
 * @param {string} contentHtml
 * @param {string} baseUrl
 * @returns {string[]}
 */
function linksFromContentHtml(contentHtml, baseUrl) {
  // Use a simple regex over the content HTML — mf2 doesn't expose anchor hrefs directly
  // from e-content. This handles standard quoted href attributes but will not match
  // unquoted attributes (href=https://example.com) or href values containing entities.
  const hrefs = [];
  const re = /href=["']([^"']+)["']/gi;
  let match;
  while ((match = re.exec(contentHtml)) !== null) {
    try {
      hrefs.push(new URL(match[1], baseUrl).href);
    } catch {
      // skip invalid URLs
    }
  }
  return hrefs;
}

/**
 * Extracts outbound URL links from all u-* properties of an mf2 h-entry item.
 * This includes known interaction properties (in-reply-to, like-of, etc.) as
 * well as arbitrary u-* properties like u-bridgy-fed.
 * Skips non-URL properties (url, published, category, name, summary, content,
 * author, photo, video, featured) and values that are not absolute HTTP URLs.
 * @param {{ properties?: Record<string, unknown[]> }} item - mf2 parsed item
 * @returns {string[]}
 */
function interactionLinks(item) {
  const props = item.properties ?? {};
  // Properties that are not outbound links
  const skip = new Set([
    'url',
    'published',
    'category',
    'name',
    'summary',
    'content',
    'author',
    'photo',
    'video',
    'featured',
  ]);
  const links = [];
  for (const [key, vals] of Object.entries(props)) {
    if (skip.has(key)) continue;
    for (const val of vals) {
      let candidate = null;
      if (typeof val === 'string') candidate = val;
      else if (val && typeof (/** @type {any} */ (val).value) === 'string')
        candidate = /** @type {any} */ (val).value;
      if (candidate && /^https?:\/\//.test(candidate)) links.push(candidate);
    }
  }
  return links;
}

/**
 * Returns the first u-url value from an mf2 item, or null.
 * @param {{ properties?: Record<string, unknown[]> }} item
 * @returns {string|null}
 */
function itemUrl(item) {
  const urls = item.properties?.url ?? [];
  return typeof urls[0] === 'string' ? urls[0] : null;
}

/**
 * Determines if an mf2 item has e-content.
 * @param {{ properties?: Record<string, unknown[]> }} item
 * @returns {boolean}
 */
function hasContent(item) {
  const content = item.properties?.content ?? [];
  return content.length > 0 && content[0] != null;
}

/**
 * Extracts links from a single h-entry mf2 item that has e-content.
 * @param {{ properties?: Record<string, unknown[]> }} item
 * @param {string} baseUrl
 * @returns {string[]}
 */
function linksFromItem(item, baseUrl) {
  const links = [];
  const content = item.properties?.content?.[0];
  if (content && typeof (/** @type {any} */ (content).html) === 'string') {
    links.push(
      ...linksFromContentHtml(/** @type {any} */ (content).html, baseUrl)
    );
  }
  links.push(...interactionLinks(item));
  return [...new Set(links)];
}

/**
 * Returns true if urlA and urlB match, allowing for trailing-slash variants
 * to handle server-side redirects (e.g., /post/1 redirecting to /post/1/).
 * @param {string} urlA
 * @param {string} urlB
 * @returns {boolean}
 */
function urlsMatch(urlA, urlB) {
  return (
    urlA === urlB ||
    urlA === urlB.replace(/\/$/, '') ||
    urlA === urlB.replace(/([^/])$/, '$1/')
  );
}

/**
 * Finds the h-entry or h-recipe in a parsed mf2 result whose u-url matches the given URL.
 * Checks both exact match and trailing-slash variants to handle server-side redirects
 * (e.g., /post/1 redirecting to /post/1/).
 * @param {{ items: Array<{ type?: string[], properties: Record<string, unknown[]>, children?: unknown[] }> }} parsed
 * @param {string} entryUrl
 * @returns {{ properties?: Record<string, unknown[]>, type?: string[], children?: unknown[] }|null}
 */
function findMatchingEntry(parsed, entryUrl) {
  for (const item of parsed.items) {
    if (isEntry(item)) {
      const url = itemUrl(item);
      if (url && urlsMatch(url, entryUrl)) return item;
    }
    // Also search h-feed children
    if (item.type?.includes('h-feed')) {
      for (const child of item.children ?? []) {
        const typedChild =
          /** @type {{ properties?: Record<string, unknown[]>, type?: string[], children?: unknown[] }} */ (
            child
          );
        if (isEntry(typedChild)) {
          const url = itemUrl(typedChild);
          if (url && urlsMatch(url, entryUrl)) return typedChild;
        }
      }
    }
  }
  return null;
}

/**
 * Resolves the list of entry/recipe items from a parsed mf2 document.
 * If an h-feed is present, returns its children filtered to entries/recipes.
 * Otherwise returns top-level entries/recipes whose u-url matches the page URL.
 * @param {{ items: Array<any> }} parsed
 * @param {string} url - page URL for single-entry matching
 * @returns {Array<any>}
 */
function resolveItems(parsed, url) {
  const feed = parsed.items.find((/** @type {any} */ i) =>
    i.type?.includes('h-feed')
  );
  if (feed) {
    return /** @type {any[]} */ (feed.children ?? []).filter((i) => isEntry(i));
  }
  return parsed.items.filter(
    (/** @type {any} */ i) => isEntry(i) && urlsMatch(itemUrl(i) ?? '', url)
  );
}

/**
 * Returns the latest valid date from an mf2 item's dt-published and dt-updated
 * properties, considering all values in each array. Returns null if no valid
 * date is found.
 * @param {{ properties?: Record<string, unknown[]> }} item
 * @returns {Date|null}
 */
function itemDate(item) {
  const props = item.properties ?? {};
  const dateStrings = [...(props.published ?? []), ...(props.updated ?? [])];
  /** @type {Date|null} */
  let latest = null;
  for (const dateStr of dateStrings) {
    if (typeof dateStr !== 'string') continue;
    const date = new Date(dateStr);
    if (!isNaN(date.getTime()) && (latest === null || date > latest)) {
      latest = date;
    }
  }
  return latest;
}

/**
 * Parses an HTML page and extracts webmention source entries with their outbound links.
 *
 * @param {string} html - raw HTML string
 * @param {string} url - base URL of the page (for resolving relative links)
 * @param {object} [opts]
 * @param {number} [opts.feedLimit] - maximum number of entries to return
 * @param {string} [opts.since] - ISO 8601 date string; only entries published or updated strictly after this date are included
 * @param {typeof fetch} [opts.fetchWrapper] - custom fetch implementation for per-entry page fetches; consistent with the fetchWrapper option on discoverEndpoint and sendWebmention.
 * @returns {Promise<Entry[]>}
 */
export async function parseEntries(html, url, opts = {}) {
  const { fetchWrapper } = opts;
  const fetchPage = (/** @type {string} */ pageUrl) =>
    defaultFetchPage(pageUrl, undefined, fetchWrapper);
  const sinceDate = opts.since != null ? new Date(opts.since) : null;
  const parsed = mf2(html, { baseUrl: url });
  let items = resolveItems(parsed, url);

  // No implicit fallback — if nothing matched, return empty.

  // Apply since before feedLimit so the limit applies to the already-filtered set.
  // An entry is included if either its published or updated date is after sinceDate.
  // Entries with no parseable date are always included.
  if (sinceDate != null) {
    items = items.filter((item) => {
      const date = itemDate(item);
      return date === null || date > sinceDate;
    });
  }

  if (opts.feedLimit != null) {
    items = items.slice(0, opts.feedLimit);
  }

  const entries = [];
  for (const item of items) {
    const entryUrl = itemUrl(item) ?? url;

    if (hasContent(item)) {
      entries.push({ url: entryUrl, links: linksFromItem(item, entryUrl) });
    } else if (entryUrl && entryUrl !== url) {
      // Entry has no content and a different URL — fetch the full page
      try {
        const { html: entryHtml, url: resolvedUrl } = await fetchPage(entryUrl);
        const entryParsed = mf2(entryHtml, { baseUrl: resolvedUrl });
        const matchedItem = findMatchingEntry(entryParsed, entryUrl);
        if (matchedItem) {
          entries.push({
            url: entryUrl,
            links: linksFromItem(matchedItem, resolvedUrl),
          });
        } else {
          entries.push({ url: entryUrl, links: [] });
        }
      } catch {
        entries.push({ url: entryUrl, links: [] });
      }
    } else {
      // No e-content and no separate URL to fetch — still extract u-* property links
      entries.push({ url: entryUrl, links: interactionLinks(item) });
    }
  }

  return entries;
}

/**
 * Parses microformats from HTML and returns the most recent dt-published or
 * dt-updated date found, or null if none exist.
 * @param {string} html
 * @param {string} url - base URL for resolving relative references
 * @returns {Date|null}
 */
function latestDateFromHtml(html, url) {
  const parsed = mf2(html, { baseUrl: url });
  const items = resolveItems(parsed, url);

  /** @type {Date|null} */
  let latest = null;
  for (const item of items) {
    const date = itemDate(item);
    if (date !== null && (latest === null || date > latest)) latest = date;
  }
  return latest;
}

/**
 * Fetches a page and returns the most recent dt-published or dt-updated date
 * found in its microformats. Useful for determining a `since` cutoff before
 * calling `discoverAndSendWebmentions`.
 *
 * Returns null if no date properties are found.
 *
 * @param {string} url - URL of the feed or post page to fetch
 * @param {object} [opts]
 * @param {typeof fetch} [opts.fetchWrapper] - custom fetch implementation; defaults to globalThis.fetch
 * @param {number} [opts.timeoutMs=30000] - request timeout in milliseconds
 * @returns {Promise<Date|null>}
 */
export async function fetchLatestPostDate(url, opts = {}) {
  const { html, url: resolvedUrl } = await defaultFetchPage(
    url,
    opts.timeoutMs,
    opts.fetchWrapper
  );
  return latestDateFromHtml(html, resolvedUrl);
}
