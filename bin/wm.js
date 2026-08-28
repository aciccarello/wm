#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFile } from 'node:fs/promises';
import { discoverAndSendWebmentions } from '../lib/index.js';

const { version } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8')
);

const USAGE = `Usage: wm <url> [options]

Options:
  --send            Actually send webmentions (default: dry run)
  --limit <n>       Max links per entry to check for endpoints (default: 10)
  --feed-limit <n>  Max number of feed entries to process (default: 10)
  --since <date>    ISO 8601 date string; only entries published after this date
  --allow-local     Allow discovery against localhost and private IP addresses
  --debug           Print debug output
  --version         Print version and exit
  --help            Print this help and exit`;

let values, positionals;
try {
  ({ values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options: {
      send: { type: 'boolean', default: false },
      limit: { type: 'string' },
      'feed-limit': { type: 'string' },
      since: { type: 'string' },
      'allow-local': { type: 'boolean', default: false },
      debug: { type: 'boolean', default: false },
      version: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: true,
  }));
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

if (values.version) {
  console.log(version);
  process.exit(0);
}

const [url] = positionals;

if (!url) {
  console.error('Error: a URL or file path is required\n');
  console.error(USAGE);
  process.exit(1);
}

const limit = values.limit != null ? Number(values.limit) : 10;
const feedLimit =
  values['feed-limit'] != null ? Number(values['feed-limit']) : undefined;

if (!Number.isInteger(limit) || limit < 1) {
  console.error('Error: --limit must be a positive integer');
  process.exit(1);
}
if (
  feedLimit !== undefined &&
  (!Number.isInteger(feedLimit) || feedLimit < 1)
) {
  console.error('Error: --feed-limit must be a positive integer');
  process.exit(1);
}

const opts = {
  limit,
  feedLimit,
  send: values.send,
  since: values.since,
  allowLocal: values['allow-local'],
  log: values.debug
    ? (
        /** @type {{ type: string, [key: string]: unknown }} */ {
          type,
          ...event
        }
      ) => console.error(`[${type}] ${JSON.stringify(event)}`)
    : undefined,
};

let count = 0;

try {
  for await (const result of discoverAndSendWebmentions(String(url), opts)) {
    count++;
    if (result.sent) {
      console.log(`✓ sent  ${result.source} → ${result.target}`);
    } else if (result.error) {
      console.log(
        `✗ error ${result.source} → ${result.target}: ${result.error.message}`
      );
    } else {
      console.log(
        `  found ${result.source} → ${result.target} (${result.endpoint})`
      );
    }
  }
  console.log(`\n${count} webmention endpoint${count !== 1 ? 's' : ''} found.`);
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
