'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const mobile=require(path.join(root,'package.json')).name.includes('mobile');
const cli=mobile?'scripts/verify-page.cjs':'scripts/verify-page.mjs';
const w=mobile?375:1440;
const cls=mobile?'gj-m-tag':'gj-tag';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gj-acceptance-'));
const prefix=mobile?'gj-b2b-mobile':'gj-b2b';
const css=['tokens','components'].map(n=>fs.readFileSync(path.join(root,'assets/styles',prefix+'-'+n+'.css'),'utf8')).join('\n');
const write=(name,text)=>{const f=path.join(dir,name);fs.writeFileSync(f,text);return f};
const html=(override='',copy='结果')=>'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+
  '*{box-sizing:border-box}html{font-size:min(calc(100vw / 3.75),120px)}#card{padding:12px}'+override+
  '</style><body><div id="card"><span id="tag" class="'+cls+'">'+copy+'</span></div>'+
  (mobile?'':'<div class="gj-tabs gj-tabs-highlight"><button id="tab" class="gj-tab gj-tab-active">选项</button></div>')+'</body>';
function exec(...args){
  const r=spawnSync(process.execPath,[cli,...args],{cwd:root,encoding:'utf8',timeout:45000,maxBuffer:8388608});
  assert.ok(r.stdout,r.stderr+String(r.error||''));
  return {code:r.status,json:JSON.parse(r.stdout)};
}
function run(plan){
  const r=exec('--plan',write('plan.json',JSON.stringify({widths:[w],out:dir,wait:80,timeout:1200,...plan})));
  const report=JSON.parse(fs.readFileSync(path.join(r.json.directory,'report.json')));
  assert(fs.existsSync(path.join(r.json.directory,'report.html')));
  return {...report,code:r.code};
}
test('目录动态覆盖所有组件和模式，原命令仍输出原报告',()=>{
  const {json}=exec('--catalog');
  const inv=require(path.join(root,'references/components/inventory.json'));
  assert.equal(json.components.length,(inv.components||inv.schemaRegistry.executionOrder).length);
  assert(json.components.every(x=>x.selectors.length));
  assert(json.patterns.length);
  const old=exec(write('legacy.html',html()),...mobile?['--widths',String(w),'--json']:['--width='+w]);
  assert(old.json.widths);
});
test('双页差值、字形与局部截图证据',()=>{
  const report=run({test:write('dev.html',html('#card{padding:0}#tag{height:20px;font-weight:400}#tab::after{height:3px}')),
    reference:write('design.html',html())});
  assert.equal(report.code,1);
  const r=report.runs[0];
  const by=(s,f)=>r.issues.find(i=>i.selector===s&&i.detail===f);
  assert.equal(by('#tag','height').deltaSpec,mobile?'-4px':'-2px');
  assert.equal(by('#tag','fontWeight').deltaDesign,'-200');
  assert.equal(by('#card','paddingLeft').deltaDesign,'-12px');
  if(!mobile)assert.equal(by('#tab','::afterheight').deltaDesign,'1px');
  const snap=JSON.parse(fs.readFileSync(path.join(dir,report.platform,report.runId,r.test.data)));
  assert(snap.items.find(x=>x.selector==='#tag').fonts.length);
  assert(fs.existsSync(path.join(dir,report.platform,report.runId,r.test.png)));
});
test('文案变化不判视觉缺陷，状态必须有到达证据，重复页面只测一次',()=>{
  const test=write('a.html',html('','变更后的中文内容'));
  const r=run({test,reference:write('b.html',html()),states:[
    {name:'hover',steps:[{op:'hover',selector:'#tag'}],proof:'#tag:hover'}],requiredStates:['unselected']});
  assert.deepEqual(r.runs.map(x=>x.status),['pass','pass','incomplete'],JSON.stringify(r.runs.map(x=>x.issues)).slice(0,700));
  assert.equal(r.code,2);
  assert.equal(run({test,reference:test}).summary.measured,1);
});
test('历史命中、仅重判、依赖失效、证据丢失、失败后及手动重测',()=>{
  const dep=write('dep.css','/* baseline */');
  const plan={test:write('cached.html',html()),dependencies:[dep],stable:true,map:{card:'#card'}};
  const first=run(plan);
  assert.equal(first.summary.pass,1,JSON.stringify(first.runs[0].issues));
  assert.equal(run(plan).summary.reused,1);
  assert.equal(run({...plan,expected:{card:{paddingLeft:'12px'}}}).summary.rejudged,1);
  fs.writeFileSync(dep,'/* changed */');
  const changed=run(plan);
  assert.equal(changed.summary.measured,1);
  assert(changed.runs[0].test.changed.includes(dep));
  fs.writeFileSync(path.join(dir,changed.platform,changed.runId,changed.runs[0].test.png),'missing');
  assert.equal(run(plan).summary.measured,1);
  assert.equal(run({...plan,expected:{card:{paddingLeft:'0px'}}}).summary.fail,1);
  assert.equal(run(plan).summary.measured,1);
  assert.equal(run({...plan,force:true}).summary.measured,1);
});

