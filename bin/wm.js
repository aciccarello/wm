#!/usr/bin/env node
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { sendWebmentions } from '../lib/index.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { version } = require('../package.json');

const argv = yargs(hideBin(process.argv))
  .usage('Usage: $0 <url> [options]')
  .option('send', {
    type: 'boolean',
    default: false,
    description: 'Actually send webmentions (default: dry run)',
  })
  .option('limit', {
    type: 'number',
    default: 10,
    description: 'Max links per entry to check for endpoints',
  })
  .option('feed-limit', {
    type: 'number',
    description: 'Max number of feed entries to process',
  })
  .option('since', {
    type: 'string',
    description: 'ISO 8601 date string; only send webmentions for entries published after this date',
  })
  .option('debug', {
    type: 'boolean',
    default: false,
    description: 'Print debug output',
  })
  .version(version)
  .help()
  .parseSync();

const [url] = argv._;

if (!url) {
  console.error('Error: a URL or file path is required');
  process.exit(1);
}

const opts = {
  limit: argv.limit,
  feedLimit: argv['feed-limit'],
  send: argv.send,
  since: argv.since,
};

let count = 0;

try {
  for await (const result of sendWebmentions(String(url), opts)) {
    count++;
    if (argv.debug) {
      console.log(JSON.stringify(result));
    } else if (result.sent) {
      console.log(`✓ sent  ${result.source} → ${result.target}`);
    } else if (result.error) {
      console.log(`✗ error ${result.source} → ${result.target}: ${result.error.message}`);
    } else {
      console.log(`  found ${result.source} → ${result.target} (${result.endpoint})`);
    }
  }
  console.log(`\n${count} webmention endpoint${count !== 1 ? 's' : ''} found.`);
} catch (err) {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
