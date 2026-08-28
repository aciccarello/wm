import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const execFileAsync = promisify(execFile);
const CLI = new URL('../bin/wm.js', import.meta.url).pathname;

describe('bin/wm.js CLI', () => {
  it('prints usage and exits 0 with --help', async () => {
    const { stdout, stderr } = await execFileAsync('node', [CLI, '--help']);
    assert.ok(stdout.includes('--send'), '--send flag should appear in help');
    assert.ok(stdout.includes('--limit'), '--limit flag should appear in help');
    assert.ok(
      stdout.includes('--feed-limit'),
      '--feed-limit flag should appear in help'
    );
    assert.ok(stdout.includes('--since'), '--since flag should appear in help');
    assert.equal(stderr, '');
  });

  it('exits 1 with an error message when no URL is provided', async () => {
    try {
      await execFileAsync('node', [CLI]);
      assert.fail('should have exited with non-zero code');
    } catch (err) {
      assert.equal(err.code, 1);
      // The specific error message from the CLI
      assert.ok(
        err.stderr.includes('Error: a URL or file path is required'),
        'should print the missing URL error message'
      );
    }
  });

  it('processes a local HTML file and prints a summary line', async () => {
    // Use a page with no external links so no network discovery is attempted.
    const tmpHtml = join(tmpdir(), 'wm-cli-test.html');
    await writeFile(
      tmpHtml,
      `<!DOCTYPE html><html><body>
      <article class="h-entry">
        <a class="u-url" href="https://example.com/post/1">Post</a>
        <div class="e-content"><p>no external links</p></div>
      </article>
    </body></html>`
    );
    try {
      const { stdout } = await execFileAsync('node', [CLI, tmpHtml]);
      assert.ok(
        stdout.includes('0 webmention endpoints found.'),
        'should print the summary line showing 0 endpoints'
      );
    } finally {
      await unlink(tmpHtml);
    }
  });

  it('prints version with --version', async () => {
    const { version } = JSON.parse(
      await import('node:fs/promises').then((fs) =>
        fs.readFile(new URL('../package.json', import.meta.url), 'utf8')
      )
    );
    const { stdout } = await execFileAsync('node', [CLI, '--version']);
    assert.ok(stdout.includes(version), `should print version ${version}`);
  });
});
