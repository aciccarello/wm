import { EventEmitter } from 'node:events';
import { mf2 } from 'microformats-parser';
import { discoverAndSendWebmentions } from './index.js';
import { parseEntries } from './parse.js';
import { discoverEndpoint } from './discover.js';
import { sendWebmention } from './send.js';
import { buildIgnoredHosts } from './ignored.js';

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
   * Processes a raw HTML string, emitting events as webmentions are discovered.
   * Sets this.url from the first h-entry u-url found, or empty string if not found.
   * @param {string} html
   */
  load(html) {
    const parsed = mf2(html, { baseUrl: 'https://localhost' });
    const entry = parsed.items.find((i) => i.type?.includes('h-entry'));
    const entryUrl = entry?.properties?.url?.[0];
    const baseUrl = typeof entryUrl === 'string' ? entryUrl : '';
    this.url = baseUrl;
    this._run(baseUrl, html);
  }

  /**
   * @param {string} url
   * @param {string|null} html - if provided, use this HTML instead of fetching
   */
  async _run(url, html) {
    const collectedEndpoints = [];
    try {
      if (html !== null) {
        const {
          limit = 10,
          feedLimit,
          send = false,
          ignoredHosts: extra = [],
          allowLocal = false,
        } = this._opts;
        const ignoredHosts = buildIgnoredHosts(extra);
        const effectiveUrl = url || 'https://localhost';
        const entries = await parseEntries(html, effectiveUrl, { feedLimit });
        this.mentions = entries;
        this.emit('request', url);

        const sourceHostname = url ? new URL(url).hostname : '';
        for (const entry of entries) {
          this.emit('log', { type: 'entry', url: entry.url });
          const links = entry.links
            .filter((link) => {
              try {
                return (
                  new URL(link).hostname !== sourceHostname &&
                  link !== entry.url
                );
              } catch {
                return false;
              }
            })
            .slice(0, limit);

          for (const target of links) {
            const discovered = await discoverEndpoint(target, {
              ignoredHosts,
              allowLocal,
            });
            if (!discovered) {
              this.emit('log', { type: 'endpoint:none', target });
              continue;
            }
            this.emit('log', {
              type: 'endpoint:found',
              target,
              endpoint: discovered.endpoint,
            });
            collectedEndpoints.push({
              source: entry.url,
              target,
              endpoint: discovered.endpoint,
            });
            this.emit('progress', {
              'endpoints-resolved': collectedEndpoints.length,
            });

            if (send) {
              const result = await sendWebmention(
                entry.url,
                target,
                discovered.endpoint
              );
              if (result.error) {
                this.emit('log', {
                  type: 'send:error',
                  source: entry.url,
                  target,
                  endpoint: discovered.endpoint,
                  error: result.error,
                });
              }
              // Emit endpoint as {url, type} object for backward compatibility
              this.emit('sent', {
                ...result,
                sent: result.error === null,
                endpoint: { url: discovered.endpoint, type: 'webmention' },
              });
            }
          }
        }
      } else {
        this.emit('request', url);
        /** @type {Map<string, string[]>} */
        const mentionsBySource = new Map();
        for await (const result of discoverAndSendWebmentions(url, {
          ...this._opts,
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
        // Note: this.mentions only includes entries that had at least one discovered endpoint.
        // In contrast, the load() path sets this.mentions to all parsed entries regardless.
        // This asymmetry is a known limitation of the legacy API.
      }

      this.endpoints = collectedEndpoints;
      this.emit('endpoints', collectedEndpoints);
    } catch (err) {
      this.emit('error', err);
    } finally {
      this.emit('end');
    }
  }
}