test('增量与强制重测结果一致，修复关联实际复验，缩放不改变 CSS 高度',()=>{
  const test=write('repair.html',html('#card{transform:scale(.98)}#tag{height:20px}'));
  const other=write('unchanged.html',html());
  const plan={task:'repair',stable:true,pages:[{test},{test:other}]};
  const first=run(plan);
  assert.equal(first.summary.fail,1);
  const incremental=run(plan);
  assert.equal(incremental.summary.reused,1);
  assert.equal(incremental.summary.measured,1);
  assert.ok(incremental.runs[0].changes.persisting.length);
  const full=run({...plan,force:true});
  assert.deepEqual(incremental.runs.map(r=>r.issues),full.runs.map(r=>r.issues));
  write('repair.html',html('#card{transform:scale(.98)}'));
  const fixed=run(plan);
  assert.equal(fixed.summary.pass,2);
  assert.ok(fixed.runs[0].changes.resolved.some(i=>i.detail==='height'));
});

test('同源内嵌画幅读取实际字体，双页采用各自的显式映射',()=>{
  write('frame.html',html());
  const test=write('frame-host.html','<!doctype html><iframe id="phone" src="frame.html" width="'+w+'" height="812"></iframe>');
  const r=run({test,reference:test,frame:'#phone',map:{example:{test:'#tag',reference:'#card'}}});
  assert.equal(r.summary.measured,2);
  const snap=JSON.parse(fs.readFileSync(path.join(dir,r.platform,r.runId,r.runs[0].test.data)));
  assert.ok(snap.items.find(i=>i.key==='@example').fonts?.length);
  assert.equal(snap.canvas[0],w);
});

function calibrationFixture(markup,override=''){
  return '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+
    '*{box-sizing:border-box}html{font-size:100px}'+override+'</style><body>'+markup+'</body>';
}
function compareCalibration(name,markup,override){
  const good=write(name+'-good.html',calibrationFixture(markup));
  const bad=write(name+'-bad.html',calibrationFixture(markup,override));
  const result=run({pages:[{test:good},{test:bad}]});
  for(const r of result.runs)assert.ok(r.test,JSON.stringify(r.issues).slice(0,600));
  const props=result.runs.map(r=>r.issues.filter(i=>i.type==='property'));
  assert.deepEqual(props[0].map(i=>[i.selector,i.detail,i.standard,i.actual]),[]);
  return (id,field)=>assert.ok(props[1].some(i=>i.level==='fail'&&i.selector==='#'+id&&i.detail===field),
    id+' '+field+' '+JSON.stringify(props[1].map(i=>[i.selector,i.detail,i.actual])));
}

