import { mf2 } from 'microformats-parser';
import { fetchPage as defaultFetchPage } from './fetch.js';

/**
 * @typedef {{ url: string, links: string[] }} Entry
 */

/**
 * Extracts a flat array of href strings from an mf2 item's e-content html.
 * @param {string} contentHtml
 * @param {string} baseUrl
 * @returns {string[]}
 */
function linksFromContentHtml(contentHtml, baseUrl) {
  // Use a simple regex over the content HTML — mf2 doesn't expose anchor hrefs directly.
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
 * Extracts interaction-property links from an mf2 h-entry item.
 * @param {{ properties?: Record<string, unknown[]> }} item - mf2 parsed item
 * @returns {string[]}
 */
function interactionLinks(item) {
  const props = item.properties ?? {};
  const keys = ['in-reply-to', 'like-of', 'repost-of', 'bookmark-of', 'mention-of'];
  const links = [];
  for (const key of keys) {
    for (const val of props[key] ?? []) {
      if (typeof val === 'string') links.push(val);
      else if (val && typeof (/** @type {any} */ (val)).value === 'string') links.push(/** @type {any} */ (val).value);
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
  if (content && typeof (/** @type {any} */ (content)).html === 'string') {
    links.push(...linksFromContentHtml(/** @type {any} */ (content).html, baseUrl));
  }
  links.push(...interactionLinks(item));
  return [...new Set(links)];
}

/**
 * Finds the h-entry in a parsed mf2 result whose u-url matches the given URL.
 * @param {{ items: Array<{ type?: string[], properties: Record<string, unknown[]>, children?: unknown[] }> }} parsed
 * @param {string} entryUrl
 * @returns {{ properties?: Record<string, unknown[]>, type?: string[], children?: unknown[] }|null}
 */
function findMatchingEntry(parsed, entryUrl) {
  for (const item of parsed.items) {
    if (item.type?.includes('h-entry')) {
      const url = itemUrl(item);
      if (url === entryUrl) return item;
    }
    // Also search h-feed children
    if (item.type?.includes('h-feed')) {
      for (const child of item.children ?? []) {
        const typedChild = /** @type {{ properties?: Record<string, unknown[]>, type?: string[], children?: unknown[] }} */ (child);
        if (typedChild.type?.includes('h-entry')) {
          const url = itemUrl(typedChild);
          if (url === entryUrl) return typedChild;
        }
      }
    }
  }
  return null;
}

/**
 * Parses an HTML page and extracts webmention source entries with their outbound links.
 *
 * @param {string} html - raw HTML string
 * @param {string} url - base URL of the page (for resolving relative links)
 * @param {object} [opts]
 * @param {number} [opts.feedLimit] - maximum number of entries to return
 * @param {Function} [opts._fetchPage] - injectable fetch for testing; defaults to fetchPage
 * @returns {Promise<Entry[]>}
 */
export async function parseEntries(html, url, opts = {}) {
  const fetchPage = opts._fetchPage ?? defaultFetchPage;
  const parsed = mf2(html, { baseUrl: url });

  // Find h-feed children, or fall back to top-level h-entry items
  let items = [];
  const feed = parsed.items.find((i) => i.type?.includes('h-feed'));
  if (feed) {
    items = feed.children ?? [];
  } else {
    items = parsed.items.filter((i) => i.type?.includes('h-entry'));
  }

  // If no h-feed or h-entry, treat the whole page as one implicit entry
  if (items.length === 0) {
    items = [{ type: ['h-entry'], properties: {}, _implicit: true }];
  }

  if (opts.feedLimit != null) {
    items = items.slice(0, opts.feedLimit);
  }

  const entries = [];
  for (const item of items) {
    const entryUrl = itemUrl(item) ?? url;

    if (hasContent(item)) {
      entries.push({ url: entryUrl, links: linksFromItem(item, url) });
    } else if (entryUrl && entryUrl !== url) {
      // Fetch the full entry page and find the matching h-entry
      try {
        const { html: entryHtml, url: resolvedUrl } = await fetchPage(entryUrl);
        const entryParsed = mf2(entryHtml, { baseUrl: resolvedUrl });
        const matchedItem = findMatchingEntry(entryParsed, entryUrl);
        if (matchedItem) {
          entries.push({ url: entryUrl, links: linksFromItem(matchedItem, resolvedUrl) });
        } else {
          entries.push({ url: entryUrl, links: [] });
        }
      } catch {
        entries.push({ url: entryUrl, links: [] });
      }
    } else {
      entries.push({ url: entryUrl, links: [] });
    }
  }

  return entries;
}

/**
 * Returns the most recent dt-published date found in the parsed microformats.
 * Useful for callers that need to determine a cutoff date for sending webmentions.
 *
 * @param {string} html
 * @param {string} url
 * @returns {Promise<Date|null>}
 */
export async function getLatestPostDate(html, url) {
  const parsed = mf2(html, { baseUrl: url });
  const feed = parsed.items.find((i) => i.type?.includes('h-feed'));
  const items = feed
    ? (feed.children ?? [])
    : parsed.items.filter((i) => i.type?.includes('h-entry'));

  /** @type {Date|null} */
  let latest = null;
  for (const item of items) {
    const published = item.properties?.published?.[0];
    if (typeof published === 'string') {
      const date = new Date(published);
      if (!isNaN(date.getTime()) && (latest === null || date > latest)) {
        latest = date;
      }
    }
  }
  return latest;
}
