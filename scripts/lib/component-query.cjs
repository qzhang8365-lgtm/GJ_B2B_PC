'use strict';
// Shared, read-only CLI for source trees and guide-index installations.
// Keep all reads behind the existing verified logical-path reader.
const path = require('node:path');
const refs = require('./references.cjs');
const root = path.resolve(__dirname, '../..');
const inventoryPath = 'references/components/inventory.json';
const help = `node scripts/lib/references.cjs
  references/… [references/… preview/…]    单文件原文，多文件按路径返回 JSON
  --page 模式ID[,模式ID] [--phase 阶段]      同批只返回一次公共资料，默认 plan
    plan 画幅和模式，PC 按需加 --use 表单,表格
    rules 移动端模式 PR，可加 --pr PR-025,PR-041 合并任务与组件规则
    build 图标、Token 和资产或组件写法，source 来源标记，delivery 后续交付协议
    verify 完整验收要求。阶段可逗号合并。组件契约、专项和实际验证另执行
    --stamp 附带指纹。--seen 指纹列表 仅用于当前上下文已完整读到的资料，变化时重发
  --component button,input                  清单、来源、缺口、待核项和变体集
    --options                               查看属性原值、可查字段与规则标题
    --where Level=Primary --where State=disabled  按 properties 交集筛选，可重复
    --set 名称或节点ID                       指定变体集，保留全部命中记录
    --get schema/behavior,mapping/propertyMap,rules  按原字段路径查询，可重复
    --section "标题"                         按 rules.md 完整标题取段，可重复
    --full                                  取完整 schema、mapping、rules 和本端组件 Token
  --icon icf_system_search | --token Button/Primary/Bg-disable | --rule PR-018,PR-025（移动端）
字段根为 schema、mapping、rules、tokens（PC 源）、unified（PC 统一包组件）。
路径按 / 分层，键中的 / 写 ~1，~ 写 ~0。含空格或括号的参数加引号。
多组件共用筛选条件。属性名和值忽略大小写，精确匹配，不推断默认项。
--where 仅筛选 match，--get 独立取原字段。--options 列出可用属性和顶层字段。
退出码 1 表示缺项或变体待核，2 表示参数或数据异常。多解须补条件再选 Key。`;

function parse(args) {
  const opt = {get:[], section:[], where:[]};
  for (let i=0; i<args.length; i++) {
    const flag = args[i];
    if (!/^--(component|icon|token|rule|set|where|get|section|options|full)$/.test(flag))
      throw Error('未知参数 '+flag+'，请查 --help');
    const k = flag.slice(2);
    const value = ['options','full'].includes(k) ? true : args[++i];
    if (value !== true && (!value?.trim() || value.startsWith('--'))) throw Error(flag+' 缺值');
    if (k==='where') {
      const m = value.match(/^([^=]+)=(.+)$/);
      if (!m || !m[1].trim() || !m[2].trim()) throw Error('需要 --where 属性=值');
      opt.where.push([m[1].trim(),m[2].trim()]);
    } else if (k==='get') opt.get.push(...split(value));
    else if (k==='section') opt.section.push(value);
    else if (Object.hasOwn(opt,k)) throw Error('重复参数 '+flag);
    else opt[k]=value;
  }
  if (['component','icon','token','rule'].filter(k=>opt[k]).length!==1 ||
      (!opt.component && args.length!==2)) throw Error('请选择一种查询方式，详见 --help');
  if (opt.full && (opt.where.length || opt.set || opt.get.length || opt.section.length))
    throw Error('--full 与筛选参数分开使用');
  return opt;
}
function split(s) {
  const list=s.split(',').map(x=>x.trim());
  if (list.includes('')) throw Error('列表存在空项');
  return [...new Set(list)];
}
const same=(a,b)=>String(a).toLowerCase()===String(b).toLowerCase();
const object=x=>x!==null && typeof x==='object';
const escapeKey=k=>k.replaceAll('~','~0').replaceAll('/','~1');
function field(o,pointer) {
  for (const part of pointer.split('/')) {
    const key=part.replaceAll('~1','/').replaceAll('~0','~');
    if (!object(o) || !Object.hasOwn(o,key)) return undefined;
    o=o[key];
  }
  return o;
}

