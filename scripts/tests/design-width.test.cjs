const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const script = path.resolve(__dirname, '../embed-icons.cjs');
const [platform, fallback] = ['pc', 1440];
test('设计画幅独立于浏览器 viewport', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'gj-width-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const file = path.join(dir, 'page.html');
  const read = () => fs.readFileSync(file, 'utf8');
  function run(status, ...args) {
    const r = spawnSync(process.execPath, [script, file, ...args], {encoding:'utf8'});
    assert.equal(r.status, status, r.stderr + r.stdout);
  }
  for (const [attrs, viewport, manifest, expected] of [
    ['', 'device-width', '', fallback],
    ['', '1024', '', 1024],
    ['', 'device-width', '<script type="application/canvas-manifest">{"page":{"viewport":{"width":1600}}}</script>', 1600],
    [' data-gj-width="390"', 'device-width', '', 390]
  ]) {
    const meta = '<meta name="viewport" content="width='+viewport+', initial-scale=1">';
    fs.writeFileSync(file, '<!doctype html><html'+attrs+'><head>'+meta+'</head><body>'+manifest+'</body></html>');
    run(1, '--check');
    run(0);
    const html = read();
    assert.ok(html.includes(meta));
    assert.ok(html.includes('data-gj-platform="'+platform+'"'));
    assert.ok(html.includes('data-gj-width="'+expected+'"'));
    run(0, '--check', '--design-width='+expected);
    run(1, '--check', '--design-width=888');
    run(0);
    assert.equal(read(), html);
  }
  run(0, '--design-width=888');
  run(0, '--check', '--design-width=888');
  const before = read();
  run(1, '--design-width=0');
  assert.equal(read(), before);
});
