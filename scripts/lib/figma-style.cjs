'use strict';
// Standalone copies ship in the two offline skills. Keep plan serializable for mobile.
function plan(a, platform, cssFields=[], deferChild=false) {
  const key = a['data-figma-key'], child = a['data-gj-style-target'];
  const explicit = a['data-gj-style-fields'];
  if (!key && child === undefined && explicit === undefined) return null;
  if (child !== undefined) {
    if (key || !/^I?\d+:\d+(?:;\d+:\d+)*$/.test(child))
      throw Error('内部样式需要唯一的子图层地址，不能与实例 Key 同层');
  } else if (!/^[0-9a-f]{40}$/.test(key || '') || 'data-figma-compose' in a) {
    if (explicit !== undefined) throw Error('样式字段缺少有效的实例 Key 或子图层地址');
    return null;
  }
  const supported = /^(?:background(?:-color|-image)?|border(?:-(?:top|right|bottom|left))?(?:-(?:color|style|width))?|border(?:-(?:top|bottom)-(?:left|right))?-radius|box-shadow|opacity|padding(?:-(?:top|right|bottom|left|inline|block))?|(?:row-|column-)?gap|align-items|justify-content|color|fill|stroke|stroke-width|font(?:-size|-family|-weight|-style)?|line-height|letter-spacing|text-align|text-decoration|width|height)$/;
  const read = new Set(), inline = Object.create(null);
  if (explicit !== undefined) {
    for (const field of explicit.trim().split(/[\s,]+/)) {
      if (!supported.test(field)) throw Error('不支持的组件样式字段 '+field);
      read.add(field);
    }
  }
  // CSS is the value source. Never infer a library key or override all default styles.
  if (platform === 'mobile' && key && (a.class||'').split(/\s+/).includes('gj-m-navbar'))
    read.add('border-bottom');
  const vars = JSON.parse(a['data-figma-variables'] || '{}');
  for (const field of Object.keys(vars)) {
    if (supported.test(field)) read.add(field);
    if (/^background-image\.stop\[\d+\]$/.test(field)) read.add('background-image');
  }
  if (a['data-figma-text-style-key']) read.add('font');
  // Split declarations only at top level. Quoted strings, CSS functions and
  // data URLs may contain semicolons. Inline values are hints, never CSS to execute.
  const css = a.style || '';
  let start=0, depth=0, quote='';
  for (let i=0;i<=css.length;i++) {
    const c=css[i];
    if (c==='\\') { i++; continue; }
    if (quote) { if (c===quote) quote=''; continue; }
    if (c==='"'||c==="'") { quote=c; continue; }
    if (c==='/' && css[i+1]==='*') {
      const end=css.indexOf('*/',i+2);
      if (end<0) break;
      i=end+1; continue;
    }
    if (c==='(') depth++;
    if (c===')') depth=Math.max(0,depth-1);
    if (depth || (c!==';' && i!==css.length)) continue;
    const declaration=css.slice(start,i).trim().replace(/^(?:\/\*[\s\S]*?\*\/\s*)+/,'');
    start=i+1;
    const sep=declaration.indexOf(':');
    if (sep<1) continue;
    const field=declaration.slice(0,sep).trim().toLowerCase(), value=declaration.slice(sep+1).trim();
    if (!supported.test(field)||!value) continue;
    // Image URLs already travel through image:@self or a nested image command.
    // Replaying them as root fills would paint thumbnails twice.
    if (field.startsWith('background') && /url\s*\(/i.test(value)) continue;
    read.add(field);
    if (value.length<=256 && !/url\s*\(/i.test(value)) inline[field]=value;
    else delete inline[field];
  }
  for(const field of cssFields) {
    if(!supported.test(field))throw Error('不支持的类样式字段 '+field);
    read.add(field);
  }
  if (!read.size) {
    if (child!==undefined && !deferChild) throw Error('子图层缺少样式字段');
    return null;
  }
  return JSON.stringify({v:1,target:child||'@self',read:[...read].sort(),
    ...(cssFields.length ? {css:cssFields} : {}),
    ...(Object.keys(inline).length ? {inline} : {})});
}

const output='data-figma-style-overrides';
const decode=s=>s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,n)=>
  n[0]==='#'?String.fromCodePoint(Number(n.slice(1).replace(/^x/i,'0x'))):
    ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[n.toLowerCase()]);
