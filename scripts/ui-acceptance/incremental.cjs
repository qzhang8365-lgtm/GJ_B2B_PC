'use strict';
// The shipped record is a reference for comparison, never browser evidence for this user.
const fs=require('node:fs'), path=require('node:path'), {spawnSync}=require('node:child_process');
const {cacheRoot,hash,save,fingerprint}=require('./history.cjs');
const {libraryPages}=require('./run.cjs');
const root=path.resolve(__dirname,'../..');
const pkg=require('../../package.json');
const key=r=>JSON.stringify([r.id,r.width,r.state]);
const platform={'gj-b2b-pc-design-skill':'pc','gj-b2b-mobile-design-skill':'mobile'}[pkg.name];

function baseline(){
  const {checksum,...base}=JSON.parse(fs.readFileSync(path.join(root,'scripts/ui-baseline.json'),'utf8'));
  if(base.format!==1||!platform||base.platform!==platform||hash(base)!==checksum)
    throw Error('随包基线不完整或端不匹配，请核对安装包');
  const seen=new Set();
  for(const row of base.scenarios){
    if(!['pass','review'].includes(row.status)||!base.pages.includes(row.id)||seen.has(key(row)))
      throw Error('无效基线场景 '+row.id);
    seen.add(key(row));
  }
  return base;
}

function select(base,pages,targets,root){
  const selected=new Set();
  for(const input of targets){
    const file=path.relative(root,path.resolve(root,input)).split(path.sep).join('/');
    const deps=Object.hasOwn(base.dependencyPages,file)?base.dependencyPages[file]:[];
    const ids=new Set(deps.map(index=>base.pages[index]));
    for(const r of base.scenarios)if(r.uses.includes(input))ids.add(r.id);
    for(const p of pages)if(p.id===file||p.subjects.includes(input))ids.add(p.id);
    if(!ids.size)throw Error('未找到影响范围，请指定实际页面路径或组件 ID。未匹配 '+input);
    for(const id of ids)selected.add(id);
  }
  const result=pages.filter(p=>selected.has(p.id));
  if(!result.length||result.length!==selected.size)throw Error('选区为空或页面已移除，请核对目录及变更范围');
  return result;
}

function run(args){
  const base=baseline();
  const options=new Set(['--check','--list','--stable','--force','--summary']);
  const targets=args.filter(x=>!options.has(x));
  const check=args.includes('--check'), list=args.includes('--list');
  const cli=platform==='pc'?'scripts/verify-page.mjs':'scripts/verify-page.cjs';
  const exec=(...flags)=>{
    const res=spawnSync(process.execPath,[cli,...flags],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});
    if(res.error)throw res.error;
    if(res.stderr)process.stderr.write(res.stderr);
    if(!res.stdout||res.status===null)throw Error('原验收入口未完成');
    return {code:res.status,data:JSON.parse(res.stdout)};
  };
  const gaps=[], catalog=exec('--catalog').data;
  const all=libraryPages({root},catalog,gaps);
  const widths=[...new Set(base.scenarios.map(r=>r.width))];
  const info={platform,skillVersion:pkg.version,baseline:base.runId,sourceVersion:base.sourceVersion,
    reference:{pass:base.scenarios.filter(r=>r.status==='pass').length,review:base.scenarios.filter(r=>r.status==='review').length}};
  if(check){
    if(args.length!==1)throw Error('--check 仅校验随包基线，请单独运行');
    const changed=Object.entries(base.fingerprints).filter(([rel,h])=>{
      const p=path.join(root,rel);
      return fingerprint(p)!==h;
    }).map(([name])=>name);
    const expected=new Set(base.scenarios.map(key)), added=[];
    for(const page of all)for(const width of widths)for(const state of ['default',...(page.previewStates||[]).map(s=>s.name)]){
      const id=key({id:page.id,width,state});
      if(!expected.delete(id))added.push(id);
    }
    console.log(JSON.stringify({...info,changed,missing:[...expected],added,gaps},null,2));
    if(changed.length||expected.size||added.length||gaps.length)process.exitCode=2;
    return;
  }
  const pages=select(base,all,targets,root);
  const rows=base.scenarios.filter(row=>pages.some(p=>p.id===row.id));
  const scope={...info,targets,widths,pages:pages.map(p=>p.id),
    states:pages.flatMap(p=>[p.id+' default',...(p.previewStates||[]).map(s=>p.id+' '+s.name)]),
    outsideBaselineScope:base.scenarios.length-rows.length};
  if(list){console.log(JSON.stringify(scope,null,2));return}
  const stable=args.includes('--stable');
  const out=path.join(cacheRoot(),'incremental');
  fs.mkdirSync(out,{recursive:true,mode:0o700});
  const plan=path.join(fs.mkdtempSync(path.join(out,'scope-')),'plan.json');
  save(plan,{task:'repair',project:'skill-library',widths,scroll:false,stable,
    force:!stable||args.includes('--force'),pages,out});
  const {code,data}=exec('--plan',plan);
  const report=JSON.parse(fs.readFileSync(path.join(data.directory,'report.json'),'utf8'));
  const historical=new Map(rows.map(r=>[key(r),r]));
  const compare=report.runs.map(row=>{
    const old=historical.get(key(row));
    historical.delete(key(row));
    return {id:row.id,width:row.width,state:row.state,before:old?.status||'new',now:row.status,
      mode:row.test?.mode||'unavailable',origin:row.test?.origin,reason:row.test?.reason};
  });
  const missing=[...historical.values()].map(({id,width,state})=>({id,width,state}));
  const result={...scope,directory:data.directory,summary:data.summary,compare,missing,catalogGaps:gaps};
  save(path.join(data.directory,'baseline-comparison.json'),result);
  if(args.includes('--summary'))console.log(JSON.stringify(require('./report.cjs').summaryView(report,data.directory,result)));
  else console.log(JSON.stringify(result,null,2));
  process.exitCode=code||(missing.length?2:0);
}
module.exports={select,baseline,run};
if(require.main===module)try{run(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=2}
