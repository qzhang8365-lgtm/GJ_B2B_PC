'use strict';
const refs=require('../lib/references.cjs');
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {history,hash,save}=require('./history.cjs');
const {capture,remote}=require('./browser.cjs');
const {compare}=require('./compare.cjs');
const {render,summaryView}=require('./report.cjs');

function parse(args){
  const options={},pos=[];
  for(let i=0;i<args.length;i++){
    if(!args[i].startsWith('--')){pos.push(args[i]);continue}
    const [k,v]=args[i].slice(2).split(/=(.*)/s);
    if(['catalog','library','file','generated','force','json','http','stable','summary'].includes(k))options[k]=true;
    else if(['plan','task','reference','width','widths','out','container','shots','only'].includes(k)){
      options[k]=v||args[++i];if(!options[k])throw Error('缺失参数 '+k);
    }else throw Error('未知参数 '+k);
  }
  if(pos.length>1)throw Error('多个页面请使用 --plan');
  if(pos.length)options.test=pos[0];
  if(options.widths||options.width)options.widths=(options.widths||options.width).split(',').map(Number);
  if(options.http)options.file=false;
  return options;
}

function libraryPages(adapter,catalog,gaps){
  const pages=new Map();
  for(const row of [...catalog.components,...catalog.patterns]){
    if(!row.preview){gaps.push(row.id+' 无独立预览，检查宿主覆盖');continue}
    const test=path.resolve(adapter.root,row.preview.split('#')[0]);
    if(!refs.existsSync(test)){gaps.push('缺少预览 '+row.preview);continue}
    if(!pages.has(test))pages.set(test,{id:row.preview.split('#')[0],test,subjects:[],file:false});
    const entry=pages.get(test);
    entry.subjects.push(row.id);
    if(row.previewState)(entry.previewStates??=[]).push({...row.previewState,subject:row.id});
  }
  return [...pages.values()];
}
function staticChecks(adapter,catalog){
  const jobs=adapter.checks.map(args=>{
    const result=spawnSync(process.execPath,args,{cwd:adapter.root,encoding:'utf8',maxBuffer:32*1024*1024});
    return {command:args.join(' '),passed:result.status===0,log:(result.stdout+result.stderr).slice(-4000)};
  });
  const missing=[];
  for(const row of catalog.components){
    const file=path.join(adapter.root,'references/components',row.id,'schema.json');
    try{refs.json(file)}catch{missing.push(file)}
  }
  jobs.push({command:'component schemas',passed:!missing.length,missing});
  return jobs;
}
function evidenceSummary(report){
  const components=new Set(),hosts=new Set(),pairs={matched:0,unmatched:0},cases={};
  const issues={fail:0,unverified:0,review:0,info:0};
  for(const r of report.runs){
    for(const c of r.test?.components||[])components.add(c);
    for(const id of r.test?.hostedComponents||[])hosts.add(id);
    const name=r.id+' / '+r.width+' / '+r.state;
    if(r.counts)for(const key of Object.keys(pairs))pairs[key]+=r.counts[key];
    cases[name]=r.status;
    for(const i of r.issues)issues[i.level]++;
  }
  return {components:[...components],hostedComponents:[...hosts],registrySize:report.catalog.components.length,pairs,issues,cases,
    scope:'仅含申报场景。组件命中不代表所有变体、语义 Token 及规则已验证。'};
}

const modes=['consult','quick','repair','delivery','review','release'];
function dependencies(adapter,ids,extra){
  const names=['references/components/inventory.json',
    adapter.platform==='pc'?'references/page-pattern-metadata.json':'references/patterns/page-pattern-metadata.json',
    ...adapter.sources,
    ...adapter.styles.map(n=>'assets/styles/'+n)];
  for(const id of ids)names.push(...['schema.json','mapping.json','rules.md'].map(f=>'references/components/'+id+'/'+f),
    'references/tokens/components/'+id+'.tokens.json');
  return [...names.map(f=>path.join(adapter.root,f)),...extra.map(f=>path.resolve(f))];
}

// Track findings independently of the evidence cache. A missing comparison is never a fix.
function track(log,config,run){
  const key='case:'+log.key({id:run.id,project:config.project||process.cwd(),role:config.role,
    test:config.test,reference:config.reference,scope:run.scope,referenceScope:config.referenceScope,
    width:run.width,height:config.height,dpr:config.dpr,theme:config.theme,container:config.container,
    scene:config.scene,state:run.state,frame:config.frame,testFrame:config.testFrame,referenceFrame:config.referenceFrame});
  const previous=log.latest[key];
  const recalibrated=previous&&previous.engine!==log.environment.engine;
  const open={};
  for(const f of run.issues.filter(i=>i.level==='fail')){
    const id=hash([f.side,f.type,f.selector,f.detail,...(f.frame==null?[]:[f.frame,f.sample])]).slice(0,20);
    f.issueId=id;
    open[id]={selector:f.selector,type:f.type,detail:f.detail};
  }
  const pending=run.issues.some(i=>i.level==='unverified'||i.level==='review');
  const changes={previous:previous?.runId,added:[],persisting:[],resolved:[],unconfirmed:[]};
  for(const id of Object.keys(open))changes[previous?.open[id]?'persisting':'added'].push(id);
  for(const [id,issue] of Object.entries(previous?.open||{})){
    if(open[id])continue;
    const verified=!recalibrated&&!pending&&issue.type==='property'&&issue.selector&&run.checked?.has(issue.selector+'|'+issue.detail);
    changes[verified?'resolved':'unconfirmed'].push({id,...issue});
    if(!verified)open[id]=issue;
  }
  delete run.checked;
  log.latest[key]={runId:log.runId,open,engine:log.environment.engine};
  if(recalibrated)changes.ruleChange=true;
  run.changes=changes;
}

