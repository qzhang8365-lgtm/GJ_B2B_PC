'use strict';
// Static single-colour glyphs. Only explicitly declared leaf spans participate.
const fs = require('node:fs');
const path = require('node:path');
const refs = require('./references.cjs');
const root = path.resolve(__dirname,'../..');
const fontDir = path.join(root,'assets/icons/iconfont/font');
const block = /<style data-gj-fill-palette>[\s\S]*?<\/style>\n?/g;
let cache;
function catalog(platform) {
  if (cache) return cache;
  const read = f => JSON.parse(refs.readFileSync(path.join(root,'references',f),'utf8'));
  const names = new Map(read('icons/manifest.json').icons.filter(i=>i.style==='fill').map(i=>[i.name,i.figma?.componentKey]));
  const glyphs = new Map();
  const map=fs.readFileSync(path.join(fontDir,'iconfont-map.js'),'utf8');
  for (const [,name,code] of map.matchAll(/"(icf_[\w.-]+)"\s*:\s*\{\s*"codepoint"\s*:\s*"\\*([EF][0-9A-F]{3})"\s*,\s*"cssClass"\s*:\s*"gj-fill-/g)) {
    if (names.has(name)) glyphs.set(name,{code,key:names.get(name)});
  }
  const tokens=read(platform==='pc'?'tokens/gj-b2b.tokens.json':'tokens/gj-b2b-mobile.tokens.json').color;
  const colors=new Map([...Object.values(tokens.primitive),...Object.values(tokens.semantic)].map(t=>[t.cssVariable,t.resolved||t.value]));
  const font=fs.readFileSync(path.join(fontDir,'fill/GJB2B_general_fill.woff2')).toString('base64');
  return cache={glyphs,colors,font};
}
function fillIcons(html,registry) {
  if (!html.includes('data-gj-fill')) return html;
  const rules = new Set();
  const out=html.replace(block,'').replace(/<!--[\s\S]*?-->|<(script|style|title|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<span\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi,(tag,skip,offset,source)=>{
    if (skip || tag.startsWith('<!--') || !/\sdata-gj-fill\s*=/i.test(tag)) return tag;
    const attrs=new Map();
    for (const m of tag.matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs.set(m[1].toLowerCase(),m[2]??m[3]);
    if (!attrs.has('data-gj-fill')) return tag;
    const name=attrs.get('data-gj-fill'),size=attrs.get('data-gj-size'),token=attrs.get('data-gj-ink');
    const {glyphs,colors}=catalog(registry.platform);
    const glyph=glyphs.get(name),hex=colors.get(token);
    if (!glyph || !/^[0-9a-f]{40}$/.test(glyph.key)) throw Error('填充图标缺少字形或母版 Key：'+name);
    if (registry.tokens[token]?.type!=='COLOR'||!/^#[\da-f]{6}([\da-f]{2})?$/i.test(hex)) throw Error('需要本端已登记的单色 Token：'+token);
    if (!/^(?:[1-9]\d{0,2})(?:\.\d+)?(?:px|rem)$|^0?\.\d+rem$/.test(size)||!parseFloat(size)) throw Error('图标尺寸需指定正数 px 或 rem');
    const palette='--gj-fill-'+hex.slice(1);
    rules.add('@font-palette-values '+palette+'{font-family:GJiconfont;override-colors:0 '+hex+',1 '+hex+'}');
    rules.add('[data-gj-fill][data-gj-ink="'+token+'"]{color:var('+token+');font-palette:'+palette+'}');
    rules.add('[data-gj-fill][data-gj-size="'+size+'"]{width:'+size+';height:'+size+';font-size:'+size+'}');
    const fields={'data-icon':name,'data-gj-variable-tokens':JSON.stringify({color:token}),'data-figma-key':glyph.key,'data-figma-props':'{}','data-figma-overrides':'{}'};
    let result=tag.slice(0,-1);
    for(const [k,v] of Object.entries(fields)) {
      if (!attrs.has(k)) result+=' '+k+"='"+v+"'";
      else if (attrs.get(k).replaceAll('&quot;','"')!==v) throw Error(name+' 图标字段冲突：'+k);
    }
    const text=source.slice(offset+tag.length,offset+tag.length+24);
    if (/^<\/span>/i.test(text)) return result+'>&#x'+glyph.code+';';
    if (!text.startsWith('&#x'+glyph.code+';</span>')&&!text.startsWith(String.fromCharCode(parseInt(glyph.code,16))+'</span>')) throw Error(name+' 仅支持空 span 或已生成的对应字形');
    return result+'>';
  });
  if (!rules.size) return out;
  if(!/<head\b[^>]*>/i.test(out)) throw Error('图标字体内嵌需要 </head>');
  const sheet='<style data-gj-fill-palette>@font-face{font-family:GJiconfont;src:url(data:font/woff2;base64,'+cache.font+') format("woff2")}'+
    'span[data-gj-fill]{display:inline-block;flex:none;font-family:GJiconfont;font-weight:400;font-style:normal;line-height:1;letter-spacing:0;-webkit-text-fill-color:currentColor;background:none;mask:none}'+[...rules].join('\n')+'</style>\n';
  const anchor=/<\/head>|<!-- gj-pc-icons:start -->|<style data-gj-m-icon-preflight>/i;
  if (!anchor.test(out)) throw Error('图标字体内嵌需要 </head>');
  return out.replace(anchor,match=>sheet+match);
}
module.exports={fillIcons,catalog};
