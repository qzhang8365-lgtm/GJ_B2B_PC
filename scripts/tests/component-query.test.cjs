'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'../..');
const {query}=require('../lib/component-query.cjs');
const inv=require('../../references/components/inventory.json');
const pc=!!inv.schemaRegistry;
const ids=pc?inv.schemaRegistry.executionOrder.map(c=>c.path.split('/')[0]):inv.components.map(c=>c.id);
const component=(id,...args)=>query(['--component',id,...args]);
const button=(...args)=>component('button','--where','Level=Primary','--where','state=disabled',...args);
const call=(...args)=>spawnSync(process.execPath,[path.join(root,'scripts/lib/references.cjs'),...args],{encoding:'utf8'});

test('每类组件按清单定位，全量模式逐字段等于源文件',()=>{
  const {results,missing}=component(ids.join(','),'--full');
  assert.deepEqual(missing,[]);
  assert.deepEqual(results.map(x=>x.id),ids);
  for(const row of results) for(const [k,p] of Object.entries(row.paths)) {
    const [f,pointer]=p.split('#/');
    const raw=fs.readFileSync(path.join(root,f),'utf8');
    const src=f.endsWith('.json')?JSON.parse(raw):raw;
    const expected=pointer?pointer.split('/').reduce((v,n)=>v[n],src):src;
    assert.deepEqual(row.data[k],expected);
  }
});
test('按母版节点查遍全部登记的属性记录，Key 无遗漏、无串组',()=>{
  const all=component(ids.join(','),'--options');
  assert.deepEqual(all.missing,[]);
  for(const {id,paths,sets} of all.results) {
    const schema=require(path.join(root,paths.schema)), expected=[],actual=[];
    function walk(o) {
      if(!o||typeof o!=='object')return;
      if(o.componentKey&&o.properties)expected.push(o.componentKey);
      Object.values(o).forEach(walk);
    }
    walk(schema);
    for(const node of new Set(sets.map(x=>x.nodeId))) {
      assert.match(node,/^\d+:\d+$/);
      const {match}=component(id,'--set',node).results[0];
      assert.ok(match.count>0,id);
      for(const group of match.sets) {
        assert.equal(group.nodeId,node);
        assert.match(group.componentSetKey,/^[a-f0-9]{40}$/);
        for(const v of group.variants) {
          if(v.componentKey)actual.push(v.componentKey);
          else assert.ok(match.unverified.includes(v.id||v.nodeId));
          if(v.setNodeId)assert.equal(v.setNodeId,node);
        }
      }
    }
    assert.deepEqual(actual.sort(),expected.sort(),id);
  }
});
test('禁用态保留不同尺寸与图标，指定全部属性后只命中原变体',()=>{
  const multi=button().results[0].match;
  assert.equal(multi.count,pc?12:24);
  assert.match(multi.hint,/多解/);
  const hit=button('--where','Icon=None','--where',pc?'Size=Medium(32px)':'Size=Medium',...(pc?[]:['--where','Shape=regular']));
  assert.deepEqual(hit.missing,[]);
  assert.equal(hit.results[0].match.count,1);
  const schema=require('../../references/components/button/schema.json');
  const list=pc?schema.variantSets.Button.variants:schema.variants;
  const expected=list.find(v=>v.properties.Level==='Primary'&&v.properties.State==='disabled'&&
    v.properties.Size.startsWith('Medium')&&v.properties.Icon.toLowerCase()==='none'&&(pc||v.properties.Shape==='regular'));
  assert.deepEqual(hit.results[0].match.sets[0].variants,[expected]);
});
test('按字段和标题查询，保留来源、缺口、待核项，不展开无关变体',()=>{
  const keys=pc?'tokens/stateMatrix/Primary/disabled,unified/stateMatrix/Primary/disabled':'mapping/interactionMap/disabled,mapping/tokenMap/primary.disabled.background';
  const {results:[row],missing}=component('Button','--get',keys,'--section',pc?'Button 层级与状态':'状态');
  assert.deepEqual(missing,[]);
  assert.equal(row.match,undefined);
  assert.deepEqual(Object.keys(row.data),keys.split(','));
  assert.match(row.sections[0].text,/disabled/i);
  assert.ok(!row.sections[0].text.includes(pc?'#### Button 组合规则':'## 图标'));
  if(pc) {
    assert.ok(row.coverage.needs);
    assert.equal(row.data[keys.split(',')[0]].background,row.data[keys.split(',')[1]].background.value);
    assert.ok(row.openItems);
  } else assert.ok(row.pending['BT-M-006']);
});
test('未命中、未登记项、非法参数均不能静默回退',()=>{
  assert.equal(button('--where','State=default').results[0].match.count,0);
  assert.equal(component('button,not-a-component','--get','schema/__proto__').missing.length,2);
  assert.equal(call('--component','button','--get','schema/noSuchField').status,1);
  for(const args of [['--component','button','--where','State'],['--component','button','--full','--set','foo'],
    ['references/../../package.json'],['--get','schema'],['--component','button','--bogus']])assert.equal(call(...args).status,2);
  if(!pc) {
    const result=component('divider','--where','Type=vertical');
    assert.ok(result.missing.length);
    assert.equal(result.results[0].match.unverified.length,5);
  }
});
test('图标、语义色与页面编号只返回命中项',()=>{
  for(const args of [['--icon','icf_system_search'],['--token','Button/Primary/Bg-disable'],...pc?[]:[['--rule','PR-018,PR-025']]]) {
    const data=query(args);
    assert.deepEqual(data.missing,[]);
    for (const row of data.results) assert.equal(row.count,1);
  }
});
test('单路径输出保持原文，多路径包含各自原文及路径',()=>{
  const files=['references/components/button/mapping.json','references/components/button/rules.md'];
  const text=f=>fs.readFileSync(path.join(root,f),'utf8');
  assert.equal(call(files[0]).stdout,text(files[0]));
  assert.deepEqual(JSON.parse(call(...files).stdout),files.map(file=>({file,text:text(file)})));
});

