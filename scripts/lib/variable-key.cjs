/** Explicit property -> Figma Variable Key handoff. It is not CSS reverse matching. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.resolve(__dirname,'../..');
const KEY=/^[0-9a-f]{40}$/;
function readRegistry(root=ROOT) {
  const dir=path.join(root,'references/tokens'),pc=path.join(dir,'figma-variable-keys.json'),mo=path.join(dir,'gj-b2b-mobile.tokens.json');
  const candidates=[pc,mo].filter(f=>fs.existsSync(f));
  if(candidates.length!==1)throw Error('Cannot locate one platform variable registry');
  const mobile=candidates[0]===mo,doc=JSON.parse(fs.readFileSync(candidates[0],'utf8'));
  const fields=mobile?[...Object.values(doc.color.primitive).map(x=>[x,'COLOR']),...Object.values(doc.color.semantic).map(x=>[x,'COLOR']),...Object.values(doc.dimension).map(x=>[x,'FLOAT'])]:Object.values(doc.variables).map(x=>[x,x.type]);
  const tokens=Object.create(null),keys=new Set();
  for(const [item,type] of fields) {
    const key=item.key||item.figmaKey,token=item.cssVariable;
    if(!/^--[\w-]+$/.test(token)||!KEY.test(key)||keys.has(key)||tokens[token]||!['COLOR','FLOAT'].includes(type))throw Error('Invalid/duplicate registry item: '+token);
    tokens[token]={key,type};keys.add(key);
  }
  return {platform:mobile?'mobile':'pc',tokens};
}
function fieldType(field) {
  const prop=field.replace(/^::(?:before|after)\./,'');
  if(/^(?:color|background-color|border(?:-(?:top|right|bottom|left))?-color|outline-color|fill|stroke|background-image\.stop\[\d+\])$/.test(prop))return 'COLOR';
  if(/^(?:padding(?:-(?:top|right|bottom|left))?|margin(?:-(?:top|right|bottom|left))?|row-gap|column-gap|gap|border(?:-(?:top-left|top-right|bottom-left|bottom-right))?-radius|width|height|min-width|min-height|max-width|max-height)$/.test(prop))return 'FLOAT';
  return null;
}
function resolveBindings(request,registry) {
  if(!request||typeof request!=='object'||Array.isArray(request))throw Error('Variable source must be a property/token object');
  const out=Object.create(null);
  for(const field of Object.keys(request).sort()) {
    const token=request[field],type=fieldType(field),record=registry.tokens[token];
    if(!type||typeof token!=='string'||!record||record.type!==type)throw Error('Unknown or incompatible variable source: '+field+' = '+token);
    out[field]={token,key:record.key,type};
  }
  return out;
}
const decode=s=>s.replace(/&(?:quot|apos|amp|lt|gt|#39|#34);/g,m=>({'&quot;':'"','&apos;':"'",'&amp;':'&','&lt;':'<','&gt;':'>','&#39;':"'",'&#34;':'"'})[m]);
const scan=/<!--[\s\S]*?-->|<(script|style|textarea|title)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<[a-z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
function markVariableKeys(html,registry){
  const issues=[],output=html.replace(scan,(tag,raw)=>{
    if(raw||tag.startsWith('<!--'))return tag;
    const attrs=new Map(),open=/^<[\w:-]+/.exec(tag)[0];
    const pat=/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g;
    for(const m of tag.slice(open.length,-1).replace(/\/\s*$/,'').matchAll(pat)){
      const name=m[1].toLowerCase();
      if(attrs.has(name)&&['data-gj-variable-tokens','data-figma-variables'].includes(name)){issues.push('Duplicate '+name);return tag;}
      attrs.set(name,decode(m[2]??m[3]??m[4]??''));
    }
    const source=attrs.get('data-gj-variable-tokens'),existing=attrs.get('data-figma-variables');
    if(source===undefined&&existing===undefined)return tag;
    try{
      const provided=existing===undefined?null:JSON.parse(existing);
      let request;
      if(source!==undefined)request=JSON.parse(source);
      else {
        if(!provided||Array.isArray(provided)||typeof provided!=='object')throw Error('Invalid variable payload');
        request=Object.fromEntries(Object.entries(provided).map(([f,v])=>[f,v?.token]));
      }
      const canonical=resolveBindings(request,registry);
      if(existing!==undefined){
        if(Object.keys(provided).length!==Object.keys(canonical).length||Object.keys(canonical).some(f=>provided[f]?.key!==canonical[f].key||provided[f]?.type!==canonical[f].type||provided[f]?.token!==canonical[f].token))throw Error('Existing variable Key does not match the selected platform source');
        return tag;
      }
      if(!Object.keys(canonical).length)return tag;
      return tag.replace(/(\/\s*)?>$/,(_,slash)=>" data-figma-variables='"+JSON.stringify(canonical)+"'"+(slash||'')+'>');
    }catch(e){issues.push(e.message);return tag;}
  });
  return {html:output,issues};
}
// Rendered audit verifies the author-selected property and measured CSS value,
// not source-cascade identity or actual Figma binding. No RGB/key guessing.
async function auditRenderedBindings(page,registry){
  await page.evaluate(()=>document.fonts.ready);
  return page.evaluate(reg=>{
    const out=[],rootPx=parseFloat(getComputedStyle(document.documentElement).fontSize);
    const normal=(s)=>s.trim().replace(/\s+/g,' ');
    const asPx=s=>{const m=/^(-?[\d.]+)(px|rem)?$/.exec(s.trim());return m?Number(m[1])*(m[2]==='rem'?rootPx:1):null};
    function split(s){let a=[],start=0,depth=0;for(let i=0;i<s.length;i++){if(s[i]==='(')depth++;if(s[i]===')')depth--;if(s[i]===','&&depth===0){a.push(s.slice(start,i).trim());start=i+1}}a.push(s.slice(start).trim());return a}
    function stop(cs,index){const x=cs.backgroundImage;const m=/^(?:linear|radial)-gradient\((.*)\)$/.exec(x);if(!m)return null;const result=split(m[1]).map(s=>/^(rgba?\([^)]*\)|#[\da-f]+|transparent)(?:\s|$)/i.exec(s)).filter(Boolean);return result[index]?.[1]||null}
    const probe=document.createElement('span');probe.style.cssText='position:fixed;left:-9999px;visibility:hidden;pointer-events:none';document.body.append(probe);
    const color=s=>{if(!s||!CSS.supports('color',s))return null;probe.style.color=s;return normal(getComputedStyle(probe).color)};
    try{
      for(const el of document.querySelectorAll('[data-figma-variables]')){
        const name=el.id||el.getAttribute('data-gj-name')||el.tagName;
        let m;try{m=JSON.parse(el.getAttribute('data-figma-variables'))}catch(e){out.push({name,status:'invalid-payload'});continue}
        for(const [field,v] of Object.entries(m)){
          const expectedKey=reg.tokens[v.token],row={name,property:field,token:v.token,key:v.key,status:'unverified',actual:null,expected:null};
          if(!expectedKey||expectedKey.key!==v.key||expectedKey.type!==v.type){row.status='invalid-key';out.push(row);continue}
          const match=/^(::(?:before|after))\.(.+)$/.exec(field),pseudo=match?.[1],prop=match?.[2]||field,cs=getComputedStyle(el,pseudo||null);
          if(pseudo&&(cs.content==='none'||cs.content==='normal'||cs.display==='none')){row.status='unobserved-state';out.push(row);continue}
          const raw=cs.getPropertyValue(v.token);if(!raw.trim()){row.status='undefined-token';out.push(row);continue}
          const g=/^background-image\.stop\[(\d+)\]$/.exec(prop);
          row.actual=g?stop(cs,Number(g[1])):cs.getPropertyValue(prop);
          if(v.type==='COLOR'){
            row.expected=color(raw);const actual=color(row.actual);row.status=row.expected&&actual?(actual===row.expected?'value-matched':'value-mismatch'):'unverified-expression';
          }else{
            row.expected=asPx(raw);let values=(row.actual||'').trim().split(/\s+/).map(asPx);
            row.status=row.expected!==null&&values.length&&values.every(x=>x!==null)?(values.every(x=>Math.abs(x-row.expected)<0.03)?'value-matched':'value-mismatch'):'unverified-expression';
          }
          out.push(row)
        }
      }
    }finally{probe.remove()}
    return {platform:reg.platform,rootPx,rows:out};
  },registry);
}
module.exports={readRegistry,resolveBindings,markVariableKeys,auditRenderedBindings};
if(require.main===module){
  (async()=>{
    const args=process.argv.slice(2),files=args.filter(a=>!a.startsWith('--')),write=args.includes('--write'),render=args.includes('--render'),registry=readRegistry();
    if(!files.length||write&&render){console.error('Usage: node scripts/lib/variable-key.cjs page.html [--write | --render --width=375]');process.exitCode=2;return;}
    const widthArg=args.find(a=>a.startsWith('--width='));const width=widthArg?Number(widthArg.split('=')[1]):registry.platform==='pc'?1440:375;
    if(!Number.isInteger(width)||width<1||width>8192)throw Error('Invalid viewport width');
    let failures=0,browser;
    try{
      if(render)browser=await require('playwright').chromium.launch();
      for(const file of files){
        const html=fs.readFileSync(file,'utf8'),r=markVariableKeys(html,registry);
        if(r.issues.length){console.error(file,r.issues);failures++;continue;}
        if(r.html!==html){if(write)fs.writeFileSync(file,r.html);else{console.error(file,'Missing variable Key metadata');failures++;continue;}}
        if(render){const page=await browser.newPage({offline:true,viewport:{width,height:900}});
          try{await page.goto(require('node:url').pathToFileURL(path.resolve(file)).href);const result=await auditRenderedBindings(page,registry);
            console.log(JSON.stringify({file,width,...result},null,2));if(!result.rows.length||result.rows.some(x=>x.status!=='value-matched'))failures++;
          }finally{await page.close()}
        }
      }
    }finally{if(browser)await browser.close()}
    process.exitCode=failures?1:0;
  })().catch(e=>{console.error(e);process.exitCode=1});
}
