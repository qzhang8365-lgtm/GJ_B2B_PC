const test = require('node:test');
const assert = require('node:assert/strict');
const {normalizeHTML, normalizeCSS} = require('../lib/color-source.cjs');
const audit = require('../audit-colors.cjs');
test('保留方向、优先级、变量和原始布局', () => {
  const source = '.a::after{border:1px solid var(--a);border-left:2px dashed var(--b,var(--a)) !important;gap:6px;outline:1px dotted var(--c)}';
  const css = normalizeCSS(source);
  assert.ok(css.includes(';border-color:var(--a);'));
  assert.ok(css.includes(';border-left-color:var(--b,var(--a))!important;gap:6px;'));
  assert.ok(css.includes(';outline-color:var(--c)}'));
  assert.equal(normalizeCSS(css), css);
});
test('不改文字、脚本、混色、渐变、阴影、注释、数据 URL 和无来源值', () => {
  const literal='border:1px solid var(--x)';
  const same='<script>let a=\'<style>.a{'+literal+'}</style>\'</script><textarea>'+literal+'</textarea><style>/* '+literal+' */.a{background:url("data:;'+literal+'");box-shadow:0 0 1px var(--x);border:1px solid #fff;background-image:linear-gradient(var(--x),var(--y));border-top:1px solid color-mix(in srgb,var(--x),white)}</style>';
  assert.equal(normalizeHTML(same),same);
  const el='<p style="'+literal+'">ok</p>';
  assert.equal(normalizeHTML(el),'<p style="'+literal+';border-color:var(--x)">ok</p>');
});
test('区分同值未绑定记录、已提取引用与缺失 Key', () => {
  const c=[1,1,1,1];
  const ir=audit({tokens:['--x'],root:{fills:[{c,token:'--x'},{c}]}});
  assert.equal(ir.referenced,1);
  assert.equal(ir.review.length,1);
  const mobile=audit({layers:[{bindings:{color:{tokens:['color:a']}}}],tokens:{}});
  assert.deepEqual(mobile.review[0].missing,['color:a']);
});
