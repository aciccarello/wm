import { EventEmitter } from 'node:events';
import { mf2 } from 'microformats-parser';
import { discoverAndSendWebmentions } from './pipeline.js';

const FALLBACK_BASE_URL = 'https://localhost';

/**
 * Legacy EventEmitter-based API for backward compatibility.
 * New code should use the `discoverAndSendWebmentions` async generator instead.
 */
export class Webmention extends EventEmitter {
  /**
   * @param {object} [opts]
   * @param {number} [opts.limit=10]
   * @param {number} [opts.feedLimit]
   * @param {boolean} [opts.send=false]
   * @param {string[]} [opts.ignoredHosts=[]]
   * @param {boolean} [opts.allowLocal=false]
   * @param {string} [opts.since]
   * @param {typeof fetch} [opts.fetchWrapper]
   */
  constructor(opts = {}) {
    super();
    this._opts = opts;
    /** @type {Array<{url: string, links: string[]}>} */
    this.mentions = [];
    /** @type {Array<{source: string, target: string, endpoint: string}>} */
    this.endpoints = [];
    /** @type {string} */
    this.url = '';
  }

  /**
   * Fetches and processes the given URL, emitting events as webmentions are discovered.
   * @param {string} url
   */
  fetch(url) {
    this._run(url, null);
  }

  /**
   * Processes a raw HTML string without fetching the source URL.
   * Sets this.url from the first h-entry u-url found, or empty string if not found.
   * @param {string} html
   */
  load(html) {
    // Parse just enough to extract the base URL for this.url
    const parsed = mf2(html, { baseUrl: FALLBACK_BASE_URL });
    const entry = parsed.items.find((i) => i.type?.includes('h-entry'));
    const entryUrl = entry?.properties?.url?.[0];
    const baseUrl = typeof entryUrl === 'string' ? entryUrl : '';
    this.url = baseUrl;
    // If no u-url is found, FALLBACK_BASE_URL is used as the source URL.
    // Because localhost is blocked by default, pages with no u-url will
    // produce zero webmention results unless allowLocal is set.
    this._run(baseUrl || FALLBACK_BASE_URL, html);
  }

  /**
   * @param {string} url - base URL (may be FALLBACK_BASE_URL for load() with no u-url)
   * @param {string|null} html - if provided, skip fetching and use this HTML directly
   */
  async _run(url, html) {
    const collectedEndpoints = [];
    try {
      this.emit('request', url);
      /** @type {Map<string, string[]>} */
      const mentionsBySource = new Map();

      for await (const result of discoverAndSendWebmentions(url, {
        ...this._opts,
        ...(html != null ? { html } : {}),
        log: (event) => this.emit('log', event),
      })) {
        collectedEndpoints.push({
          source: result.source,
          target: result.target,
          endpoint: result.endpoint,
        });
        const links = mentionsBySource.get(result.source) ?? [];
        links.push(result.target);
        mentionsBySource.set(result.source, links);
        this.emit('progress', {
          'endpoints-resolved': collectedEndpoints.length,
        });
        if (result.sent || result.status !== null) {
          // Emit endpoint as {url, type} object for backward compatibility
          this.emit('sent', {
            ...result,
            endpoint: { url: result.endpoint, type: 'webmention' },
          });
        }
      }
      this.mentions = Array.from(mentionsBySource.entries()).map(
        ([url, links]) => ({ url, links })
      );

      this.endpoints = collectedEndpoints;
      this.emit('endpoints', collectedEndpoints);
    } catch (err) {
      this.emit('error', err);
    } finally {
      this.emit('end');
    }
  }
}
