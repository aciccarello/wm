/**
 * Default list of hostnames that are known not to support webmentions.
 * Entries starting with `.` match the domain and all subdomains.
 * @type {string[]}
 */
export const DEFAULT_IGNORED_HOSTS = [
  '.amazon.com',
  '.amazonaws.com',
  '.cloudfront.net',
  '.facebook.com',
  '.flickr.com',
  '.github.com',
  '.google.com',
  '.instagram.com',
  '.linkedin.com',
  '.mapbox.com',
  '.medium.com',
  '.gravatar.com',
  '.npmjs.com',
  '.stackoverflow.com',
  '.swarmapp.com',
  '.twimg.com',
  '.twitter.com',
  '.wordpress.org',
  '.wp.com',
  '.youtube.com',
  '.w3.org',
  'bit.ly',
  'developer.mozilla.org',
  'ebird.org',
  'gitlab.com',
  'html.spec.whatwg.org',
  'httparchive.org',
  'ifttt.com',
  'ind.ie',
  'indieauth.com',
  // Note: .instagram.com already covers instagram.com via subdomain matching
  'microformats.org',
  'www.brid.gy',
  'youtu.be',
];

/**
 * Builds a Set of ignored hostnames by merging defaults with any caller-supplied additions.
 * @param {string[]} [additional=[]] - extra hostnames to ignore
 * @returns {Set<string>}
 */
export function buildIgnoredHosts(additional = []) {
  return new Set([...DEFAULT_IGNORED_HOSTS, ...additional]);
}
