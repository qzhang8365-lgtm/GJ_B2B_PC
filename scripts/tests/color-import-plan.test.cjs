const test=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {prepareStaticColorPlan}=require('../lib/color-source.cjs');
test('explicit pseudo-element color plan preserves exact pixels and rolls back a different color',async()=>{
 const browser=await chromium.launch();
 try {
 const page=await browser.newPage({offline:true,viewport:{width:320,height:180}});
 const html='<html><head><style>:root{--brand:#2b73ff;--bad:#f00}.tab{position:relative;width:60px;height:32px}.tab::after{content:"";position:absolute;bottom:0;left:0;right:0;height:2px;background-color:var(--brand)}</style></head><body><div class="tab">Tab</div></body></html>';
 const recipe={parts:[{selector:'.tab',pseudo:'::after',className:'gj-import-indicator',count:1,declarations:'position:absolute;bottom:0;left:0;right:0;height:2px;background-color:var(--brand)'}]};
 await page.setContent(html);
 assert.deepEqual(await prepareStaticColorPlan(page,recipe),{pixelIdentical:true,materialized:1});
 assert.equal(await page.locator('.gj-import-indicator').count(),1);
 const serialized=await page.content();assert.match(serialized,/background-color:var\(--brand\)/);
 await page.setContent(html);
 await assert.rejects(prepareStaticColorPlan(page,{parts:[{...recipe.parts[0],declarations:recipe.parts[0].declarations.replace('--brand','--bad')}]}),/changes rendered pixels/);
 assert.equal(await page.locator('[data-gj-import-color-part]').count(),0);
 assert.equal(await page.locator('[data-gj-import-color-plan]').count(),0);
 await assert.rejects(prepareStaticColorPlan(page,{parts:[{...recipe.parts[0],count:2}]}),/Unexpected match count/);
 }finally{await browser.close()}
});
