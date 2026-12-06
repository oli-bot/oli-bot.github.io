const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (file) => readFileSync(path.join(__dirname, '../..', file), 'utf8');

function element() {
  return {
    children: [],
    style: {},
    handlers: {},
    appendChild(child) { this.children.push(child); },
    addEventListener(event, handler) { this.handlers[event] = handler; },
    setAttribute(name, value) { this[name] = value; },
  };
}

test('article directory preserves public anchors and avoids collisions', () => {
  const ready = [];
  const toc = element();
  const headings = [
    { id: '数据库索引', tagName: 'H2', textContent: '数据库索引' },
    { id: '', tagName: 'H3', textContent: 'No ID' },
    { id: 'heading-1', tagName: 'H2', textContent: 'Existing numbered ID' },
  ];
  const content = { querySelectorAll: () => headings };
  vm.runInNewContext(read('assets/js/post.js'), {
    document: {
      addEventListener: (_, handler) => ready.push(handler),
      querySelector: (selector) => selector === '.post-content' ? content : toc,
      getElementById: (id) => headings.find(heading => heading.id === id) ||
        (id === 'toc' || id === 'back-to-top' ? element() : null),
      createElement: element,
    },
    window: { matchMedia: () => ({ matches: false }), addEventListener() {} },
  });
  ready[0]();
  const links = toc.children[0].children.map(li => li.children[0].href);
  assert.equal(headings[0].id, '数据库索引');
  assert.equal(headings[2].id, 'heading-1');
  assert.ok(headings[1].id);
  assert.equal(new Set(headings.map(heading => heading.id)).size, headings.length);
  assert.deepEqual(links.map(link => decodeURIComponent(link.slice(1))), headings.map(heading => heading.id));
});

const flush = () => new Promise(resolve => setImmediate(resolve));
for (const failure of ['network', 'http']) {
  test(`search can retry after an index ${failure} failure without reloading`, async () => {
    const fields = Object.fromEntries(['input', 'button', 'results', 'empty', 'hint', 'suggest']
      .map(suffix => ['search-' + suffix, element()]));
    const code = read('search.html').match(/<script>([\s\S]*?)<\/script>/)[1];
    let attempts = 0;
    vm.runInNewContext(code, {
      document: {
        addEventListener: (_, handler) => handler(),
        getElementById: id => fields[id],
        createElement: element,
        createTextNode: text => ({ textContent: text }),
      },
      fetch: async () => {
        attempts++;
        if (attempts === 1 && failure === 'network') throw new Error('offline');
        if (attempts === 1) return { ok: false, status: 503, json: async () => [] };
        return { ok: true, json: async () => [
          { title: 'Redis cache', content: 'Example', url: '/redis/', date: '2026-01-01' },
        ] };
      },
    });
    fields['search-input'].value = 'redis';
    const click = fields['search-button'].handlers.click;
    click();
    await flush();
    assert.match(fields['search-hint'].textContent, /失败/);
    click();
    await flush();
    assert.equal(attempts, 2);
    assert.equal(fields['search-results'].style.display, 'block');
    assert.equal(fields['search-results'].children[0].children[0].children[0].href, '/redis/');
  });
}

test('built asset URLs track final bytes under a base path', () => {
  const fs = require('node:fs');
  const { tmpdir } = require('node:os');
  const { spawnSync } = require('node:child_process');
  const { createHash } = require('node:crypto');
  const site = fs.mkdtempSync(path.join(tmpdir(), 'blog-assets-'));
  try {
    const asset = path.join(site, 'assets/css/style.css');
    const html = path.join(site, 'index.html');
    fs.mkdirSync(path.dirname(asset), { recursive: true });
    const template = '<link rel="stylesheet" href="/preview/assets/css/style.css?v=3.3.1">\n' +
      '<link rel="stylesheet" href="/assets/css/style.css?v=3.3.1">\n' +
      '<link rel="stylesheet" href="https://example.com/assets/css/style.css?v=3.3.1">';
    for (const bytes of ['body{color:red}', 'body{color:blue}']) {
      fs.writeFileSync(asset, bytes);
      fs.writeFileSync(html, template);
      const result = spawnSync(process.execPath, [
        path.join(__dirname, '../scripts/fingerprint-assets.cjs'), site,
      ], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
      assert.equal(fs.readFileSync(html, 'utf8'), template.replace(/href="\/(.*?)\?v=3\.3\.1/g, (_, url) => 'href="/' + url + '?v=' + hash));
    }
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
  }
});

test('sundial timeline keeps the selected record and empty periods consistent', () => {
  const dial = require('../../assets/js/sundial-model.js');
  assert.equal(dial.clock(885), '14:45');
  assert.equal(dial.at(885).kind, 'design');
  assert.equal(dial.at(720), null);
  assert.equal(dial.at(1200), null);
  for (const time of [480, 840, 1200]) {
    const a = dial.angle(time) * Math.PI / 180;
    assert.equal(dial.fromPoint(Math.cos(a), Math.sin(a)), time);
  }
});
