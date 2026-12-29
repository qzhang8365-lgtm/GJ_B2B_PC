'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {readRegistry,resolveBindings,markVariableKeys,auditRenderedBindings}=require('../lib/variable-key.cjs');
const r=readRegistry(),mobile=r.platform==='mobile',pad=mobile?'--space-12':'--ds-space-4',radius=mobile?'--Radius-MD':'--ds-radius-md';
test('registry has platform-specific complete COLOR/FLOAT keys',()=>{assert.equal(Object.keys(r.tokens).length,mobile?267:265);assert.equal(Object.values(r.tokens).filter(v=>v.type==='COLOR').length,242);assert.equal(r.tokens[pad].type,'FLOAT');});
test('explicit per-property key payload and idempotence, no automatic literal matching',()=>{
 const request={'background-color':'--ds-background-container','padding-top':pad,'::after.background-color':'--ds-text-blue','background-image.stop[0]':'--ds-text-primary'};
 const t='<div data-gj-variable-tokens=\''+JSON.stringify(request)+'\'></div>',m=markVariableKeys(t,r);
 assert.deepEqual(m.issues,[]);assert.ok(m.html.includes(r.tokens[pad].key));assert.equal(markVariableKeys(m.html,r).html,m.html);
 assert.equal(markVariableKeys('<div style="padding:12px"></div>',r).html,'<div style="padding:12px"></div>');
 assert.equal(markVariableKeys('<script>const x='+JSON.stringify(t)+'</script>',r).html,'<script>const x='+JSON.stringify(t)+'</script>');
 assert.throws(()=>resolveBindings({'background-color':pad},r),/incompatible/);assert.throws(()=>resolveBindings({'font-size':'--missing'},r),/incompatible/);
 assert.equal(markVariableKeys(m.html.replace(r.tokens[pad].key,'0'.repeat(40)),r).issues.length,1);
});
test('actual browser values: responsive rem, pseudo and gradient, intentional mismatch',async()=>{
 const {chromium}=require('playwright'),b=await chromium.launch();
 try{const p=await b.newPage({viewport:{width:mobile?420:1440,height:600}});
 const tokenCss=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../assets/styles',mobile?'gj-b2b-mobile-tokens.css':'gj-b2b-tokens.css'),'utf8');
 const html='<html><style>'+tokenCss+':root{font-size:'+(mobile?112:16)+'px}.box{padding-top:var('+pad+');border-radius:var('+radius+');background-color:var(--ds-background-container);background-image:linear-gradient(to right,var(--ds-text-primary),var(--ds-text-blue));position:relative}.box::after{content:"";position:absolute;width:3px;height:2px;background-color:var(--ds-text-blue)}.wrong{color:red}</style><body><div id="box" class="box" data-gj-variable-tokens=\''+JSON.stringify({'padding-top':pad,'border-radius':radius,'background-color':'--ds-background-container','background-image.stop[0]':'--ds-text-primary','background-image.stop[1]':'--ds-text-blue','::after.background-color':'--ds-text-blue'})+'\'>测试</div><p id="wrong" class="wrong" data-gj-variable-tokens=\'{"color":"--ds-text-primary"}\'>X</p></body></html>';
 const r0=markVariableKeys(html,r);assert.deepEqual(r0.issues,[]);await p.setContent(r0.html);
 const result=await auditRenderedBindings(p,r);
 assert.equal(result.rows.filter(x=>x.name==='box').length,6);
 assert.ok(result.rows.filter(x=>x.name==='box').every(x=>x.status==='value-matched'),JSON.stringify(result.rows));
 assert.equal(result.rows.find(x=>x.name==='wrong').status,'value-mismatch');
 }finally{await b.close()}
});
