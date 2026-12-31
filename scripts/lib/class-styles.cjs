'use strict';
// Both skills ship independently. Measure only in a private, script-free document.
// Never reserialize a DOM or execute page scripts to produce the delivery file.
const fs=require('node:fs'),path=require('node:path');
const {writeStyles}=require('./figma-style.cjs');
let browser;
async function closeStyles(){ if(browser){await browser.close();browser=null;} }

function compareRules(library) {
  const elements=[...document.querySelectorAll('[data-gj-style-probe]')];
  const edge=['top','right','bottom','left'];
  const fields=[
    'background-color','background-image','opacity','box-shadow','color','fill','stroke','stroke-width',
    'font-family','font-size','font-style','font-weight','line-height','letter-spacing','text-align',
    'row-gap','column-gap','align-items','justify-content','width','height',
    ...edge.flatMap(s=>['padding-'+s,...['width','style','color'].map(k=>'border-'+s+'-'+k)]),
    ...['top-left','top-right','bottom-left','bottom-right'].map(k=>'border-'+k+'-radius')
  ];
  const freeze=document.createElement('style');
  freeze.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';
  document.head.appendChild(freeze);
  // Match individual library rules, including when a build concatenates
  // its own overrides and the foundation into one style element.
  const base=new Set(), custom=[], seen=new Set();
  function walk(sheet,isBase,inClass=false) {
    if (sheet instanceof CSSStyleSheet) {
      if(seen.has(sheet))return;
      seen.add(sheet);
      if (sheet.ownerNode?.matches('[data-gj-m-icon-preflight],[data-gj-pc-mask-preflight]'))return;
    }
    for (const rule of sheet.cssRules) {
      if(rule instanceof CSSImportRule) {
        if(rule.styleSheet)walk(rule.styleSheet,isBase);
        continue;
      }
      const isClass=inClass || (rule instanceof CSSStyleRule && /\.[\w\\-]|\[\s*class\b/.test(rule.selectorText));
      if(isClass && rule instanceof CSSStyleRule) {
        const id=rule.selectorText+'{'+rule.style.cssText+'}';
        if(isBase)base.add(id);
        else if(!base.has(id))custom.push(rule.style);
      }
      if(rule.cssRules)walk(rule,isBase,isClass);
    }
  }
  for(const css of library){
    const sheet=new CSSStyleSheet();
    sheet.replaceSync(css);walk(sheet,true);
  }
  for(const sheet of document.styleSheets)walk(sheet,false);
  if(!custom.length)return {};
  function sample(el) {
    const css=getComputedStyle(el), typed=el.computedStyleMap();
    const values={};
    for(const field of fields) {
      // auto-sized children must not acquire fixed sizes when only their
      // parent, text or padding changes. Typed OM keeps "auto" and percentages.
      values[field]=field==='width'||field==='height' ? String(typed.get(field)) : css.getPropertyValue(field);
    }
    values['text-decoration']=css.textDecorationLine;
    return values;
  }
  const rendered=elements.map(sample);
  // Leave layout structure, non-class defaults, inline styles, media queries
  // and UA styles intact. Chromium resolves cascades, inheritance and var().
  for(const style of custom) {
    for(const name of [...style]) {
      if(name.startsWith('--') || fields.includes(name) || /^(padding-|border-|text-decoration)/.test(name))
        style.removeProperty(name);
    }
  }
  const output={};
  elements.forEach((el,i)=>{
    const current=rendered[i], before=sample(el);
    const changed=Object.keys(current).filter(k=>{
      if(!current[k] || current[k]===before[k])return false;
      if(k==='background-image' && /url\(/i.test(current[k]+before[k]))return false;
      if(k==='stroke-width' && current.stroke==='none')return false;
      if(k.startsWith('border-')&&k.endsWith('-color')) {
        const width=k.replace(/color$/,'width');
        if(current[width]==='0px' || (current[k]===current.color && before[k]===before.color))return false;
      }
      return true;
    });
    if(changed.length)output[el.dataset.gjStyleProbe]=changed.sort();
  });
  return output;
}

async function withClassStyles(html,platform,file) {
  if(!/<(?:style\b|link\b[^>]*stylesheet)/i.test(html) || !/data-(?:figma-key|gj-style-target)\s*=/i.test(html))
    return writeStyles(html,platform);
  if(/\sdata-gj-style-probe\s*=/i.test(html))throw Error('data-gj-style-probe 是内部测量标记');
  const probe=writeStyles(html,platform,null,true);
  if(!probe.includes(' data-gj-style-probe='))return writeStyles(html,platform);
  const width=Number(probe.match(/<html\b[^>]*\sdata-gj-width\s*=\s*["']?(\d+)/i)?.[1] || (platform==='mobile'?375:1440));
  if(!Number.isInteger(width)||width<1||width>8192)throw Error('无效的 CSS 检查画幅');
  browser ||= await require('playwright').chromium.launch();
  const page=await browser.newPage({javaScriptEnabled:false,offline:true,viewport:{width,height:900}});
  try{
    const origin='http://gj-offline.invalid';
    const entry=origin+require('node:url').pathToFileURL(file).pathname;
    const missing=new Set();
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.url()===entry && req.isNavigationRequest())
        return route.fulfill({contentType:'text/html; charset=utf-8',body:probe});
      if(req.resourceType()==='stylesheet'){
        if(url.origin===origin) {
          const local=decodeURIComponent(url.pathname);
          if(/\.css$/i.test(local)&&fs.existsSync(local)&&fs.statSync(local).isFile())
            return route.fulfill({path:local,contentType:'text/css; charset=utf-8'});
        }
        missing.add(url.pathname);
      }
      return route.abort();
    });
    await page.goto(entry);
    if(missing.size)throw Error('无法离线读取样式表，请内嵌或提供本地 CSS：'+[...missing].join(', '));
    const lib=['tokens','components'].map(n=>fs.readFileSync(path.join(__dirname,'../../assets/styles',
      'gj-b2b-'+(platform==='mobile'?'mobile-':'')+n+'.css'),'utf8'));
    const delta=await page.evaluate(compareRules,lib);
    return writeStyles(html,platform,delta);
  }finally{await page.close();}
}
module.exports={withClassStyles,closeStyles};