const {pageQuery}=require('../lib/component-query.cjs');
const metadata=require(pc?'../../references/page-pattern-metadata.json':'../../references/patterns/page-pattern-metadata.json');
const modes=Object.keys(metadata.patterns);
const list=pc?'search-list':'list-filter';
const sourceFile=f=>fs.readFileSync(path.join(root,'references',f),'utf8').trimEnd();

test('页面资料按模式合并，保留前言、契约、选用规则和所有目标模式',()=>{
  const all=pageQuery(['--page',modes.join(',')]);
  for(const id of modes)assert.ok(all.includes(JSON.stringify(metadata.patterns[id])));
  if(pc) {
    for(const line of sourceFile('page-patterns.md').split('\n'))assert.ok(all.includes(line.trimEnd()),line);
    const single=pageQuery(['--page',list,'--use','表单,表格']);
    assert.ok(single.includes('## 表格')&&!single.includes('## 模式五'));
  }else{
    for(const id of modes)assert.ok(all.includes(sourceFile(metadata.patterns[id].doc.slice(11))));
    const pr=pageQuery(['--page',modes.join(','),'--phase','rules','--pr','PR-018,PR-025']);
    for(const id of new Set([...Object.values(metadata.patterns).flatMap(p=>p.pageRules),'PR-025']))
      assert.equal(pr.split('### '+id+' ').length,2,id);
  }
});
test('交付与验收全文可逐阶段复原，批量模式不重复公共资料',()=>{
  const phases=pageQuery(['--page',modes.join(','),'--phase','build,source,delivery,verify,build']);
  for(const f of ['tokens/token-contract.md','icons/USAGE.md','generation-verification.md'])
    assert.equal(phases.split(sourceFile(f)).length,2);
  if (!pc) {
    const mapping=sourceFile('components/MAPPING.md');
    assert.ok(phases.includes(mapping.slice(mapping.indexOf('## 页面基础写法'))));
    assert.ok(!phases.includes('## 字段\n'));
  }
  const protocol=sourceFile(pc?'figma-key-delivery.md':'layer-export.md');
  const [before,after]=protocol.split(pc?'\n## 生成页面时（每次交付必做）':'\n## 生成与采集');
  assert.ok(before&&after&&phases.includes(before.trimEnd())&&phases.includes(after.trimStart()));
});
test('只按显式内容指纹复用，模式增量重发，旧指纹及跨端指纹不抑制新资料',()=>{
  const first=pageQuery(['--page',list,'--stamp']);
  const stamp=first.split('--seen ').at(-1);
  const repeat=pageQuery(['--page',list,'--seen',stamp]);
  assert.ok(repeat.includes('已读 ')&&!repeat.includes('资料 '));
  const next=modes.find(id=>id!==list);
  const extended=pageQuery(['--page',list+','+next,'--seen',stamp]);
  assert.ok(extended.includes(JSON.stringify(metadata.patterns[next])));
  assert.ok(!extended.includes(JSON.stringify(metadata.patterns[list])));
  assert.equal(pageQuery(['--page',list,'--seen','0'.repeat(24)]),first);
  assert.equal(pageQuery(['--page',list,'--stamp']),first);
});
test('错误的模式、规则、章节和阶段不能静默跳过',()=>{
  for(const args of [['--page','../bad'],['--page',list,'--phase','other'],['--page',list,'--seen','x'],
      ['--page',list,...(pc?['--use','不存在']:['--phase','rules','--pr','PR-999'])]])
    assert.throws(()=>pageQuery(args));
});