const escape=s=>s.replace(/&/g,'&amp;').replace(/'/g,'&#39;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function writeStyles(html,platform,delta,probe=false,deferChild=false) {
  let index=0;
  const tags=/<!--[\s\S]*?-->|<(script|style|textarea|title|noscript)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<(\/?[a-z][\w:-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  const attrs=/\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  const stack=[];
  return html.replace(tags,(raw,opaque,name)=>{
    if (!name) return raw;
    const tag=name.toLowerCase();
    if (tag.startsWith('/')) {
      for(let i=stack.length-1;i>=0;i--) if(stack[i].tag===tag.slice(1)){stack.length=i;break;}
      return raw;
    }
    const a=Object.create(null);
    let old;
    if (/data-(?:figma-(?:key|style-overrides)|gj-style-)/i.test(raw)) {
      for(const m of raw.matchAll(attrs)){
        const k=m[1].toLowerCase();
        if (k in a && /^(?:data-figma-key|data-figma-style-overrides|data-gj-style-.*)$/.test(k))
          throw Error('重复的组件样式或地址属性 '+k);
        a[k]=decode(m[2]??m[3]??m[4]??'');
        if(k===output) old=m;
      }
    }
    const id=(a['data-figma-key'] || 'data-gj-style-target' in a) ? ++index : 0;
    const next=plan(a,platform,delta?.[id]||[],probe || deferChild);
    let targets=stack.at(-1)?.targets;
    const child=a['data-gj-style-target'];
    if(child!==undefined) {
      if(!targets || targets.has(child)) throw Error('子图层样式缺少父实例或目标重复 '+child);
      targets.add(child);
    }
    if(a['data-figma-key']) targets=/^[a-f0-9]{40}$/.test(a['data-figma-key']) ? new Set() : null;
    if(!/^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(tag)&&!raw.endsWith('/>'))
      stack.push({tag,targets});
    if(old) {
      let value;
      try { value=JSON.parse(a[output]); } catch {}
      if(value?.v!==1 || !Array.isArray(value.read) || typeof value.target!=='string') throw Error('无法识别的样式覆盖版本或 JSON，保留原文件');
      raw=raw.slice(0,old.index)+raw.slice(old.index+old[0].length);
    }
    if (probe && id) raw=raw.replace(/\/?>$/,end=>' data-gj-style-probe="'+id+'"'+end);
    return next ? raw.replace(/\/?>$/,end=>" "+output+"='"+escape(next)+"'"+end) : raw;
  });
}
module.exports={plan,writeStyles};

// Browser-side reference extraction. Read the final CSS, including responsive
// units, cascade, !important and CSS variables. Do not execute inline hints.
function collectStyles(doc=document) {
  const results=[];
  for(const el of doc.querySelectorAll('[data-figma-style-overrides]')){
    const meta=JSON.parse(el.getAttribute('data-figma-style-overrides'));
    const root=el.closest('[data-figma-key]');
    if(!root || meta.v!==1 || (meta.target==='@self')!==(el===root)) throw Error('Invalid style target');
    const css=doc.defaultView.getComputedStyle(el);
    const sides=['top','right','bottom','left'];
    const expand=field=>{
      if(field==='font')return ['font-family','font-weight','font-size','font-style','line-height'];
      if(field==='background')return ['background-color','background-image','background-position','background-size','background-repeat'];
      if(field==='border-radius')return ['top-left','top-right','bottom-right','bottom-left'].map(k=>'border-'+k+'-radius');
      if(field==='padding')return sides.map(k=>'padding-'+k);
      if(field==='gap')return ['row-gap','column-gap'];
      if(/^border(?:-(top|right|bottom|left))?$/.test(field)){
        const edges=field==='border'?sides:[field.slice(7)];
        return edges.flatMap(edge=>['color','width','style'].map(k=>'border-'+edge+'-'+k));
      }
      if(/^border-(width|style|color)$/.test(field))return sides.map(k=>'border-'+k+'-'+field.slice(7));
      return [field];
    };
    const fields=Object.fromEntries(meta.read.flatMap(expand).map(k=>[k,css.getPropertyValue(k)]));
    const variables=JSON.parse(el.getAttribute('data-figma-variables')||'{}');
    results.push({key:root.getAttribute('data-figma-key'),target:meta.target,fields,
      variables,textStyleKey:el.getAttribute('data-figma-text-style-key')});
  }
  return results;
}
module.exports.collectStyles=collectStyles;
if(require.main===module){
  (async()=>{
    const {pathToFileURL}=require('node:url');
    const files=process.argv.slice(2);
    if(!files.length)throw Error('Usage: node scripts/lib/figma-style.cjs page.html [...]');
    const browser=await require('playwright').chromium.launch();
    try{
      for(const file of files){
        const page=await browser.newPage({offline:true,javaScriptEnabled:false});
        await page.goto(pathToFileURL(file).href);
        const width=await page.evaluate(()=>Number(document.documentElement.dataset.gjWidth || document.body.dataset.gjWidth));
        if(!Number.isInteger(width)||width<1||width>8192)throw Error('Missing or invalid data-gj-width: '+file);
        await page.setViewportSize({width,height:900});
        await page.evaluate(()=>document.fonts.ready.then(()=>true));
        const rows=await page.evaluate(collectStyles);
        console.log(JSON.stringify({file,width,rows}));
        await page.close();
      }
    }finally{await browser.close()}
  })().catch(err=>{console.error(err.message);process.exitCode=1});
}