test('保留变体、原生控件和不可见子项，错误覆盖仍报差异',()=>{
  if(mobile){
    const fails=compareCalibration('variants',
      '<div class="gj-m-tabbar" data-content="text"><button class="gj-m-tabbar-item"><span id="textTab" class="gj-m-tabbar-label">工作</span></button></div>'+
      '<div id="notice" class="gj-m-notice" data-tone="alert">提示</div>',
      '#textTab{font-size:10px}#notice{color:blue}');
    fails('textTab','fontSize');fails('notice','color');
  }else{
    const fails=compareCalibration('variants',
      '<label id="disabledSwitch" class="gj-switch"><input type="checkbox" disabled>文字</label>'+
      '<div id="videoBar" class="gj-video-progress" data-gj-video-progress></div>'+
      '<div class="gj-search"><img class="gj-search-icon" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E"></div>',
      '#disabledSwitch{color:black}#videoBar{height:36px}');
    fails('disabledSwitch','color');fails('videoBar','height');
  }
});
test('自适应或最小值按约束检查，保留 1px 偏差',()=>{
  if(mobile){
    const fails=compareCalibration('dynamic',
      '<div id="axes" class="gj-m-chart-axes" style="--gj-m-chart-h:1.4rem">图表</div>'+
      '<div class="gj-m-ai-wave"><i class="is-on" id="wave" style="--h:8px"></i></div>'+
      '<div class="gj-m-image-upload-grid"><button class="gj-m-image-upload" id="upload">上传</button></div>',
      '#axes{height:139px}#wave{--h:13px!important}#upload{height:10px}');
    fails('axes','height');fails('wave','height');fails('upload','height');
  }else{
    const fails=compareCalibration('dynamic',
      '<div id="checks" class="gj-checkbox-group" style="gap:16px 24px">选项</div>'+
      '<div class="gj-carousel" style="height:240px"><div class="gj-carousel-track"><div class="gj-carousel-slide" id="slide">内容</div></div></div>',
      '#checks{column-gap:15px!important}#slide{height:239px}');
    fails('checks','columnGap');fails('slide','height');
  }
});

test('块级与行内代码分开判定，局部扫描保留外层结构',{skip:!mobile},()=>{
  const content='<article class="gj-m-markdown"><pre><code id="block">const x = 1</code></pre><p><code id="inline">x</code></p></article>';
  const fails=compareCalibration('markdown',content,'#inline{padding-left:0}');
  fails('inline','paddingLeft');
  const result=run({test:write('scoped.html',calibrationFixture(content,'#inline{padding-left:0}')),scope:'#inline'});
  assert.ok(result.runs[0].issues.some(i=>i.type==='property'&&i.selector==='#inline'&&i.detail==='paddingLeft'));
});

test('摘要与完整报告同判，离线按序号回查，失败和未完成保留退出码',()=>{
  const target=write('compact-page.html',html());
  const broken=write('compact-fail.html',html('#card{padding:0}'));
  for(const [code,extra] of [[0,{}],[1,{test:broken}],[2,{requiredStates:['not-reached']}]]) {
    const file=write('compact-plan.json',JSON.stringify({test:target,reference:target,
      widths:[w],out:dir,wait:80,timeout:1200,...extra}));
    const {json:view,code:actual}=exec('--plan',file,'--summary');
    assert.equal(actual,code);
    const report=JSON.parse(fs.readFileSync(path.join(view.directory,'report.json')));
    assert.deepEqual(view.summary,report.summary);
    assert.deepEqual(view.issues,report.coverage.issues);
    assert.deepEqual(view.exceptions.map(x=>x.case),report.runs.flatMap((r,i)=>
      r.status!=='pass'||r.changes.resolved.length||r.changes.unconfirmed.length?[i]:[]));
    const read=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'report.cjs'),view.directory,...args],{encoding:'utf8'});
    assert.deepEqual(JSON.parse(read().stdout),view);
    const index=report.runs.length-1;
    const row=JSON.parse(read('--case',String(index)).stdout).cases[0];
    assert.deepEqual(row,{case:index,...report.runs[index]});
    assert.equal(read('--case','99999').status,2);
  }
});
