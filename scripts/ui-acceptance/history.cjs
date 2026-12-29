'use strict';
const refs=require('../lib/references.cjs');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash,randomUUID}=require('node:crypto');
const hash=value=>createHash('sha256').update(Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
const general=require('../lib/general-icons.cjs');
const fingerprint=f=>refs.key(f) ? hash(refs.readFileSync(f)) :
  general.virtual(f) ? hash(general.read(f)) :
  fs.existsSync(f)&&fs.statSync(f).isFile()?hash(fs.readFileSync(f)):null;
const save=(file,object)=>fs.writeFileSync(file,JSON.stringify(object,null,2)+'\n',{mode:0o600});
function tree(dir){
  return fs.existsSync(dir)?fs.readdirSync(dir,{recursive:true}).filter(x=>/\.(cjs|js|mjs|json)$/.test(x)).sort().map(x=>path.join(dir,x)):[];
}

// Only built-in resources move with an installation. External projects keep their own identity.
function cacheRoot(){
  const cache=process.env.XDG_CACHE_HOME;
  return path.resolve(process.env.GJ_UI_CACHE_DIR ||
    path.join(cache&&path.isAbsolute(cache)?cache:path.join(os.homedir(),'.cache'),'gj-b2b-ui-acceptance'));
}
function history(adapter,output,version){
  const {root,platform}=adapter;
  const runId=new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8);
  const home=path.resolve(output||cacheRoot(),platform),runDir=path.join(home,runId);
  fs.mkdirSync(runDir,{recursive:true,mode:0o700});
  const portable=f=>{
    if(typeof f!=='string'||!path.isAbsolute(f))return f;
    const rel=path.relative(root,f);
    return rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)
      ? f : 'skill:/'+rel.split(path.sep).join('/');
  };
  const local=f=>f.startsWith('skill:/')?path.resolve(root,f.slice(7)):f;
  const toolFiles=[...tree(__dirname).filter(f=>!f.endsWith('.test.cjs')&&path.basename(f)!=='incremental.cjs'),...tree(path.join(root,'scripts/lib')),
    ...['accept-ui.cjs','verify-page.mjs','verify-page.cjs'].map(x=>path.join(root,'scripts',x))];
  const environment={cacheFormat:2,platform,browser:version,os:os.platform(),arch:os.arch(),release:os.release(),
    locale:Intl.DateTimeFormat().resolvedOptions(),node:process.version,playwright:require('playwright/package.json').version,
    engine:hash(toolFiles.map(f=>[portable(f),fingerprint(f)]))};
  const indexFile=path.join(home,'latest.json');
  function readIndex(){
    try{
      const data=JSON.parse(fs.readFileSync(indexFile,'utf8'));
      if(data&&typeof data==='object'&&!Array.isArray(data))return data;
    }catch{}
    return {};
  }
  const latest=readIndex(), initial={...latest};
  const cache=new Map();
  const current=f=>{
    if(!cache.has(f))cache.set(f,fingerprint(f));
    return cache.get(f);
  };
  const key=identity=>{
    const normalized={...identity};
    for(const field of ['project','target','test','reference','id']){
      const value=identity[field];
      if(typeof value==='string')normalized[field]=portable(value);
    }
    return hash({platform,identity:normalized});
  };
  const signature=conditions=>hash({environment,conditions:{...conditions,
    dependencies:conditions.dependencies?.map(f=>portable(path.resolve(f)))}});
  const inputs=(files)=>Object.fromEntries([...new Set(files)].map(f=>[f,current(f)]));
  function lookup(id,conditions,force){
    if(force)return {reason:'本次强制实测'};
    const prior=latest[id];
    if(!prior)return {reason:'无历史证据'};
    if(!prior.pass)return {reason:'上次未通过或未完成'};
    if(prior.signature!==signature(conditions))return {reason:'环境、步骤或验收范围变化'};
    if(!prior.stable)return {reason:'动态资源或证据不可复用'};
    if(!prior.dependencies||typeof prior.dependencies!=='object'||!Object.keys(prior.dependencies).length||
      prior.dependencyHash!==hash(prior.dependencies))
      return {reason:'依赖记录缺失'};
    const changed=Object.keys(prior.dependencies).filter(f=>prior.dependencies[f]!==current(local(f)));
    if(changed.length)return {reason:'依赖变化',changed};
    const dir=path.join(home,prior.runId);
    const json=path.join(dir,prior.name+'.json'),png=path.join(dir,prior.name+'.png');
    if(fingerprint(json)!==prior.json||fingerprint(png)!==prior.png)return {reason:'证据缺失或内容变化'};
    return {prior,snapshot:JSON.parse(fs.readFileSync(json)),reason:'历史实测有效'};
  }
  function record(id,name,conditions,snapshot,dependencies,stable){
    const json=path.join(runDir,name+'.json'),png=path.join(runDir,name+'.png');
    save(json,snapshot);
    const paths=Object.fromEntries(Object.entries(dependencies).map(([f,h])=>[portable(f),h]));
    return {runId,name,dependencies:paths,dependencyHash:hash(paths),stable,signature:signature(conditions),json:fingerprint(json),png:fingerprint(png)};
  }
  function commit(){
    const tmp=indexFile+'.'+runId+'.tmp';
    // Other projects may have completed while this browser was measuring.
    const merged=readIndex();
    for(const [id,row] of Object.entries(latest))if(initial[id]!==row)merged[id]=row;
    save(tmp,merged);fs.renameSync(tmp,indexFile);
  }
  return {runId,runDir,environment,latest,key,inputs,lookup,record,commit};
}
module.exports={fingerprint,history,hash,save,tree,cacheRoot};
