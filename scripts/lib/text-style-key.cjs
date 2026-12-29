/** Explicit Figma text-style handoff metadata; never infer a Key from font metrics. */
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../..');
function readStyles(root = ROOT) {
  const dir = path.join(root, 'references/tokens');
  const files = ['gj-b2b.tokens.json', 'gj-b2b-mobile.tokens.json'].filter(f => fs.existsSync(path.join(dir,f)));
  if (files.length !== 1) throw Error('Cannot identify the single platform token registry');
  return JSON.parse(fs.readFileSync(path.join(dir,files[0]),'utf8')).typography.styles;
}
const keyPattern = /^[0-9a-f]{40}$/;
function blocked(style) {
  return !keyPattern.test(style?.figmaKey || '') ||
    (style.figmaBindingStatus && style.figmaBindingStatus !== 'source-match') ||
    (style.figmaExtractedFontFamily && style.figmaExtractedFontFamily !== style.fontFamily);
}
function markTextStyles(html, styles) {
  const issues = [], byKey = new Map(), knownClasses = new Map();
  for (const [name,style] of Object.entries(styles)) {
    if (style.figmaKey) {
      if (!keyPattern.test(style.figmaKey) || byKey.has(style.figmaKey)) throw Error('Invalid or duplicate text style Key: '+name);
      byKey.set(style.figmaKey,name);
    }
    if (style.cssClass) knownClasses.set(style.cssClass,name);
  }
  const tagPattern = /<!--[\s\S]*?-->|<(script|style|textarea|title)\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/\1\s*>|<[a-z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
  const result = html.replace(tagPattern,(tag,rawTag) => {
    if (rawTag || tag.startsWith('<!--')) return tag;
    const open = /^<[\w:-]+/.exec(tag)[0];
    const attrs = new Map();
    const body = tag.slice(open.length, -1).replace(/\/\s*$/,'');
    const attrPattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\`]+)))?/g;
    for (const m of body.matchAll(attrPattern)) {
      const k=m[1].toLowerCase(), v=m[2] ?? m[3] ?? m[4] ?? '';
      if (attrs.has(k) && ['data-gj-text-style','data-figma-text-style-key'].includes(k)) {
        issues.push('Duplicate '+k); return tag;
      }
      attrs.set(k,v);
    }
    const explicit=attrs.get('data-gj-text-style'), hasName=attrs.has('data-gj-text-style');
    const key=attrs.get('data-figma-text-style-key'), hasKey=attrs.has('data-figma-text-style-key');
    if (!hasName && !hasKey) return tag; // Unmarked content, including class-only, is not silently bound.
    const name=hasName ? explicit : byKey.get(key), style=styles[name];
    const fail=reason => {issues.push(reason+': '+String(name ?? key)); return tag;};
    if (!style || !Object.hasOwn(styles,name)) return fail('Unknown platform text style');
    if (blocked(style)) return fail('Unverified source Key or font-family conflict');
    const classes=(attrs.get('class')??'').split(/\s+/).map(c=>knownClasses.get(c)).filter(Boolean);
    if (classes.some(c=>c!==name)) return fail('Text style class conflicts with explicit declaration');
    if (hasKey && key!==style.figmaKey) return fail('Existing Key conflicts with explicit style');
    return hasKey ? tag : tag.replace(/(\/\s*)?>$/,(_,slash)=>' data-figma-text-style-key="'+style.figmaKey+'"'+(slash||'')+'>');
  });
  return {html:result,issues};
}
module.exports={readStyles,markTextStyles};
if (require.main===module) {
  const args=process.argv.slice(2), write=args.includes('--write'), files=args.filter(x=>!x.startsWith('--'));
  if (!files.length) {console.error('Usage: node scripts/lib/text-style-key.cjs page.html [--write]');process.exit(2);}
  const styles=readStyles();let failures=0;
  for(const file of files) {
    const original=fs.readFileSync(file,'utf8'),out=markTextStyles(original,styles);
    if(out.issues.length) {console.error(file,out.issues.join('\n'));failures++;continue;}
    if(out.html!==original) {
      if(write) fs.writeFileSync(file,out.html); else {console.error(file,'Missing explicit text-style Key');failures++;}
    }
  }
  process.exitCode=failures?1:0;
}
