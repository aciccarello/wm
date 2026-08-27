const tap = require('tap');
const fs = require('fs');
const Webmention = require('../shared/lib/webmention');
const read = (f) => fs.readFileSync(__dirname + f, 'utf8');

tap.test('atom', (t) => {
  t.plan(1);
  const wm = new Webmention({ limit: 2 });
  wm.on('end', () => {
    t.not(wm.mentions.length, 0);
    t.end();
  });
  wm.load(read('/fixtures/simon-links-atom.xml'));
});

tap.test('xml', (t) => {
  t.plan(1);
  const wm = new Webmention({ limit: 2 });
  wm.on('end', () => {
    t.not(wm.mentions.length, 0);
    t.end();
  });
  wm.load(read('/fixtures/fsis.xml'));
});

// tap.test('local html', t => {
//   t.plan(2);
//   const wm = new Webmention();
//   wm.on('end', () => {
//     const found = wm.endpoints.find(_ => _.source.includes('remysharp'));
//     if (!found) {
//       t.fail('endpoints missing');
//       console.warn(wm.mentions);
//     } else {
//       t.equal(found.endpoint.type, 'pingback');
//       t.equal(found.endpoint.url, 'https://rems.life/xmlrpc.php');
//     }
//     t.end();
//   });
//   wm.load(read('/fixtures/but.html'));
// });

tap.test('local rss', (t) => {
  t.plan(3);
  const wm = new Webmention();
  wm.on('end', () => {
    t.equal(wm.mentions.length, 10);
    const found = wm.endpoints.find((_) =>
      _.target.includes('paulrobertlloyd')
    );
    t.equal(found.endpoint.type, 'webmention');
    t.equal(
      found.endpoint.url,
      'https://webmention.io/paulrobertlloyd.com/webmention'
    );

    t.end();
  });
  wm.load(read('/fixtures/jeremy.xml'));
});

// tap.test('local non-h-entry', t => {
//   t.plan(1);
//   const wm = new Webmention();
//   wm.on('endpoints', e => {
//     t.equal(e.length, 2);
//     t.end();
//   });
//   wm.load(read('/fixtures/alt-but.html'));
// });

tap.test('local h-feed nested', (t) => {
  t.plan(1);
  const wm = new Webmention();
  wm.on('endpoints', (endpoints) => {
    t.equal(endpoints.length, 10);
    t.end();
  });
  wm.load(read('/fixtures/snarfed.html'));
});

tap.test('feed-limit restricts rss entries', (t) => {
  t.plan(1);
  const wm = new Webmention({ feedLimit: 2 });
  wm.on('end', () => {
    t.equal(wm.mentions.length, 2);
    t.end();
  });
  wm.load(read('/fixtures/jeremy.xml'));
});

tap.test('feed-limit restricts h-feed entries', (t) => {
  t.plan(1);
  const wm = new Webmention({ feedLimit: 3 });
  wm.on('end', () => {
    t.equal(wm.mentions.length, 3);
    t.end();
  });
  wm.load(read('/fixtures/snarfed.html'));
});

tap.test('feed-limit does not cap links per entry', (t) => {
  t.plan(2);
  // jeremy.xml entry 1 has 11 links; feedLimit=1 should limit to 1 entry
  // but all links within that entry should still be collected
  const wm = new Webmention({ feedLimit: 1 });
  wm.on('end', () => {
    t.equal(wm.mentions.length, 1, 'only 1 feed entry processed');
    t.ok(wm.mentions[0].links.length > 1, 'multiple links found within the entry');
    t.end();
  });
  wm.load(read('/fixtures/jeremy.xml'));
});