// Some families use nested sets, variants.entries or arrays of child components.
// Keep the actual parent of each variant. Never propagate a sibling's set key.
function groups(schema,id) {
  const result=[];
  function visit(o,ptr,label,parent) {
    if (!object(o)) return;
    for (const [key,v] of Object.entries(o)) {
      if (!object(v)) continue;
      const next=ptr+'/'+escapeKey(key);
      if (Array.isArray(v) && (key==='variants'||(key==='entries'&&ptr.endsWith('/variants'))) &&
          v.some(row=>object(row?.properties) && !row.variants)) {
        const owner=key==='entries'?parent:o;
        const rows=v.filter(row=>object(row?.properties) && !row.variants);
        const linked=rows[0].setNodeId;
        if (rows.some(r=>r.setNodeId!==linked)) throw Error('同组记录指向不同母版 '+id+next);
        const source=owner===schema ? schema.source : undefined;
        const meta=linked ? Object.values(source?.components||{}).find(c=>c.nodeId===linked) : source;
        const nodeId=[owner.nodeId,owner.id,owner.figmaSet,owner.set,meta?.nodeId,meta?.node,
          meta?.set,meta?.componentSet].find(n=>typeof n==='string' && /^\d+:\d+$/.test(n));
        if (linked && nodeId && linked!==nodeId) throw Error('母版节点不一致 '+id+next);
        result.push({path:next, set:meta?.name||owner.name||label||id, nodeId:nodeId||linked,
          componentSetKey:owner.componentSetKey||meta?.componentSetKey, rows});
      } else visit(v,next,Array.isArray(o)?v.name||v.id||key:key==='variants'?label:key,o);
    }
  }
  visit(schema,'',id);
  // Mobile supplementary masters use a flat list, linked by setNodeId.
  const extra=schema.libraryAdditional;
  if (Array.isArray(extra)) {
    for (const nodeId of new Set(extra.filter(v=>v.properties).map(v=>v.setNodeId))) {
      const owners=extra.filter(v=>v.componentSetKey && v.nodeId===nodeId);
      if (!nodeId || owners.length!==1) throw Error('附加变体缺少唯一母版 '+id);
      const {name,componentSetKey}=owners[0];
      result.push({path:'/libraryAdditional',set:name,nodeId,componentSetKey,
        rows:extra.filter(v=>v.setNodeId===nodeId && v.properties)});
    }
  }
  // GridNav keeps the two default item records alongside the size specification.
  if (schema.item?.componentSetKey && schema.item.sizes) {
    const rows=Object.values(schema.item.sizes).filter(v=>v?.properties && v.componentKey);
    if (rows.length) result.push({path:'/item/sizes', set:'item', nodeId:schema.item.set,
      componentSetKey:schema.item.componentSetKey,rows});
  }
  return result;
}
function headings(md) {
  const list=[];
  let fence;
  for(const match of md.matchAll(/^([ \t]*)(`{3,}|~{3,}|#{1,6})(.*)$/gm)) {
    const [, ,tag,title]=match;
    if (!tag.startsWith('#')) {
      if (!fence) fence=tag;
      else if (tag.startsWith(fence)&&!title.trim()) fence=null;
    } else if (!fence && /^\s/.test(title)) list.push({title:title.trim(),level:tag.length,at:match.index});
  }
  return list.map((h,i)=>({title:h.title,text:md.slice(h.at,list.slice(i+1).find(x=>x.level<=h.level)?.at).trimEnd()}));
}
function attributes(rows) {
  const map=new Map();
  for (const row of rows) for(const [k,v] of Object.entries(row.properties)) {
    if (!map.has(k)) map.set(k,new Set());
    map.get(k).add(v);
  }
  return Object.fromEntries([...map].map(([k,s])=>[k,[...s]]));
}
function matches(row,where) {
  return where.every(([k,v])=>Object.entries(row.properties).some(([n,val])=>same(k,n)&&same(v,val)));
}

function query(args) {
  const opt=parse(args);
  const cache=new Map();
  function load(file) {
    if (!cache.has(file)) {
      const abs=path.join(root,file);
      cache.set(file,!refs.existsSync(abs)?undefined:file.endsWith('.json')?refs.json(abs):refs.readFileSync(abs,'utf8'));
    }
    return cache.get(file);
  }
  const missing=[];
  const inv=load(inventoryPath);
  const pc=!!inv.schemaRegistry;
  const unified='references/tokens/'+(pc?'gj-b2b':'gj-b2b-mobile')+'.tokens.json';
  const sources={};
  function component(name) {
    const registry=pc?inv.schemaRegistry.executionOrder:inv.components;
    const candidates=registry.filter(r=>[pc?r.path.split('/')[0]:r.id,r.component,r.name,...(r.aliases||[])].some(v=>v&&same(v,name)));
    if (candidates.length!==1) {
      missing.push(name);
      return {name,candidates:candidates.map(r=>r.path||r.id)};
    }
    const row=candidates[0], id=pc?row.path.split('/')[0]:row.id;
    if (!/^[a-z0-9-]+$/i.test(id) || (pc && row.path!==id+'/schema.json')) throw Error('组件清单路径异常 '+id);
    const dir='references/components/'+id+'/';
    const paths={schema:dir+'schema.json',mapping:dir+'mapping.json',rules:dir+'rules.md'};
    const coverage=pc?load(sources.coverage).components.find(x=>x.id===id):undefined;
    if (pc&&!coverage) missing.push(id+':coverage');
    const unit=id==='text-button'?'textButton':id;
    if (coverage?.componentToken.path) {
      paths.tokens='references/'+coverage.componentToken.path;
      paths.unified=unified+'#/component/'+unit;
    }
    const schema=load(paths.schema), mapping=load(paths.mapping);
    if (!schema) throw Error('缺少 '+paths.schema);
    if (paths.tokens && !load(paths.tokens)) throw Error('缺少 '+paths.tokens);
    if (!mapping) {
      if (coverage?.structuredContract.mapping.status!=='not-required' && !(id==='icon'&&!pc)) missing.push(paths.mapping);
      delete paths.mapping;
    }
    if (!refs.existsSync(path.join(root,paths.rules))) {
      if (id!=='icon'||pc) missing.push(paths.rules);
      delete paths.rules;
    }
    const sets=groups(schema,id);
    const out={id,paths,inventory:row,coverage:coverage&&{status:coverage.overallStatus,
      maturity:coverage.structuredContract.maturity,needs:coverage.needs,unresolved:coverage.figmaMapping?.unresolved},
      sourceStatus:schema.source?.status, gaps:schema.implementationCoverage?.gaps,
      pending:mapping?.pending, schemaPending:schema.pending, knownIssues:schema.knownFigmaIssues,
      openItems:paths.tokens?load(paths.tokens)?.openItems:undefined};
    if (opt.set || opt.where.length) {
      const found=[];
      let count=0;
      for (const {rows,...meta} of sets) {
        if (opt.set && ![meta.set,meta.nodeId,meta.path].some(x=>x&&same(x,opt.set))) continue;
        const variants=rows.filter(row=>matches(row,opt.where));
        if (variants.length) found.push({...meta,variants});
        count+=variants.length;
      }
      out.match={count,sets:found};
      const unverified=found.flatMap(set=>set.variants.filter(v=>!set.componentSetKey || !v.componentKey ||
        (Array.isArray(schema.supportedVariantIds) && !schema.supportedVariantIds.includes(v.nodeId||v.id||v.node))));
      if (unverified.length) {
        out.match.unverified=unverified.map(v=>v.nodeId||v.id||v.node);
        missing.push(id+':未确认支持或缺少 Key，不得绑定');
      }
      if (!count) {
        missing.push(id+':variants');
        out.match.hint='无精确匹配，查 --options、原 schema 或核实 Figma';
      } else if (count>1) out.match.hint='多解，选择单一 Key 前需补齐条件';
    }
    if (opt.options || (!out.match && !opt.get.length && !opt.section.length && !opt.full)) out.sets=sets.map(({rows,...meta})=>({
      ...meta,count:rows.length,properties:opt.options?attributes(rows):undefined}));
    function read(key) {
      if (!Object.hasOwn(paths,key)) return;
      return key==='unified'?load(unified).component[unit]:load(paths[key]);
    }
    if (opt.options) {
      out.fields=Object.fromEntries(Object.keys(paths).map(k=>[k,k==='rules'?headings(read(k)).map(x=>x.title):Object.keys(read(k))]));
    }
    const fields=opt.full?Object.keys(paths):opt.get;
    if (fields.length) {
      out.data=Object.create(null);
      for (const key of fields) {
        const [part,...rest]=key.split('/');
        const value=rest.length?field(read(part),rest.join('/')):read(part);
        if (value===undefined) missing.push(id+':'+key);
        else out.data[key]=value;
      }
    }
    if (opt.section.length) {
      const list=headings(read('rules')||'');
      out.sections=opt.section.flatMap(q=>{
        const hits=list.filter(h=>same(h.title,q));
        if (!hits.length) missing.push(id+':'+q);
        return hits;
      });
    }
    return out;
  }
  if (opt.component) {
    sources.inventory=inventoryPath;
    if (pc) sources.coverage='references/coverage.json';
    const results=split(opt.component).map(component);
    return {sources,results,missing};
  }
  const file=opt.icon?'references/icons/manifest.json':opt.token?unified:'references/page-rules.md';
  if (pc&&opt.rule) throw Error('--rule 仅用于移动端 PR 编号');
  const data=load(file);
  const names=split(opt.icon||opt.token||opt.rule);
  const sections=opt.rule?headings(data):[];
  const results=names.map(name=>{
    let hits=[];
    if (opt.icon) hits=data.icons.filter(x=>x.name===name);
    if (opt.rule) hits=sections.filter(h=>h.title.split(/\s/)[0]===name);
    if (opt.token) {
      function scan(o,p) {
        if (!object(o)) return;
        for(const [k,v] of Object.entries(o)) {
          const location=p+'/'+escapeKey(k);
          if (object(v) && (k===name || v.cssVariable===name || v.name===name) &&
              ('value' in v || 'cssVariable' in v || 'resolved' in v)) hits.push({path:location,record:v});
          scan(v,location);
        }
      }
      scan(data,'');
    }
    if (!hits.length) missing.push(name);
    return {name,count:hits.length,hits};
  });
  return {file,results,missing};
}

// A page request is scoped to this invocation. No session files or global read flags.
function pageQuery(args) {
  const stampOutput=args.includes('--stamp')||args.includes('--seen');
  args=args.filter(a=>a!=='--stamp');
  const opt=Object.create(null);
  for(let i=0;i<args.length;i+=2) {
    const flag=args[i],value=args[i+1];
    if(!['--page','--phase','--use','--pr','--seen'].includes(flag) || Object.hasOwn(opt,flag)
        || !value?.trim() || value.startsWith('--')) throw Error('页面查询参数错误 '+flag+'，请查 --help');
    opt[flag]=split(value);
  }
  const ids=opt['--page'], phases=opt['--phase']||['plan'];
  const pc=require('../../package.json').name==='gj-b2b-pc-design-skill';
  const allowed=['plan','build','source','delivery','verify',...(pc?[]:['rules'])];
  if(phases.some(k=>!allowed.includes(k))) throw Error('可用阶段 '+allowed.join(','));
  if(opt['--use']&&(!pc||!phases.includes('plan'))) throw Error('--use 仅用于 PC plan');
  if(opt['--pr']&&(pc||!phases.includes('rules'))) throw Error('--pr 仅用于移动端 rules');
  const seen=new Set(opt['--seen']);
  for(const digest of seen)if(!/^[a-f0-9]{24}$/.test(digest))throw Error('--seen 需要已完整读取的内容指纹');
  const files=new Map(), blocks=new Map();
  function read(file) {
    if(!/^references\/[\w./-]+\.(md|json)$/.test(file)||file.includes('..'))throw Error('页面资料路径异常 '+file);
    if(!files.has(file))files.set(file,refs.readFileSync(path.join(root,file),'utf8'));
    return files.get(file);
  }
  const {core}=JSON.parse(read('references/library-index.json')).aiWorkflow;
  const key=k=>pc?'references/'+core[k]:core[k];
  const meta=key(pc?'pagePatternMetadata':'patternMetadata');
  const {patterns,common,howToMatch,requiredFields}=JSON.parse(read(meta));
  for(const id of ids)if(!Object.hasOwn(patterns,id))throw Error('未登记模式 '+id+'，可选 '+Object.keys(patterns).join(','));
  function add(name,text) {
    if(typeof text!=='string'||!text.trim())throw Error('资料缺失 '+name);
    if(blocks.has(name)&&blocks.get(name)!==text)throw Error('资料冲突 '+name);
    blocks.set(name,text);
  }
  const full=f=>add(f,read(f));
  function section(file,title) {
    const hits=headings(read(file)).filter(h=>h.title===title);
    if(hits.length!==1)throw Error('请核实章节 '+file+'#'+title);
    add(file+'#'+title,hits[0].text);
  }
  if(phases.includes('plan')){
    if(!pc)full(key('quickReference'));
    add(meta+'#common',JSON.stringify({howToMatch,common,requiredFields}));
    for(const id of ids) {
      if(pc && !requiredFields.every(k=>Object.hasOwn(patterns[id],k)))throw Error('模式契约字段不完整 '+id);
      add(meta+'#'+id,JSON.stringify(patterns[id]));
    }
    if(pc){
      const file=key('pagePatterns'),text=read(file);
      // Keep the preamble, common skeleton and selection guide, omitting only unrelated modes.
      const titles={ 'search-list':'查询列表','form-edit':'新建或编辑表单','object-detail':'对象详情',
        dashboard:'概览与工作台','step-task':'分步任务' };
      const first=text.search(/^## 模式.+：/m);
      if(first<0)throw Error('页面模式标题缺失');
      add(file+'#common',text.slice(0,first));
      section(file,'选择方法');
      for(const id of ids) {
        const hits=headings(text).filter(h=>h.title.startsWith('模式')&&h.title.endsWith('：'+titles[id]));
        if(hits.length!==1)throw Error('页面模式章节未匹配 '+id);
        add(file+'#'+id,hits[0].text);
      }
      for(const title of opt['--use']||[])section(key('componentUse'),title);
    } else {
      full('references/patterns/README.md');
      for(const id of ids)full(patterns[id].doc);
    }
  }
  if(phases.includes('rules')){
    const file=key('pageRules');
    const names=new Set([...ids.flatMap(id=>patterns[id].pageRules),...(opt['--pr']||[])]);
    const list=headings(read(file));
    for(const name of names){
      const matches=list.filter(h=>h.title.split(/\s/)[0]===name);
      if(matches.length!==1)throw Error('请核实页面规则 '+name);
      add(file+'#'+name,matches[0].text);
    }
  }
  if(phases.includes('build')){
    full('references/icons/USAGE.md');
    full('references/tokens/token-contract.md');
    if(pc)full(key('projectAssetDelivery'));
    else {
      // The field dictionary and authoring guide remain available by logical path.
      const file=key('componentMappingGuide');
      const guide=read(file);
      const sections=headings(guide);
      const from=guide.indexOf('\n## 页面基础写法');
      if(from<0 || !['唯一来源与一致性检查','markup 约定','图层来源携带（PR-039）']
        .every(title=>sections.some(h=>h.title===title))) throw Error('请核对移动端页面映射章节');
      add(file+'#页面基础写法及后续协议',guide.slice(from).trimStart());
      section('references/tokens/USAGE.md','来源分级与边界');
    }
  }
  if(phases.includes('source')||phases.includes('delivery')){
    const file=key(pc?'figmaDelivery':'layerExport'), text=read(file);
    const cut=text.indexOf(pc?'\n## 生成页面时（每次交付必做）':'\n## 生成与采集');
    if(cut<0)throw Error('交付章节缺失 '+file);
    if(phases.includes('source'))add(file+'#source',text.slice(0,cut));
    if(phases.includes('delivery'))add(file+'#delivery',text.slice(cut));
  }
  if(phases.includes('verify'))full(key('generationVerification'));
  const stamps=[],output=[];
  for(const [name,text] of blocks){
    const stamp=stampOutput && require('node:crypto').createHash('sha256').update(JSON.stringify([pc,name,text])).digest('hex').slice(0,24);
    if(stamp)stamps.push(stamp);
    output.push((seen.has(stamp)?'已读 ':'资料 ')+name+(seen.has(stamp)?'':'\n'+text.trimEnd()));
  }
  return output.join('\n\n')+(stamps.length?'\n\n--seen '+stamps.join(','):'');
}

function main(args) {
  if(args.includes('--page'))return console.log(pageQuery(args));
  if (args.length===1&&args[0]==='--help') return console.log(help);
  if (!args.length) throw Error('请查 --help');
  if (!args[0].startsWith('--')) {
    const values=args.map(file=>{
      if (!/^(references|preview)\//.test(file)||file.includes('..')||file.includes('\\')) throw Error('非法路径 '+file);
      return refs.readFileSync(path.join(root,file));
    });
    if (values.length===1) return process.stdout.write(values[0]);
    return console.log(JSON.stringify(args.map((file,i)=>({file,text:values[i].toString('utf8')}))));
  }
  const result=query(args);
  console.log(JSON.stringify(result));
  if (result.missing.length) process.exitCode=1;
}
module.exports={main,query,pageQuery};
