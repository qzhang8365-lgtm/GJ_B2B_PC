const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fillIcons,catalog}=require('../lib/fill-icon.cjs');
const {readRegistry,markVariableKeys}=require('../lib/variable-key.cjs');
const reg=readRegistry();
const input='<html><head><meta charset="utf-8"></head><body><span class="gj-fill-icon" data-gj-fill="icf_file_document-2-fill" data-gj-size="20px" data-gj-ink="--ds-text-blue"></span></body></html>';
test('independent fill icons use local variable and registered glyph keys',()=>{
  const data=catalog(reg.platform);
  const all=[...data.glyphs.values()];
  assert.equal(all.length,142);
  assert.equal(new Set(all.map(g=>g.code)).size,all.length);
  for(const {key} of all) assert.match(key,/^[\da-f]{40}$/);
  const output=markVariableKeys(fillIcons(input,reg),reg);
  assert.deepEqual(output.issues,[]);
  assert.ok(output.html.includes(reg.tokens['--ds-text-blue'].key));
  assert.ok(output.html.includes('&#xF032;'));
  assert.ok(output.html.includes('override-colors:0 #2B73FF,1 #2B73FF'));
  assert.ok(output.html.includes('0172940663b8cbd9a11f6bc47f6649d675d5219a'));
  assert.equal(fillIcons(output.html,reg),output.html);
  assert.throws(()=>fillIcons(output.html.replace('F032;','F033;'),reg));
});
test('leave unrelated assets alone and reject unknown sources',()=>{
  const other='<html><head></head><body><script>'+input+'</script><svg fill="currentColor"></svg></body></html>';
  assert.equal(fillIcons(other,reg),other);
  assert.throws(()=>fillIcons(input.replace('--ds-text-blue','--unknown'),reg));
  assert.throws(()=>fillIcons(input.replace('document-2-fill','unregistered'),reg));
});
