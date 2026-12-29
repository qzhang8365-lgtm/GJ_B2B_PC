'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {calibratedPC,hostEvidence}=require('../accept-ui.cjs');
const {collect,fields}=require('../ui-acceptance/measure.cjs');
const local=page=>pathToFileURL(path.resolve(__dirname,'../../preview',page,'index.html')).href;
test('PC 宿主只记录真实图形和遮罩，破坏后可检出',async()=>{
  const b=await chromium.launch();
  try{
    const p=await b.newPage({viewport:{width:1440,height:1000}});
    await p.goto(local('modal'));
    await p.waitForTimeout(400);
    const mask=await p.evaluate(hostEvidence,['mask']);
    assert.equal(mask.findings[0].level,'info',JSON.stringify(mask));
    await p.locator('#scrim').evaluate(e=>e.style.background='red');
    assert.equal((await p.evaluate(hostEvidence,['mask'])).findings[0].level,'fail');
    await p.goto(local('chart'));
    const chart=await p.evaluate(hostEvidence,['chart']);
    assert.deepEqual(chart.checks.hostedComponents,['chart'],JSON.stringify(chart.checks));
    await p.locator('#chart-line').evaluate(e=>e.hidden=true);
    assert.equal((await p.evaluate(hostEvidence,['chart'])).findings[0].level,'unverified');
  }finally{await b.close()}
});
test('PC 控制面板与业务对象隔离，正常间距、真实偏差、裁切、遮挡、按钮文字颜色分别判定',async()=>{
  const b=await chromium.launch();
  try{
    const {scanPC}=await import('../verify-page.mjs');
    const p=await b.newPage();
    await p.setContent(`<style>
      .control-grid,.gj-dropdown-item{display:flex;gap:10px;height:12px}
      .box{width:30px;height:30px;overflow:hidden}
      .box span{display:block;width:120px}
      .overlap div{position:absolute;width:40px;height:40px}
      .gj-icon{display:inline-block;color:red;width:14px;height:14px}
    </style><div class="control-grid"></div>
    <div class="gj-dropdown-item" id="correct"></div>
    <div class="gj-dropdown-item" id="wrong" style="gap:11px"></div>
    <div class="box"><span>内容溢出</span></div>
    <div class="overlap"><div></div><div></div></div>
    <a><span style="color:red">其他栏目</span><span class="gj-news-meta-item" style="color:blue"><i class="gj-news-meta-icon" style="display:inline-block;width:16px;height:16px"></i>作者</span></a>
    <button class="gj-btn" style="color:blue"><i class="gj-icon"></i>按钮</button>`);
    const snap=await p.evaluate(collect,{selectors:{},mapping:{},fields});
    snap.spec=Object.fromEntries(snap.items.filter(n=>n.cls.includes('gj-dropdown-item')).map(n=>[n.index,{columnGap:{value:'10px',source:'.gj-dropdown-item'}}]));
    const scan=async preview=>(await calibratedPC(p,scanPC,{subjects:preview?['dropdown']:undefined,preview,snapshot:snap})).findings;
    const r=await scan('preview/dropdown/index.html');
    assert.deepEqual(r.filter(i=>i.level==='fail'&&i.type==='spacing-off-ladder').map(i=>i.selector),['#wrong']);
    assert.ok(r.some(i=>i.type==='icon-text-color-mismatch'&&i.level==='fail'));
    assert.ok(!r.some(i=>i.type==='icon-text-color-diff-needs-check'));
    await p.locator('.gj-news-meta-icon').evaluate(e=>e.style.color='green');
    const business=await scan();
    assert.ok(business.some(i=>i.type==='icon-text-color-diff-needs-check'&&i.level==='review'));
    assert.ok(business.some(i=>i.type==='overflow'&&i.level==='fail'));
    assert.ok(business.some(i=>i.type==='sibling-overlap'&&i.level==='review'));
    assert.equal(business.filter(i=>i.type==='spacing-off-ladder'&&i.level==='fail').length,2);
  }finally{await b.close()}
});

test('六页控制区、Drawer 纵向表单与查询列表首列逐个核对',async()=>{
  const b=await chromium.launch();
  try{
    const p=await b.newPage({viewport:{width:1440,height:1000}});
    let controls=0;
    for(const id of ['toast','modal','notification','tooltip','skeleton','drawer']){
      await p.goto(local(id));
      const sizes=await p.locator('.check-row .gj-checkbox-label').evaluateAll(els=>els.map(n=>getComputedStyle(n).fontSize));
      assert.ok(sizes.length>0&&sizes.every(s=>s==='14px'),id);
      controls+=sizes.length;
    }
    assert.equal(controls,11);
    assert.deepEqual(await p.locator('.drawer-form .gj-form-item').evaluateAll(els=>els.map(n=>[
      getComputedStyle(n).rowGap,getComputedStyle(n.querySelector('.gj-form-label')).fontSize
    ])),Array(5).fill(['4px','14px']));
    await p.goto(pathToFileURL(path.resolve(__dirname,'../../preview/patterns/search-list.html')).href);
    const cells=await p.locator('.query-table tr > :first-child').evaluateAll(els=>els.map(n=>{
      const a=n.getBoundingClientRect(),x=n.querySelector('.gj-checkbox').getBoundingClientRect();
      return [getComputedStyle(n).paddingRight,a.width,x.left-a.left,a.right-x.right];
    }));
    assert.deepEqual(cells,Array(21).fill(['16px',48,16,16]));
  }finally{await b.close()}
});

test('圆形碰撞和反例严格限定，业务页同样的错配仍报告',async()=>{
  const b=await chromium.launch();
  try{
    const p=await b.newPage(),{scanPC}=await import('../verify-page.mjs');
    await p.setContent('<style>.cloud{position:relative}.bubble{position:absolute;width:80px;height:80px;border-radius:50%}.b{top:60px;left:60px}.inline-control{display:flex}.gj-btn{height:40px}.gj-field{height:32px}</style><div class="cloud"><div class="bubble"></div><div class="bubble b"></div></div><div class="combo-card wrong"><div class="combo-title">禁止</div><div class="inline-control"><button class="gj-btn">1</button><div class="gj-field">2</div></div></div>');
    const scan=async gallery=>scanPC(p,{enhanced:true,gallery});
    const preview=await scan('preview/input/index.html');
    assert.ok(preview.some(f=>f.reason?.includes('反例')));
    assert.ok(preview.some(f=>f.reason?.includes('圆心距')));
    await p.locator('.b').evaluate(el=>el.style.top='10px');
    const business=await scan();
    for(const type of ['sibling-overlap','row-control-height-mismatch'])assert.ok(business.some(f=>f.type===type&&!f.reason));
  }finally{await b.close()}
});
