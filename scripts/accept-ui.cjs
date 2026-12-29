'use strict';
const refs=require('./lib/references.cjs');
const {resolve,join} = require('node:path');
const root = resolve(__dirname,'..');
const referenceData = new Map();
function read(f) {
  if (!referenceData.has(f)) referenceData.set(f,refs.json(join(root,'references',f)));
  return referenceData.get(f);
}

function catalog() {
  const inventory = read('components/inventory.json').schemaRegistry.executionOrder;
  const previews = read('coverage.json').components;
  const components = inventory.map(row => {
    const id = row.path.split('/')[0];
    const schema = read('components/'+row.path);
    const preview = previews.find(p=>p.id===id)?.previewPage.path ??
      (id==='mask' ? previews.find(p=>p.id==='modal')?.previewPage.path : undefined);
    return {id, selectors:schema.htmlCoverage.roots.map(x=>'.'+x),
      preview:preview?.replace(/^\.\.\//,''), status:row.status};
  });
  const patterns = Object.keys(read('page-pattern-metadata.json').patterns)
    .map(id=>({id,preview:'preview/patterns/'+id+'.html'}));
  return {components,patterns};
}

// Prefer explicit component Token values where the variant is unambiguous.
function applyTokens(snapshot) {
  for(const node of snapshot.items){
    const prop=(component,field,name)=>{
      const source='tokens/components/'+component+'.tokens.json';
      const t=read(source).tokens[name];
      if(!t||!Number.isFinite(t.resolved??t.value))return;
      (snapshot.spec[node.index]??={})[field]={value:(t.resolved??t.value)+'px',source:source+'#'+name};
    };
    const has=c=>node.cls.includes(c);
    if(has('gj-tag'))prop('tag','height',has('gj-tag-small')?'size.small.height':'size.regular.height');
    if(has('gj-btn'))prop('button','height','size.'+(has('gj-btn-small')?'small':has('gj-btn-large')?'large':'medium')+'.height');
    if(has('gj-tab-active')){
      const parent=snapshot.items[node.parent];
      if(parent?.cls.includes('gj-tabs')&&!parent.cls.some(c=>/^gj-tabs-(card|pill|button|left)$/.test(c)))
        prop('tabs','::afterheight','highlight.indicator-height');
    }
  }
}

// The library previews may demonstrate a component inside a host or via local drawing.
// Keep the evidence separate from actual registry root matches.
function hostEvidence(subjects) {
  const checks={hostedComponents:[]}, findings=[];
  const shown=el=>el?.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
    el.getBoundingClientRect().width>0 && el.getBoundingClientRect().height>0;
  if(subjects.includes('mask')){
    const el=document.querySelector('.modal-stage > #scrim.demo-scrim.show');
    const selector='#scrim.demo-scrim.show';
    if(!shown(el)||!shown(el.querySelector('.gj-modal[role=dialog]'))){
      findings.push({level:'unverified',type:'mask-host',selector,detail:'未看到目标遮罩与 Modal'});
    }else{
      const cs=getComputedStyle(el), r=el.getBoundingClientRect(), p=el.parentElement.getBoundingClientRect();
      const expected='rgba(0, 0, 0, 0.45)';
      const full=['top','left','right','bottom'].every(k=>Math.abs(r[k]-p[k])<=1);
      const mask={position:cs.position,background:cs.backgroundColor,opacity:cs.opacity,full,
        pointerEvents:cs.pointerEvents,source:'references/components/modal/rules.md · Background/MK_45'};
      checks.mask=mask;
      checks.hostedComponents.push('mask');
      if(!full||cs.position!=='absolute'||cs.backgroundColor!==expected||cs.opacity!=='1'||cs.pointerEvents==='none')
        findings.push({type:'mask-host',level:'fail',selector,standard:expected,actual:cs.backgroundColor,
          source:mask.source,detail:'核对宿主铺满、绝对定位、黑色 45% 及遮挡能力 '+JSON.stringify(mask)});
      else findings.push({type:'mask-host',level:'info',selector,source:mask.source,
        detail:'宿主 Modal 的 MK_45 遮罩覆盖区域与颜色符合。未覆盖其他宿主、关闭行为或独立母版。'});
    }
  }
  if(subjects.includes('chart')){
    const selectors={
      line:'#chart-line svg path.line1',curve:'#chart-curve svg path.line1',bar:'#chart-bar svg .bar1',
      pie:'#chart-pie svg[data-chart=pie] path',donut:'#chart-pie svg[data-chart=ring] path',
      percentage:'#chart-percentage .percentage-bar > i',radar:'#radarInteractive polygon.radar-series',
      gauge:'#chart-gauge .gauge-value',progress:'#chart-progress .progress > i',
      'progress-ring':'#chart-progress-ring .ring-value','word-cloud':'#chart-wordcloud .bubble'
    };
    checks.chart=Object.entries(selectors).map(([type,selector])=>({type,selector,
      count:[...document.querySelectorAll(selector)].filter(shown).length}));
    const missing=checks.chart.filter(x=>!x.count).map(x=>x.type);
    if(!missing.length)checks.hostedComponents.push('chart');
    findings.push({type:'chart-host',level:missing.length?'unverified':'review',source:'references/components/chart/audit.md',
      detail:'本地绘图命中 '+(11-missing.length)+'/11 类。'+(missing.length?'未命中 '+missing.join(', '):'未验证整件根组件、数据几何及交互。')});
  }
  return {checks,findings};
}

async function calibratedPC(page,scanPC,{subjects,preview,snapshot}){
  const gallery=subjects && !preview?.includes('/patterns/') ? preview : null;
  const native=await scanPC(page,{enhanced:true,gallery});
  const nodes=new Map((snapshot?.items||[]).map(x=>[x.selector,x]));
  const result=await page.evaluate(hostEvidence,gallery?subjects:[]);
  const evidence=result.checks.calibrated=[];
  if(gallery==='preview/timeline/index.html'&&native.some(f=>f.reason?.includes('双箭头'))){
    const proof=await page.evaluate(async()=>{
      const next=document.querySelector('#dirHNext'),prev=document.querySelector('#dirHPrev'),track=document.querySelector('#dirHTrack');
      if(!next||!prev||!track||next.disabled||!prev.disabled)return;
      const points=[],measure=async()=>{
        await new Promise(ok=>requestAnimationFrame(ok));
        await Promise.allSettled(track.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));
        points.push(track.getBoundingClientRect().left);
      };
      await measure();next.click();await measure();prev.click();await measure();
      return {points,returned:prev.disabled&&points[1]<points[0]&&Math.abs(points[0]-points[2])<.1};
    });
    result.checks.timeline=proof;
    if(proof?.returned)for(const f of native)if(f.reason?.includes('双箭头')&&f.selector.includes('dirHViewport'))
      f.reason='水平时间轴双箭头实测往返 '+proof.points.join(' → ');
  }
  const review=new Set(['sibling-overlap','scrollable-needs-affordance-check','icon-text-color-diff-needs-check']);
  for(const f of native){
    const node=nodes.get(f.target), ref=snapshot?.spec[node?.index]?.[f.field];
    const strict=f.type==='icon-text-color-mismatch';
    let reason=f.reason;
    if(!strict && f.shell)reason='预览控制面板、图标名称或码位，不属于业务组件';
    if(gallery==='preview/drawer/index.html'&&node?.cls.includes('gj-drawer-content')&&snapshot.items[node.parent]?.cls.includes('is-closed')&&f.type==='scrollable-needs-affordance-check')
      reason='关闭态抽屉内容不参与默认视口滚动判定';
    if(f.type==='spacing-off-ladder'&&gallery&&node&&!node.component){
      // Document layout only. A component's own gap always goes through the independent comparison below.
      const layouts={
        toast:['state-label'],drawer:['anatomy-diagram','rule-pair'],steps:['interaction'],
        icons:['eyebrow','card-head'],tag:['radius-groups','radius-group','corner-samples'],
        breadcrumb:['anatomy-demo'],pagination:['state-card'],selector:['structure-flow','size-sample','state-sample'],
        search:['structure-flow'],'time-picker':['trigger-card','stage'],cascader:['flow'],
        'date-picker':['trigger-group'],'input-number':['sample','state-card','stage'],avatar:['style-item'],
        chart:['axis-field','radar-controls','indicator-stage','indicator-variant','percentage-demo']
      };
      if(layouts[gallery.split('/')[1]]?.some(c=>node.cls.includes(c)))
        reason='文档中独立示例、解剖图或参数面板之间的距离';
    }
    if(f.type==='spacing-off-ladder'){
      if(f.checkLabel&&f.field==='columnGap'){
        f.standard='8px';f.deltaSpec=(parseFloat(f.actual)-8)+'px';
        f.source='checkbox/rules.md · 方框与标签的间距';
        if(f.actual!=='8px')reason=undefined;
      }
      if(f.verticalForm && f.field==='rowGap'){
        f.standard='4px';
        f.source='references/components/form/rules.md · 纵向 Label 至控件';
        if(f.actual.endsWith('px'))f.deltaSpec=(parseFloat(f.actual)-4)+'px';
      }
      if(ref?.value===f.actual)reason='组件专属间距与共享样式一致 '+ref.source;
      // Chromium may omit expanded CSS shorthand values containing var() from CSSOM.
      if(node?.cls.includes('gj-cascader-item') && f.actual==='10px' &&
         snapshot.items[node.parent]?.cls.includes('gj-cascader-column'))
        reason='级联项 10px 符合 references/components/cascader/rules.md';
    }
    if(f.type==='icon-text-color-diff-needs-check'){
      const parent=snapshot?.items[node?.parent];
      const color=snapshot?.spec[parent?.index]?.color;
      if(f.semantic==='upload'&&color?.value===f.actual&&color.expression?.includes('dropzone'))
        reason='上传图标继承投放区对应状态色，正文单独取色';
      if(['current','info'].includes(f.semantic)&&f.actual==='rgb(43, 115, 255)')reason='信息图标或当前播放标记使用 Text/blue';
      if(f.semantic==='hint'&&f.actual==='rgb(141, 150, 163)')reason='指标提示图标为 Text/Tertiary，浮层文字独立';
      if(ref?.value===f.actual)reason='图标的独立语义色与共享组件样式一致 '+ref.source;
      if(f.avatar && f.actual==='rgb(255, 255, 255)')reason='头像占位图标的白色蒙版与共享样式一致';
      if(f.graphic)reason='彩色位图或包裹层的 color 不是实际图像颜色';
    }
    if(reason && !strict && !reason.includes('另验')){
      evidence.push({...f,reason});
      continue;
    }
    const docs=gallery && !f.selector?.includes('.gj-');
    result.findings.push({...f,selector:f.target||f.selector,area:docs?'preview-shell':'page',
      level:strict||f.checkLabel?'fail':docs||review.has(f.type)||reason?'review':'fail',
      detail:reason||f.detail});
  }
  for(const type of new Set(evidence.map(x=>x.type))){
    const items=evidence.filter(x=>x.type===type);
    result.findings.push({type,level:'info',detail:items.length+' 条已归因，见快照 native.checks.calibrated。'+[...new Set(items.map(x=>x.reason))].join(' / ')});
  }
  return result;
}

async function run(args) {
  const {scanPC} = await import('./verify-page.mjs');
  const constraints=require('./lib/ui-constraints.cjs');
  return require('./ui-acceptance/run.cjs').main(args,{
    root,platform:'pc',widths:[1440,1280],height:1000,dpr:1,catalog,
    applyTokens,constraints,sources:['references/generation-verification.md','references/page-patterns.md'],
    styles:['gj-b2b-tokens.css','gj-b2b-components.css'], rootCSS:'',
    checks:[['scripts/build-coverage.mjs','--check'],['scripts/validate-tokens.mjs']],
    scan(page,options){return calibratedPC(page,scanPC,options)}
  });
}
module.exports=Object.assign(run,{calibratedPC,hostEvidence});
if(require.main===module)run(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=2});
