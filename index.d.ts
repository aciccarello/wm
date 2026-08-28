export interface LogEvent {
  type: 'entry' | 'endpoint:found' | 'endpoint:none' | string;
  [key: string]: unknown;
}

export interface WebmentionResult {
  source: string;
  target: string;
  endpoint: string;
  status: number | null;
  sent: boolean;
  error: Error | null;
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
  /** ISO 8601 date string; only entries published strictly after this date are included */
  since?: string;
  /** If true, allow discovery against localhost, .local, and private IP addresses. Default: false */
  allowLocal?: boolean;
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
 */
export declare function discoverAndSendWebmentions(
  url: string,
  opts?: SendWebmentionsOptions
): AsyncGenerator<WebmentionResult>;

/**
 * Discovers the webmention endpoint for a single target URL.
 * Checks the HTTP Link header first, then the HTML body.
 * Returns null if the host is ignored or no endpoint is found.
 */
export declare function discoverEndpoint(
  targetUrl: string,
  opts?: { ignoredHosts?: Set<string>; allowLocal?: boolean }
): Promise<{ target: string; endpoint: string } | null>;

/**
 * Sends a single webmention via HTTP POST to the given endpoint.
 * Never throws — errors are returned in the result object.
 */
export declare function sendWebmention(
  source: string,
  target: string,
  endpoint: string
): Promise<SendResult>;

/**
 * Clears the endpoint discovery cache. Primarily useful for testing.
 */
export declare function clearEndpointCache(): void;

export declare class Webmention {
  mentions: Array<{ url: string; links: string[] }>;
  endpoints: Array<{ source: string; target: string; endpoint: string }>;
  url: string;

  constructor(opts?: SendWebmentionsOptions);

  /** Fetches the given URL and processes it. Emits events. */
  fetch(url: string): void;

  /** Processes raw HTML. Sets this.url from the first h-entry u-url. Emits events. */
  load(html: string): void;

  on(event: 'endpoints', listener: (endpoints: Array<{ source: string; target: string; endpoint: string }>) => void): this;
  on(event: 'sent', listener: (result: WebmentionResult & { endpoint: { url: string; type: string } }) => void): this;
  on(event: 'log', listener: (event: LogEvent) => void): this;
  on(event: 'progress', listener: (counts: Record<string, number>) => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
  on(event: 'end', listener: () => void): this;
  on(event: 'request', listener: (url: string) => void): this;
}

export default Webmention;
