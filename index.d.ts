export interface LogEvent {
  type: 'entry' | 'endpoint:found' | 'endpoint:none' | 'send:error' | string;
  [key: string]: unknown;
}

/** Result returned by `sendWebmention`. */
export interface SendResult {
  source: string;
  target: string;
  endpoint: string;
  status: number | null;
  error: Error | null;
}

/** Result yielded by `discoverAndSendWebmentions`. Extends SendResult with `sent`. */
export interface WebmentionResult extends SendResult {
  sent: boolean;
}

export interface SendWebmentionsOptions {
  /** Max links per entry to check for endpoints. Default: 10 */
  limit?: number;
  /** Max entries to process. Default: 10 */
  feedLimit?: number;
  /** If true, actually send webmentions. Default: false (dry run) */
  send?: boolean;
  /** Additional hostnames to skip during endpoint discovery */
  ignoredHosts?: string[];
  /** ISO 8601 date string; only entries published or updated strictly after this date are included */
  since?: string;
  /** If true, allow discovery against localhost, .local, and private IP addresses. Default: false */
  allowLocal?: boolean;
  /** Custom fetch implementation for all HTTP requests. Useful for proxying requests in browser environments. */
  fetchWrapper?: typeof fetch;
  /** Pre-fetched HTML; if provided the url argument is used as the base URL and no fetch is made for the source page */
  html?: string;
  /** Optional callback for structured log events during processing */
  log?: (event: LogEvent) => void;
}

export interface SendResult {
  source: string;
  target: string;
  endpoint: string;
  status: number | null;
  error: Error | null;
}

/**
 * Sends webmentions for all outbound links found in the h-feed or h-entry at the given URL.
 * Yields a result object for each discovered webmention endpoint.
 *
 * Fetching the source page is fatal — if it fails the generator throws.
 * Per-target discovery failures are non-fatal and emit an 'endpoint:none' log event.
 * Send failures are non-fatal: the result is yielded with error set and a 'send:error' log event is emitted.
 */
export declare function discoverAndSendWebmentions(
  url: string,
  opts?: SendWebmentionsOptions
): AsyncGenerator<WebmentionResult>;

/**
 * Discovers the webmention endpoint for a single target URL.
 * Checks the HTTP Link header first, then the HTML body.
 * Returns null if the host is ignored, is a local/private address, or no endpoint is found.
 * Returns null for invalid URLs rather than throwing.
 * The discovered endpoint URL is also validated against local-address rules to prevent SSRF.
 */
export declare function discoverEndpoint(
  targetUrl: string,
  opts?: {
    ignoredHosts?: string[];
    allowLocal?: boolean;
    fetchWrapper?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<{ target: string; endpoint: string } | null>;

/**
 * Sends a single webmention via HTTP POST to the given endpoint.
 * Never throws — errors are returned in the result object.
 * A 30-second timeout is applied by default.
 */
export declare function sendWebmention(
  source: string,
  target: string,
  endpoint: string,
  opts?: { fetchWrapper?: typeof fetch; timeoutMs?: number }
): Promise<SendResult>;

/**
 * Clears the endpoint discovery cache. Primarily useful for testing.
 */
export declare function clearEndpointCache(): void;

/**
 * Fetches a page and returns the most recent dt-published or dt-updated date
 * found in its microformats. Useful for determining a `since` cutoff before
 * calling `discoverAndSendWebmentions`. Returns null if no date properties are found.
 */
export declare function fetchLatestPostDate(
  url: string,
  opts?: { fetchWrapper?: typeof fetch; timeoutMs?: number }
): Promise<Date | null>;

export declare class Webmention {
  mentions: Array<{ url: string; links: string[] }>;
  endpoints: Array<{ source: string; target: string; endpoint: string }>;
  url: string;

  constructor(opts?: SendWebmentionsOptions);

  /** Fetches the given URL and processes it. Emits events. */
  fetch(url: string): void;

  /** Processes raw HTML. Sets this.url from the first h-entry u-url. Emits events. */
  load(html: string): void;

  on(
    event: 'endpoints',
    listener: (
      endpoints: Array<{ source: string; target: string; endpoint: string }>
    ) => void
  ): this;
  on(
    event: 'sent',
    listener: (
      result: Omit<WebmentionResult, 'endpoint'> & {
        endpoint: { url: string; type: string };
      }
    ) => void
  ): this;
  on(event: 'log', listener: (event: LogEvent) => void): this;
  on(
    event: 'progress',
    listener: (counts: Record<string, number>) => void
  ): this;
  on(event: 'error', listener: (err: Error) => void): this;
  on(event: 'end', listener: () => void): this;
  on(event: 'request', listener: (url: string) => void): this;
}

export default Webmention;
