'use strict';

// Browser functions are serialized by Playwright. Never evaluate code from a plan.
const fields = [
  'fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','fontVariantNumeric','textAlign',
  'color','backgroundColor','opacity','boxShadow','borderRadius','objectFit','alignItems',
  'justifyContent','columnGap','rowGap','flexDirection','gridAutoFlow','position',
  ...['Top','Right','Bottom','Left'].flatMap(s=>['padding'+s,'margin'+s,'border'+s+'Width','border'+s+'Style','border'+s+'Color'])
];
function collect({scope,mapping,selectors,fields,attributes=[],inputs=[],simulate=[]}) {
  const root = scope ? document.querySelector(scope) : document.body;
  if(!root || (scope && document.querySelectorAll(scope).length!==1)) throw Error('无法唯一定位区域 '+scope);
  const issues=[], named=new Map(), result=[];
  for(const [name,selector] of Object.entries(mapping)){
    const hits=document.querySelectorAll(selector);
    if(hits.length!==1)issues.push('无法唯一定位 '+name+' '+selector);
    else named.set(hits[0],name);
  }
  const path = el => {
    const parts=[];
    for(let e=el;e&&e!==document.documentElement;e=e.parentElement){
      if(e.id && document.querySelectorAll('#'+CSS.escape(e.id)).length===1){
        parts.unshift('#'+CSS.escape(e.id));break;
      }
      parts.unshift(e.localName+':nth-child('+([...e.parentElement.children].indexOf(e)+1)+')');
    }
    return parts.join('>');
  };
  const shape = e => e.getAttribute('role') || [...e.classList].find(c=>/^gj-/.test(c)) || e.localName;
  const frames=new Map();
  const box=e=>{
    const r=e.getBoundingClientRect();
    return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height};
  };
  const read=(style,keys)=>Object.fromEntries(keys.map(k=>[k,style[k]]));
  // Keep invisible controls and sibling order for :has(), :nth-child() and state selectors.
  // Only the visible subset becomes evidence. No innerHTML, business text or resource URLs.
  const structure=[],ids=new Map(),allowed=new Set([...attributes,'role','type','disabled','checked','hidden','dir',
    'aria-selected','aria-checked','aria-disabled','aria-expanded','aria-pressed','aria-current']);
  for(const el of [document.body,...document.body.querySelectorAll('*')]){
    if(el.ownerSVGElement)continue;
    const attrs={};
    for(const attr of el.attributes){
      if(!allowed.has(attr.name))continue;
      if(attr.name==='aria-label'||attr.name==='data-tooltip')attrs[attr.name]='';
      else if(/^[a-z0-9_. -]{0,64}$/i.test(attr.value))attrs[attr.name]=attr.value;
    }
    for(const state of ['hover','focus','focus-visible','disabled','checked','active','indeterminate','focus-within'])
      if(el.matches(':'+state))attrs['data-audit-'+state]='';
    for(const rule of simulate)if(el.matches(rule.selector))attrs['data-audit-'+rule.state]='';
    const parent=ids.get(el.parentElement);
    const cls=[...el.classList];
    const owner=cls.map(c=>selectors[c]).find(Boolean);
    ids.set(el,structure.length);
    structure.push({parent,tag:el.localName,cls,attrs,component:owner||structure[parent]?.component,
      text:!![...el.childNodes].some(n=>n.nodeType===3&&n.nodeValue.trim())});
  }
  for(const el of [root,...root.querySelectorAll('*')]){
    if(el.ownerSVGElement || ['SCRIPT','STYLE','LINK','TEMPLATE','NOSCRIPT'].includes(el.tagName))continue;
    const rect=box(el), cs=getComputedStyle(el);
    if(!rect.width||!rect.height||cs.visibility==='hidden'||el.closest('[hidden]')||!el.checkVisibility({opacityProperty:true}))continue;
    let ancestor=el.parentElement;
    while(ancestor&&!frames.has(ancestor))ancestor=ancestor.parentElement;
    const parent=frames.get(ancestor);
    const anchor=named.get(el)||el.dataset.uiId||el.dataset.testid||el.id;
    const key=anchor?'@'+anchor:(parent?.key||'')+'/'+shape(el);
    const props=read(cs,fields);
    for(const s of ['Top','Right','Bottom','Left'])if(cs['border'+s+'Style']==='none')delete props['border'+s+'Color'];
    const textNodes=[...el.childNodes].filter(n=>n.nodeType===3&&n.nodeValue.trim());
    const editable=el.matches('textarea,input:not([type=range],[type=checkbox],[type=radio],[type=color],[type=hidden])');
    const text=editable?!!(el.value||el.placeholder):!!textNodes.length||el.matches('select');
    const cls=[...el.classList];
    const owner=cls.map(c=>selectors[c]).find(Boolean);
    const shapeNode=structure[ids.get(el)];
    const component=shapeNode?.component||owner||parent?.component;
    const item={key,selector:path(el),parent:parent?.index,tag:el.localName,cls,component,owner,rect,props,text,
      index:result.length,kind:el.getAttribute('role')||el.localName,attrs:{},pseudo:{}};
    // Keep CSS box and transformed visual bounds separate (zoomed preview examples).
    if(cs.boxSizing==='border-box'){
      if(cs.height.endsWith('px'))item.layoutHeight=cs.height;
      if(cs.width.endsWith('px'))item.layoutWidth=cs.width;
    }
    if(!text&&component)item.hasText=!!el.textContent.trim();
    item.heightMode=el.computedStyleMap().get('height')?.toString();
    item.fixed=Object.fromEntries(['width','height'].map(k=>[k,el.computedStyleMap?.().get(k)?.unit==='px']));
    if(text){
      const value=textNodes.map(n=>n.nodeValue).join('');
      item.script=[/[\u3400-\u9fff]/.test(value),/[a-z]/i.test(value),/\d/.test(value)].join();
    }
    if(shapeNode){
      shapeNode.index=item.index;
      item.attrs=shapeNode.attrs;
    }
    for(const {selector,variable} of inputs){
      if(!el.matches(selector))continue;
      const value=cs.getPropertyValue(variable).trim();
      // Never copy a business declaration or an arbitrary Token into the reference stylesheet.
      if(/^(?:\d+\.?\d*|\.\d+)(?:px|rem|cqw)$/.test(value)){
        item.rootSize=parseFloat(getComputedStyle(document.documentElement).fontSize);
        (item.inputs??={})[variable]=value;
        if(value.endsWith('cqw')){
          for(let a=el.parentElement;a;a=a.parentElement){
            const c=getComputedStyle(a);
            if(!/^(inline-size|size)$/.test(c.containerType))continue;
            const width=parseFloat(c.width)-(c.boxSizing==='border-box'?
              ['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].reduce((n,k)=>n+parseFloat(c[k]),0):0);
            if(width>0)item.containerWidth=width;
            break;
          }
        }
      }
    }
    if(parent){
      item.offset={left:rect.x-parent.rect.x,top:rect.y-parent.rect.y,
        centerY:rect.y+rect.height/2-parent.rect.y-parent.rect.height/2};
    }
    if(textNodes.length){
      const range=document.createRange();range.selectNodeContents(textNodes[0]);
      const first=range.getClientRects()[0];
      if(first)item.lineTop=first.top+scrollY-rect.y;
      item.numeric=textNodes.some(n=>/\d/.test(n.nodeValue));
    }
    for(const k of ['::before','::after']){
      const ps=getComputedStyle(el,k);
      if(!['none','normal'].includes(ps.content)&&ps.display!=='none'){
        item.pseudo[k]=read(ps,['height','width','backgroundColor','borderRadius','borderBottomWidth','bottom','top','opacity']);
      }
    }
    if(item.attrs.role==='tablist'){
      item.tabStops=[...el.querySelectorAll('[role=tab]')].filter(t=>t.closest('[role=tablist]')===el&&t.tabIndex===0&&t.getClientRects().length).length;
    }
    if(el.matches('canvas,iframe,video'))item.opaque=true;
    if(el.shadowRoot)item.opaque=true;
    if(el.matches('img')&&el.complete&&!el.naturalWidth)issues.push('图片不可用 '+item.selector);
    frames.set(el,item);result.push(item);
  }
  for(const name of Object.keys(mapping))if(!result.some(o=>o.key==='@'+name))issues.push('目标不可见 '+name);
  if(!result.length)issues.push('无可测对象');
  return {structure,items:result,issues:[...new Set(issues)],canvas:[innerWidth,innerHeight,devicePixelRatio]};
}

// Resolve only properties actually declared by the platform's shared component CSS.
// The reference DOM is inert. It has no business text, scripts, inline overrides or remote resources.
function standards(items){
  const elements=[];
  for(const item of items){
    const tag=/^(div|span|button|a|input|section|article|main|header|footer|nav|ul|li|ol|label|table|tbody|tr|td|th|textarea|p|strong|small|i|b|aside|h[1-6]|body|img|select|option|fieldset|form|em|figure|figcaption|time|dl|dt|dd|details|summary|thead|tfoot|colgroup|col|output|pre|code|blockquote|samp|kbd|article|address|mark|sub|sup|u|del|s|hr|br|picture|source|legend|abbr|caption|menu)$/.test(item.tag)?item.tag:'div';
    const e=tag==='body'?document.body:document.createElement(tag);
    e.className=item.cls.join(' ');
    for(const [key,value] of Object.entries(item.attrs))e.setAttribute(key,value);
    if(item.text)e.append('A');
    if(e!==document.body)(elements[item.parent]||document.body).append(e);
    elements.push(e);
  }

  const indexes=new Map(elements.map((e,i)=>[e,i])), out={};
  const tests=['color','backgroundColor','height','borderRadius','fontSize','fontWeight','lineHeight','paddingLeft','paddingRight','paddingTop','paddingBottom','columnGap','rowGap','borderTopWidth','borderBottomWidth'];
  function apply(rules){
    for(const r of rules){
      if(r.media&&!matchMedia(r.conditionText).matches)continue;
      if(!r.selectorText){if(r.cssRules)apply(r.cssRules);continue}
      if(!r.selectorText.includes('.gj-'))continue;
      const pseudo=r.selectorText.match(/::(before|after)$/)?.[0]||'';
      if(pseudo&&r.selectorText.split(',').some(s=>!s.trim().endsWith(pseudo)))continue;
      const sel=r.selectorText.replace(/::(before|after)/g,'');
      const keys=tests.filter(k=>{
        const value=r.style[k] || (/^(fontSize|fontWeight|lineHeight)$/.test(k)?r.style.font:'');
        if(k==='color'||k==='backgroundColor')return value.includes('var(');
        return value&&!/auto|inherit|unset|normal|%|fit-content|100vh|100vw|^initial/.test(value);
      });
      if(!keys.length)continue;
      let matches;
      try{matches=document.querySelectorAll(sel)}catch{continue}
      for(const e of matches){
        const i=indexes.get(e);
        if(i==null||items[i].index==null||!items[i].component)continue;
        const cs=getComputedStyle(e,pseudo||null);
        if(pseudo&&(cs.display==='none'||['none','normal'].includes(cs.content)))continue;
        for(const k of keys){
          if(pseudo&&k!=='height')continue;
          if(!pseudo&&k==='height'&&(!/px|rem|var\(/.test(r.style.height)||cs.display==='inline'||e.computedStyleMap().get('height')?.unit!=='px'))continue;
          if(!cs[k]||/auto|normal|%/.test(cs[k]))continue;
          (out[items[i].index]??={})[pseudo+k]={value:cs[k],source:r.selectorText,expression:r.style[k]||r.style.font};
        }
      }
    }
  }
  for(const sheet of document.styleSheets)apply(sheet.cssRules);
  return out;
}

async function actualFonts(page,items,owner){
  const session=await page.context().newCDPSession(page);
  try{
    await session.send('DOM.enable');await session.send('CSS.enable');
    let {root}=await session.send('DOM.getDocument',owner?{depth:-1,pierce:true}:{});
    if(owner){
      const index=await owner.evaluate(e=>[...document.querySelectorAll('iframe,frame')].indexOf(e));
      const {nodeIds}=await session.send('DOM.querySelectorAll',{nodeId:root.nodeId,selector:'iframe,frame'});
      if(index<0||!nodeIds[index])return;
      const {node}=await session.send('DOM.describeNode',{nodeId:nodeIds[index],depth:1,pierce:true});
      if(!node.contentDocument?.nodeId)return;
      root=node.contentDocument;
    }
    const pending=items.filter(i=>i.text);
    async function next(){
      while(pending.length){
        const i=pending.pop();
        try{
          const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector:i.selector});
          const {fonts}=await session.send('CSS.getPlatformFontsForNode',{nodeId});
          // Native editors paint text inside Chromium's user-agent shadow DOM.
          if(!fonts.some(f=>f.glyphCount)&&['input','textarea'].includes(i.tag)){
            const {node}=await session.send('DOM.describeNode',{nodeId,pierce:true,depth:-1});
            const ids=[];
            function visit(n){
              if(n.nodeType===1&&n.children?.some(c=>c.nodeType===3))ids.push(n.backendNodeId);
              for(const child of n.children||[])visit(child);
            }
            for(const shadow of node.shadowRoots||[])visit(shadow);
            if(ids.length){
              const rendered=await session.send('DOM.pushNodesByBackendIdsToFrontend',{backendNodeIds:ids});
              for(const id of rendered.nodeIds.filter(Boolean)){
                const result=await session.send('CSS.getPlatformFontsForNode',{nodeId:id});
                fonts.push(...result.fonts);
              }
            }
          }
          i.fonts=[...new Set(fonts.filter(f=>f.glyphCount).map(f=>f.familyName))].sort();
        }catch{i.fonts=[]}
      }
    }
    await Promise.all(Array.from({length:6},next));
  }finally{await session.detach()}
}

module.exports={fields,collect,standards,actualFonts};
