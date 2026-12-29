// Native-instance content planning. No Figma writes, browser dependency or second Key catalog.
'use strict';
const VOID = new Set(['input','img','br','hr','meta','link','source','area','col','embed','wbr']);
const decode = s => String(s || '').replace(/&(?:nbsp|amp|lt|gt|quot|apos);|&#(?:x[\da-f]+|\d+);/gi, m => {
  if (m.startsWith('&#')) return String.fromCodePoint(parseInt(m.slice(m[2].toLowerCase() === 'x' ? 3 : 2, -1), m[2].toLowerCase() === 'x' ? 16 : 10));
  return ({'&nbsp;':' ','&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[m.toLowerCase()];
});
const text = s => decode(String(s).replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<[^>]+>/g,'')).replace(/\s+/g,' ').trim();
function attributes(tag) {
  const out = {};
  for (const m of tag.replace(/^<\/?[\w:-]+/, '').matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}
function parse(inner, rootTag = '<div>') {
  const root = { tag: rootTag.match(/^<([\w:-]+)/)[1].toLowerCase(), raw: rootTag, attrs: attributes(rootTag), at: -1, openEnd: 0, end: inner.length, inner, children: [], parent: null };
  const stack = [root], all = [];
  const scan = inner.replace(/<!--[\s\S]*?-->|<(script|style|textarea)\b[^>]*>[\s\S]*?<\/\1>/gi, s => s.replace(/[^\r\n]/g,' '));
  const re = /<(\/?)([\w:-]+)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g;
  let m;
  while ((m = re.exec(scan))) {
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const i = stack.findLastIndex(n => n.tag === tag);
      if (i < 1) continue;
      for (const n of stack.splice(i)) { n.end = m.index; n.inner = inner.slice(n.openEnd,n.end); }
    } else {
      const n = { tag, raw: inner.slice(m.index,re.lastIndex), attrs: attributes(m[0]), at:m.index, openEnd:re.lastIndex, end:inner.length, children:[], parent:stack.at(-1) };
      n.parent.children.push(n); all.push(n);
      if (VOID.has(tag) || /\/>$/.test(m[0])) { n.end = n.openEnd; n.inner = ''; }
      else stack.push(n);
    }
  }
  for (const n of stack.slice(1)) n.inner = inner.slice(n.openEnd,n.end);
  return {root, all};
}
function simple(n, token, root) {
  if (token === ':scope') return n === root;
  const descendants=[...token.matchAll(/:has\(([^)]+)\)/g)].map(m=>m[1]);token=token.replace(/:has\([^)]+\)/g,'');
  for(const selector of descendants){const all=[];const walk=p=>{for(const c of p.children){all.push(c);walk(c);}};walk(n);if(!select({root:n,all},selector).length)return false;}
  const negatives = [...token.matchAll(/:not\(([^)]+)\)/g)].map(m=>m[1]); token=token.replace(/:not\([^)]+\)/g,'');
  if (negatives.some(t=>simple(n,t,root))) return false;
  const pseudo=token.match(/:(first-child|last-child|nth-child\((\d+)\))$/);
  if (pseudo) { token=token.slice(0,pseudo.index); const siblings=n.parent?.children || [n], i=siblings.indexOf(n); if (pseudo[1]==='first-child' && i!==0 || pseudo[1]==='last-child' && i!==siblings.length-1 || pseudo[2] && i!==Number(pseudo[2])-1) return false; }
  const tag=token.match(/^[\w*-]+/); if (tag && tag[0]!=='*' && n.tag!==tag[0].toLowerCase()) return false;
  const classes=(n.attrs.class||'').split(/\s+/);
  for(const m of token.replace(/\[[^\]]*\]/g,'').matchAll(/\.([\w-]+)/g)) if(!classes.includes(m[1]))return false;
  for(const m of token.matchAll(/\[([\w-]+)(?:([*^$]?=)["']?([^\]"']*)["']?)?\]/g)) {
    const value=n.attrs[m[1]];if(value===undefined)return false;
    if(m[2] && !(m[2]==='='?value===m[3]:m[2]==='*='?value.includes(m[3]):m[2]==='^='?value.startsWith(m[3]):value.endsWith(m[3])))return false;
  }
  return true;
}
function select(dom, selector) {
  if (selector==='@self' || selector==='@own' || selector==='@text')return [dom.root];
  const nth=selector.match(/^(.*):(\d+)$/);if(nth)return select(dom,nth[1]).slice(Number(nth[2])-1,Number(nth[2]));
  const tokens=selector.trim().split(/\s*(>)\s*|\s+/).filter(Boolean);
  function matches(n,i){if(!n||!simple(n,tokens[i],dom.root))return false;if(!i)return true;if(tokens[i-1]==='>')return matches(n.parent,i-2);for(let p=n.parent;p;p=p.parent)if(matches(p,i-1))return true;return false;}
  return dom.all.filter(n=>matches(n,tokens.length-1));
}
function plan({ template, spec, tagText, inner, innerAt, resolveChild, assetKey }) {
  const dom=parse(inner,tagText), commands=[],children=[],covered=new Set(), touched=new Set(), usedInstances=new Set(),holes=[];let ownCovered=false;
  const source=template.nodes, issues=[];
  const sourceMatches=(target,type)=> {
    target=Array.isArray(target)?{set:target}:typeof target==='string'?{name:target}:target||{};
    let result=source.filter(n=>(!type||n.t===type) && (!target.type||n.t===target.type) && (!target.role||n.role===target.role) && (!target.root||n.id===template.id) && (!target.name||n.n===target.name) && (!target.names||target.names.includes(n.n)) && (!target.set||[].concat(target.set).includes(n.set)) && (!target.setPrefix||n.set?.startsWith(target.setPrefix)) && (!target.image||n.image) && (!target.reference || Object.values(n.refs || {}).includes(target.reference)));
    if(target.index!==undefined) result=result.slice(target.index,target.index+1);
    return result;
  };
  const get=(rule)=> {
    const sels=[].concat(rule.from || '@self');
    for(const selector of sels){const attr=selector.match(/^(.+)@([\w-]+)$/);const bare=attr?attr[1]:selector;const attribute=rule.attribute||attr?.[2];const excluded=rule.excludeWithin?new Set(select(dom,rule.excludeWithin)):null;const nodes=select(dom,bare).filter(el=>{if(attribute&&(el.attrs[attribute]===undefined||!rule.allowEmpty&&el.attrs[attribute]===''))return false;for(let p=el.parent;p;p=p.parent)if(excluded?.has(p))return false;return true;});if(nodes.length)return nodes.map((el,index)=>({el,selector:bare,index,attribute}));}
    return [];
  };
  const location=item=>({selector:item.selector,index:item.index,...(item.attribute?{attribute:item.attribute}:{})});
  const mark=item=>{if(item.selector==='@own')ownCovered=true;else covered.add(item.el);};
  const value=(item,rule)=> {
    if(item.attribute)return item.el.attrs[item.attribute] ?? '';
    let html=item.el.inner || '';
    if(item.selector==='@own')for(const c of [...item.el.children].reverse()) html=html.slice(0,c.at)+html.slice(VOID.has(c.tag)?c.openEnd:c.end+(`</${c.tag}>`).length);
    const ignore=[].concat(rule.exclude || []);
    for(const selector of ignore)for(const n of select(dom,selector).reverse())if(n.at>=item.el.openEnd && n.end<=item.el.end)html=html.slice(0,n.at-item.el.openEnd)+' '.repeat(n.end-n.at)+html.slice(n.end-item.el.openEnd);
    let result=text(html);if(rule.trimColon)result=result.replace(/[:：]\s*$/,'');if(rule.strip)result=result.replace(new RegExp(rule.strip,'g'),'');return result;
  };
  function assignText(rule) {
    let targets=sourceMatches(rule.target,'TEXT'), values=get(rule);
    if(!rule.repeat){targets=targets.slice(0,1);values=values.slice(0,1);}
    if(rule.required && !values.length)issues.push('缺少文字区域 '+JSON.stringify(rule.from));
    if(values.length>targets.length)issues.push('文字槽位不足 '+JSON.stringify(rule.from));
    targets.forEach((n,i)=>{const item=values[i];touched.add(n.id);commands.push({targetNodeId:n.id,kind:'text',characters:item?value(item,rule):'',visible:!!item,...(item?{source:location(item)}:{})});if(item)mark(item);});
  }
  for(const rule of spec.texts || [])assignText(rule);
  for(const rule of spec.richTexts || []){
    const target=sourceMatches(rule.target,'TEXT')[0], item=get(rule)[0];
    if(!target || !item){if(rule.required)issues.push('缺少富文本目标或内容');continue;}
    const characters=value(item,rule),ranges=[];
    for(const [i,n]of select(dom,rule.highlight).entries())if(n.at>=item.el.openEnd&&n.end<=item.el.end){const prefix=decode(inner.slice(item.el.openEnd,n.at).replace(/<[^>]+>/g,'')).replace(/\s+/g,' ').trimStart();const start=prefix.length;const length=text(n.inner).length;ranges.push({start,end:start+length,source:{selector:rule.highlight,index:i}});}
    touched.add(target.id);commands.push({targetNodeId:target.id,kind:'text',characters,visible:true,ranges,source:location(item)});mark(item);
  }
  for(const rule of spec.images || []) {
    let targets=sourceMatches(rule.target), values=get(rule);if(!rule.repeat){targets=targets.slice(0,1);values=values.slice(0,1);}
    if(rule.required&&!values.length)issues.push('缺少图片区域 '+JSON.stringify(rule.from));
    for(let i=0;i<targets.length;i++){
      const n=targets[i],item=values[i];touched.add(n.id);if(!item){commands.push(n.id===template.id?{targetNodeId:n.id,kind:'image',value:null}:{targetNodeId:n.id,kind:'visibility',visible:false});continue;}
      const image=item.el.attrs.src || item.el.attrs['data-src'] || (item.el.attrs.style||'').match(/background-image\s*:\s*url\(["']?([^)'"\s]+)["']?\)/i)?.[1];
      if(!image){if(!rule.sourceOptional)issues.push('图片区域没有可读取的 src/background-image：'+JSON.stringify(rule.from));continue;}
      commands.push({targetNodeId:n.id,kind:'image',value:image,visible:true,source:location(item)});if(item.el.tag==='img')mark(item);
    }
  }
  for(const rule of spec.instances || []) {
    let targets=sourceMatches(rule.target,'INSTANCE'), values=get(rule);
    if(!rule.repeat){targets=targets.slice(0,1);values=values.slice(0,1);}
    if(rule.required&&!values.length)issues.push('缺少子组件 '+JSON.stringify(rule.from));
    if(values.length>targets.length)issues.push('子组件槽位不足 '+JSON.stringify(rule.from)+' '+values.length+'/'+targets.length);
    targets.forEach((n,i)=>{
      usedInstances.add(n.id);const item=values[i];
      if(!item){children.push({targetNodeId:n.id,targetName:n.n,visible:false});return;}
      if(item.el===dom.root && !rule.delegate){issues.push('自身委托缺少明确目标母版');return;}
      const r=rule.asset?{variant:{componentKey:assetKey(item.el.raw+' '+item.el.inner)},props:{},overrides:{},children:[],nodes:[],problems:[]}:resolveChild(item.el,rule.delegate,innerAt,rule.addClasses);
      if(!r?.variant?.componentKey || r.problems?.length || r.composition){issues.push('子组件不能整件映射 '+JSON.stringify(rule.from)+': '+(r?.composition||r?.problems?.join('；')||'未登记对应绑定/资源'));return;}
      children.push({targetNodeId:n.id,targetName:n.n,visible:true,key:r.variant.componentKey,props:r.props,overrides:r.overrides,children:r.children||[],nodes:r.nodes||[],source:location(item)});mark(item);
      // Opt in only when the parent must expose a nested component's real Slot content.
      if(rule.forwardSlotContent)holes.push(...(r.holes||[]));
    });
  }
  for(const rule of spec.boxes || []) {
    let targets=sourceMatches(rule.target),values=get(rule);if(!rule.repeat){targets=targets.slice(0,1);values=values.slice(0,1);}
    if(rule.required&&!values.length)issues.push('缺少几何区域 '+JSON.stringify(rule.from));
    if(values.length>targets.length)issues.push('几何目标数量不足 '+JSON.stringify(rule.from));
    targets.forEach((n,i)=>{const item=values[i];if(item){commands.push({targetNodeId:n.id,kind:'box',visible:true,source:location(item),properties:rule.properties||['bounds','fills','strokes','cornerRadius']});if(!text(item.el.inner))mark(item);}else commands.push({targetNodeId:n.id,kind:'visibility',visible:false});});
  }
  if(spec.table){
    const heads=select(dom,'thead th'),rows=select(dom,'tbody > tr'),targets=source.filter(n=>n.role==='table-cell');
    const columns=Math.max(...targets.map(n=>n.column))+1,capacity=Math.max(...targets.map(n=>n.row));
    if(!heads.length||heads.length>columns||rows.length>capacity)issues.push('表格行列超出真实母版容量');
    if(rows.some(r=>r.children.length!==heads.length)||[...heads,...rows.flatMap(r=>r.children)].some(n=>Number(n.attrs.colspan||1)!==1||Number(n.attrs.rowspan||1)!==1))issues.push('表格含不规则或合并单元格，不能套用矩形母版');
    for(const n of targets){
      usedInstances.add(n.id);const el=n.row===0?heads[n.column]:rows[n.row-1]?.children[n.column];
      if(!el){children.push({targetNodeId:n.id,targetName:n.n,visible:false});continue;}
      const result=resolveChild(el,null,innerAt);
      if(!result?.variant?.componentKey||result.composition||result.problems?.length){issues.push('表格单元格不可整件映射 '+n.row+','+n.column);continue;}
      const selector=n.row===0?'thead th':'tbody > tr:nth-child('+n.row+') > td';const index=n.column;
      children.push({targetNodeId:n.id,targetName:n.n,visible:true,key:result.variant.componentKey,props:result.props,overrides:result.overrides,children:result.children||[],nodes:result.nodes||[],source:{selector,index}});covered.add(el);
    }
    for(const n of source.filter(n=>n.role==='table-column'))commands.push({targetNodeId:n.id,kind:'visibility',visible:n.column<heads.length});
  }
  for(const rule of spec.constraints||[]){
    const items=get(rule);
    if(rule.max!==undefined&&items.length>rule.max)issues.push('结构数量超出真实容量 '+rule.from);
    if(rule.allowed&&items.some(i=>!rule.allowed.includes(i.el.attrs[rule.attribute]||'')))issues.push('母版不能表达控件值 '+rule.from);
  }
  for(const rule of spec.slots || []){
    const target=sourceMatches(rule.target,'SLOT')[0],item=get(rule)[0];
    if(!target||!item){issues.push('缺少真实 SLOT 或内容区域');continue;}
    commands.push({targetNodeId:target.id,kind:'slot',source:location(item)});holes.push([innerAt+item.el.openEnd,innerAt+item.el.end]);mark(item);
  }
  if(spec.range){
    const rule=spec.range,inputs=get({from:rule.from}),track=sourceMatches({role:'range-track'})[0],fill=sourceMatches({role:'range-fill'})[0],thumbs=sourceMatches({role:'range-thumb'});
    if(!inputs.length || inputs.length!==thumbs.length || !track || !fill)issues.push('滑块控件数量与真实母版不一致');
    else {
      const min=Number(inputs[0].el.attrs.min ?? 0),max=Number(inputs[0].el.attrs.max ?? 100);
      const values=inputs.map(i=>Number(i.el.attrs.value ?? (min+max)/2));
      if(!Number.isFinite(min)||!Number.isFinite(max)||max<=min||values.some(v=>!Number.isFinite(v)))issues.push('滑块 Min/Max/Value 非法');
      else {commands.push({targetNodeId:fill.id,kind:'range',trackNodeId:track.id,thumbNodeIds:thumbs.map(t=>t.id),min,max,values,ratios:values.map(v=>Math.max(0,Math.min(1,(v-min)/(max-min)))),source:inputs.map(location),trackSource:{selector:rule.trackSelector||'.gj-slider-track',index:0}});inputs.forEach(mark);get({from:rule.trackSelector||'.gj-slider-track'}).forEach(mark);}
    }
  }
  // Literal punctuation and fixed artwork must be explicitly retained. All other placeholder text/instances are hidden.
  for(const n of source){
    if(n.t==='TEXT'&&!touched.has(n.id)&&!spec.keepTexts?.includes(n.n))commands.push({targetNodeId:n.id,kind:'text',characters:'',visible:false});
    if(n.t==='INSTANCE'&&!usedInstances.has(n.id)&&!spec.keepInstances?.includes(n.set))children.push({targetNodeId:n.id,targetName:n.n,visible:false});
  }
  for(const rule of spec.visibility || []) {
    const shown=get(rule).length>0;for(const n of sourceMatches(rule.target))commands.push({targetNodeId:n.id,kind:'visibility',visible:shown});
  }
  for(const selector of spec.ignoreHTML || [])for(const n of select(dom,selector))covered.add(n);
  // Check business text and controls left outside every mapped region. Never silently discard a new field/action.
  const isCovered=n=>{for(let p=n;p;p=p.parent)if(covered.has(p))return true;return false;};
  let remaining=inner;
  if(ownCovered){let cursor=0;for(const n of dom.root.children){remaining=remaining.slice(0,cursor)+' '.repeat(n.at-cursor)+remaining.slice(n.at);cursor=VOID.has(n.tag)?n.openEnd:n.end+(`</${n.tag}>`).length;}remaining=remaining.slice(0,cursor)+' '.repeat(Math.max(0,remaining.length-cursor));}
  const top=[...covered].filter(n=>n!==dom.root&&!isCovered(n.parent)).sort((a,b)=>b.at-a.at);
  if(covered.has(dom.root))remaining='';else for(const n of top){const end=VOID.has(n.tag)?n.openEnd:n.end+(`</${n.tag}>`).length;remaining=remaining.slice(0,n.at)+' '.repeat(end-n.at)+remaining.slice(end);}
  if(spec.strictText!==false && text(remaining))issues.push('存在未覆盖的业务文字：'+text(remaining).slice(0,90));
  const wrapperControls=new Set((spec.controls || []).flatMap(s=>select(dom,s)));
  if(spec.strictControls!==false && dom.all.some(n=>['input','select','textarea','button'].includes(n.tag)&&!isCovered(n)&&!wrapperControls.has(n)))issues.push('存在未覆盖的交互控件');
  if(dom.all.some(n=>['svg','path','rect','circle','ellipse','polygon','polyline','line','canvas','img','video'].includes(n.tag)&&!isCovered(n)))issues.push('存在未覆盖的图片、媒体或数据图形');
  return {nodes:commands,children,issues,holes};
}
module.exports={parse,select,plan,decode,text};