async function main(args,adapter){
  const cli=parse(args);
  const plan=cli.plan?JSON.parse(fs.readFileSync(cli.plan,'utf8')):{};
  const opts={...plan,...cli};
  const task=opts.task||(opts.library?'quick':opts.reference?'review':'delivery');
  if(task==='release'&&opts.only)throw Error('发布验收不允许 --only 缩小必测清单');
  if(!modes.includes(task))throw Error('任务类型 '+modes.join(', '));
  if(task==='consult'){console.log('咨询任务不启动验收');return}
  const catalog=adapter.catalog();
  if(opts.catalog){console.log(JSON.stringify(catalog,null,2));return}
  const gaps=[];
  const checks=task==='release'?staticChecks(adapter,catalog):[];
  let pages=opts.pages||[{}];
  if(opts.library||task==='release')pages=[...libraryPages(adapter,catalog,gaps),...(opts.pages|| (opts.test?[{}]:[]))];
  if(opts.only){
    pages=pages.filter(p=>[p.id,...p.subjects||[]].includes(opts.only));
    if(pages.length)gaps.length=0;
  }
  if(!pages.length)throw Error('无匹配页面');
  const selectorMap={};
  for(const c of catalog.components)for(const sel of c.selectors)selectorMap[sel.slice(1)]=c.id;
  const browserLib=require('playwright').chromium;
  const log=history(adapter,opts.out||opts.shots,browserLib.executablePath());
  const report={platform:adapter.platform,task,runId:log.runId,environment:log.environment,
    skillVersion:require(path.join(adapter.root,'package.json')).version,catalog,checks,gaps,runs:[]};
  const counts={measured:0,reused:0,rejudged:0,unavailable:0};
  let browser;
  const memo=new Map();
  try{
    for(const page of pages){
      const config={height:adapter.height,dpr:adapter.dpr,widths:adapter.widths,file:adapter.platform==='pc',
        theme:'light',locale:'zh-CN',container:'h5',...opts,...page};
      const id=config.id||config.test?.split('/').pop()?.split('?')[0]||'page';
      if(config.generated&&task==='quick'&&adapter.platform==='mobile')config.skipPickers=false;
      if(config.scroll===undefined)config.scroll=task==='delivery'||task==='review';
      if(config.only&&config.library&&task!=='release')config.stable=Boolean(opts.stable);
      if(!config.test||task==='review'&&!config.reference)throw Error('提供被测页面，双页走查还需 --reference');
      const states=[{name:'default'},...(page.previewStates||[]),...(config.states||[])];
      if(config.requiredStates&&!Array.isArray(config.requiredStates))throw Error('requiredStates 应为状态名称数组');
      if(!config.widths.length||!config.widths.every(w=>Number.isInteger(w)&&w>0))throw Error('画幅无效');
      if(states.some(s=>!s.name)||new Set(states.map(s=>s.name)).size!==states.length)throw Error('状态需有唯一名称');
      for(const name of config.requiredStates||[])if(!states.some(s=>s.name===name))states.push({name});
      for(const width of new Set(config.widths))for(const state of states){
        const run={id,state:state.name,width,issues:[],subjects:config.subjects,
          scope:config.testScope||config.scope||'document',proof:{test:state.testProof||state.proof,reference:state.referenceProof||state.proof}};
        const snapshots={},records=[];
        if(page.previewStates)run.subjects=page.subjects.filter(s=>state.subject===s||
          (!state.subject&&!page.previewStates.some(p=>p.subject===s)));
        for(const side of config.reference?['reference','test']:['test']){
          const target=config[side], identity={project:config.project||process.cwd(),id,target,side,
            role:config.role,width,state:state.name,scope:config[side+'Scope']||config.scope};
          const key=log.key(identity);
          const conditions={height:config.height,dpr:config.dpr,theme:config.theme,container:config.container,
            locale:config.locale,frame:config[side+'Frame']||config.frame,file:config.file,ready:config.ready,
            state,actions:state[side]??state.steps,proof:state[side+'Proof']||state.proof,generated:config.generated,map:config.map,wait:config.wait,mask:config.mask,
            dependencies:config.dependencies,scroll:config.scroll,subjects:config.subjects,skipPickers:config.skipPickers,scene:config.scene,environment:config.environment};
          const forced=opts.force||config.force||remote(target)||!config.stable||config.storageState;
          let hit=log.lookup(key,conditions,forced);
          const resolvedMap=Object.fromEntries(Object.entries(config.map||{}).map(([id,sel])=>[id,typeof sel==='string'?sel:sel[side]]));
          const memoKey=hash({target,conditions,resolvedMap,scope:identity.scope,width,role:config.role,storage:config.storageState});
          try{
            let {snapshot,prior}=hit;
            if(memo.has(memoKey)&&!config.storageState&&!remote(target)){
              ({snapshot,prior}=memo.get(memoKey));hit.reason='同次采集共享';
            }else if(!snapshot){
              browser??=await browserLib.launch();
              const name=memoKey.slice(0,24)+'-'+counts.measured;
              const {snap,files,stable}=await capture(browser,adapter,{...config,width},side,state,
                path.join(log.runDir,name+'.png'),selectorMap);
              const ids=new Set([...snap.items.map(n=>n.component).filter(Boolean),...(config.subjects||[])]);
              const deps=log.inputs([...files,...dependencies(adapter,ids,config.dependencies||[])]);
              if((config.dependencies||[]).some(f=>!deps[path.resolve(f)]))snap.issues.push('声明的依赖文件缺失');
              snapshot=snap;
              prior=log.record(key,name,conditions,snap,deps,stable&&!!config.stable);
              memo.set(memoKey,{snapshot,prior});
            }
            if(adapter.applyTokens)adapter.applyTokens(snapshot);
            snapshots[side]=snapshot;
            const mode=prior.runId===log.runId?'measured':prior.rules!==hash(config.expected||{})?'rejudged':'reused';
            if(hit.reason!=='同次采集共享')counts[mode]++;
            run[side]={mode:hit.reason==='同次采集共享'?'shared':mode,reason:hit.reason,changed:hit.changed,origin:prior.runId,
              png:'../'+prior.runId+'/'+prior.name+'.png',data:'../'+prior.runId+'/'+prior.name+'.json',
              elements:snapshot.items.length,hostedComponents:[...new Set((snapshot.native?.checks||[]).flatMap(c=>c.hostedComponents||[]))],
              components:[...new Set(snapshot.items.map(n=>n.component).filter(Boolean))]};
            records.push({prior,key});
          }catch(e){
            counts.unavailable++;
            log.latest[key]={pass:false};
            run.issues.push({priority:'P2',level:'unverified',type:side,detail:String(e.message).slice(0,450)});
          }
        }
        if(snapshots.test){
          const result=compare(snapshots.test,snapshots.reference,config.expected);
          run.counts=result.counts;run.checked=result.checked;
          run.issues.push(...result.issues);
          const nativeCoverage=snapshots.test.native?.checks?.some(c=>c.hostedComponents?.length||
            Object.values(c.checks||{}).some(rule=>rule.inspected>0));
          if(!result.counts.spec&&!result.counts.design&&!nativeCoverage)
            run.issues.push({priority:'P2',level:'review',type:'coverage',detail:'仅通用布局扫描，未命中可判定的组件样式或双页对照'});
          if(run.subjects)for(const subject of run.subjects)if(catalog.components.some(c=>c.id===subject)&&!run.test.components.includes(subject)&&!run.test.hostedComponents.includes(subject))
            run.issues.push({priority:'P2',level:'unverified',type:'coverage',detail:'预览未命中 '+subject});
        }
        run.status=run.issues.some(f=>f.level==='fail')?'fail':run.issues.some(f=>f.level==='unverified')?'incomplete':
          run.issues.some(f=>f.level==='review')?'review':'pass';
        for(const {prior,key} of records)log.latest[key]={...prior,rules:hash(config.expected||{}),pass:run.status==='pass'};
        track(log,config,run);
        report.runs.push(run);
      }
    }
  }finally{await browser?.close()}
  const statusCounts={pass:0,fail:0,incomplete:0,review:0};
  for(const r of report.runs)statusCounts[r.status]++;
  report.summary={...counts,...statusCounts,staticFailures:checks.filter(x=>!x.passed).length,gaps:gaps.length};
  report.coverage=evidenceSummary(report);
  save(path.join(log.runDir,'report.json'),report);
  fs.writeFileSync(path.join(log.runDir,'report.html'),render(report));
  log.commit();
  // A catalog scan alone cannot establish a complete release baseline.
  if(cli.summary)console.log(JSON.stringify(summaryView(report,log.runDir)));
  else console.log(JSON.stringify({summary:report.summary,directory:log.runDir},null,2));
  process.exitCode=statusCounts.fail||report.summary.staticFailures?1:statusCounts.incomplete||gaps.length?2:0;
  return report;
}
module.exports={main,parse,libraryPages};
