'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {writeStyles,collectStyles}=require('../lib/figma-style.cjs');
const key='a'.repeat(40), root='<div data-figma-key="'+key+'"';
const read=html=>[...html.matchAll(/ data-figma-style-overrides='([^']+)'/g)].map(m=>JSON.parse(m[1].replaceAll('&#39;',"'").replaceAll('&amp;','&')));
test('只标记有依据的覆盖，保留显式清零、可变值、内容命令及脚本原文',()=>{
  const script='<script>const s=\''+root+' style="color:red"></div>\'</script>';
  const raw=script+root+' data-figma-overrides=\'{"text:title":"标题"}\' style="padding:0;gap:var(--g, 8px);border:none;box-shadow:none;color:transparent;--x:\'a;b\';opacity:0"></div>';
  const html=writeStyles(raw,'pc'), [item]=read(html);
  assert.equal(read(html).length,1);
  assert.deepEqual(item,{v:1,target:'@self',read:['border','box-shadow','color','gap','opacity','padding'],
    inline:{padding:'0',gap:'var(--g, 8px)',border:'none','box-shadow':'none',color:'transparent',opacity:'0'}});
  assert.equal(html.replace(/ data-figma-style-overrides='[^']*'/g,''),raw);
  assert.equal(writeStyles(html,'pc'),html);
  assert.equal(read(writeStyles(html.replace(/ style="[^"]*"/,'').replace(/ style="[^"]*"/,''),'pc')).length,0);
  for(const x of [root+'>默认</div>',root+' style="background-image:url(a.png)"></div>','<div data-figma-compose="x" style="gap:8px"></div>'])
    assert.equal(writeStyles(x,'mobile'),x);
});
test('子图层必须有父实例和唯一地址，未知字段和版本不可静默丢弃',()=>{
  const child='<span data-gj-style-target="I12:34;56:78" data-gj-style-fields="font-weight color">内容</span>';
  assert.equal(read(writeStyles(root+'>'+child+'</div>','pc'))[0].target,'I12:34;56:78');
  for(const bad of [child,root+'>'+child+child+'</div>',root+' data-gj-style-target="1:2">',root+' data-gj-style-fields="colour">',root+' data-figma-style-overrides=\'{"v":2}\'>'])
    assert.throws(()=>writeStyles(bad,'pc'));
});
test('两端按实际 CSS 取值，保留变量来源，无样式改动时不覆盖母版',async t=>{
  const b=await require('playwright').chromium.launch();t.after(()=>b.close());
  for(const platform of ['pc','mobile']){
    const p=await b.newPage({javaScriptEnabled:false,offline:true,viewport:{width:platform==='pc'?1440:375,height:812}});
    const source='<style>.override{padding:0 12px;gap:6px!important;border:none}</style>'+
      root+' class="override gj-m-navbar" style="gap:10px" data-gj-style-fields="padding" data-figma-variables=\'{"color":{"token":"--example"}}\'>'+
      '<span style="color:transparent" data-gj-style-target="12:34">标题</span></div>';
    await p.setContent(writeStyles(source,platform));
    const [a,c]=await p.evaluate(collectStyles);
    assert.equal(a.fields['padding-left'],'12px');assert.equal(a.fields['padding-top'],'0px');
    assert.equal(a.fields['row-gap'],'6px');assert.equal(a.variables.color.token,'--example');
    assert.equal(a.fields['border-bottom-style'],platform==='mobile'?'none':undefined);
    assert.equal(a.fields['border-bottom-width'],platform==='mobile'?'0px':undefined);
    assert.equal(c.key,key);assert.equal(c.target,'12:34');assert.equal(c.fields.color,'rgba(0, 0, 0, 0)');
    await p.close();
  }
});

test('自动检测类覆盖，按画幅和级联核对，复跑清除旧值，不改原页面',async t=>{
  const {withClassStyles,closeStyles}=require('../lib/class-styles.cjs');
  const fs=require('node:fs'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'gj-auto-'));
  t.after(async()=>{await closeStyles();fs.rmSync(dir,{recursive:true,force:true});});
  const platform=fs.existsSync(path.join(__dirname,'../../assets/styles/gj-b2b-components.css'))?'pc':'mobile';
  const file=path.join(dir,'页面.html');
  fs.writeFileSync(path.join(dir,'custom.css'),'.dark{--ink:rgb(255,0,0)} .dark .compact{color:var(--ink);padding:0 12px!important;gap:6px;border:none}.compact{padding:0 8px}@media (min-width:600px){.compact{border-radius:10px}}');
  const source='<html data-gj-width="375"><head><link rel="stylesheet" href="custom.css">'+
    '<style>button{gap:3px!important;padding:8px} .unused{background:black}.detail{font-weight:700}</style></head>'+
    '<body class="dark"><button class="compact" data-figma-key="'+key+'"><span class="detail" data-gj-style-target="12:34">字</span></button>'+
    '<button data-figma-key="'+key+'">原样</button><script>document.body.innerHTML=""</script></body></html>';
  const small=await withClassStyles(source,platform,file);
  const [button,inner]=read(small);
  assert.equal(read(small).length,2);
  assert.ok(button.css.includes('color')&&button.css.includes('padding-top')&&button.css.includes('border-bottom-style'));
  assert.ok(!button.css.some(x=>/gap|radius|height|width$/.test(x)&&!x.startsWith('border-')));
  assert.ok(!button.css.some(x=>x.endsWith('radius')));
  assert.equal(inner.target,'12:34');assert.ok(inner.css.includes('font-weight'));
  assert.equal(small.replace(/ data-figma-style-overrides='[^']*'/g,''),source);
  assert.equal(await withClassStyles(small,platform,file),small);
  const large=await withClassStyles(small.replace('375','1440'),platform,file);
  assert.ok(read(large)[0].css.includes('border-top-right-radius'));
  const reset=await withClassStyles(large.replace('class="compact"','class="plain"'),platform,file);
  assert.equal(read(reset).length,1);assert.equal(read(reset)[0].target,'12:34');
  await assert.rejects(withClassStyles(source.replace('custom.css','missing.css'),platform,file),/missing\.css/);
});
test('基础组件 CSS 拼接业务类后仅记录业务差异',async t=>{
  const {withClassStyles,closeStyles}=require('../lib/class-styles.cjs');
  t.after(closeStyles);
  const fs=require('node:fs'),path=require('node:path');
  const platform=fs.existsSync(path.join(__dirname,'../../assets/styles/gj-b2b-components.css'))?'pc':'mobile';
  const prefix=platform==='mobile'?'gj-b2b-mobile-':'gj-b2b-';
  const lib=['tokens','components'].map(n=>fs.readFileSync(path.join(__dirname,'../../assets/styles/'+prefix+n+'.css'),'utf8')).join('\n');
  const cls=platform==='mobile'?'gj-m-button gj-m-button-primary gj-m-button-large':'gj-btn gj-btn-primary';
  const source='<style>'+lib+'.biz .special {opacity:0.57!important}</style><div class="biz"><button class="'+cls+' special" data-figma-key="'+key+'">改</button><button class="'+cls+'" data-figma-key="'+key+'">原</button></div>';
  const html=await withClassStyles(source,platform,__filename);
  assert.deepEqual(read(html),[{v:1,target:'@self',read:['opacity'],css:['opacity']}]);
});
