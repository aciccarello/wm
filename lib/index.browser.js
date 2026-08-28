/**
 * Browser entry point for @aciccarello/webmention.
 *
 * Exports the core webmention API without the legacy EventEmitter class,
 * which depends on Node.js's `node:events` module.
 *
 * Note on CORS: `discoverEndpoint` makes cross-origin requests to discover
 * webmention endpoints on third-party pages. Most sites do not set
 * `Access-Control-Allow-Origin` headers, so these requests will be blocked
 * by the browser. Use the `fetchWrapper` option to route discovery requests
 * through a same-origin proxy on your server:
 *
 * ```js
 * import { discoverAndSendWebmentions } from '@aciccarello/webmention';
 *
 * const fetchWrapper = async (url, opts) => {
 *   if (opts?.method === 'POST') return fetch(url, opts);
 *   return fetch(`/api/webmention-proxy?url=${encodeURIComponent(url)}`);
 * };
 *
 * for await (const result of discoverAndSendWebmentions(feedUrl, { fetchWrapper, send: true })) {
 *   console.log(result);
 * }
 * ```
 */

export { discoverAndSendWebmentions } from './pipeline.js';
export { discoverEndpoint, clearEndpointCache } from './discover.js';
export { sendWebmention } from './send.js';
export { fetchLatestPostDate } from './parse.js';
