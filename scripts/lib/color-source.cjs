// Preserve shorthand resets (notably border-image) and expose the exact colour
// to CSSOM readers. Never infer a token from a rendered RGB value.
const simpleVar = /^(?:var\(\s*--[\w-]+\s*(?:,\s*(?:var\(\s*--[\w-]+\s*\)|#[\da-f]{3,8}|transparent|currentColor)\s*)?\))$/i;

function normalizeCSS(css, inline = false) {
  // Consume strings, comments and functions so their punctuation is not
  // mistaken for a declaration separator (including embedded SVG/data URLs).
  let start = 0, depth = 0, last = 0, out = '';
  for (let i = 0; i <= css.length; i++) {
    const c = css[i];
    if (c === '\\') { i++; continue; }
    if (c === '/' && css[i+1] === '*') {
      const end = css.indexOf('*/', i+2);
      if (end < 0) break;
      i = end+1;
      continue;
    }
    if (c === '"' || c === "'") {
      while (++i < css.length && css[i] !== c) if (css[i] === '\\') i++;
      continue;
    }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (depth || (i < css.length && c !== ';' && c !== '}' && c !== '{')) continue;
    const raw = css.slice(start, i);
    start = i+1;
    if (c === '{' || (!inline && i === css.length)) continue;
    const m = raw.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*(border(?:-(?:top|right|bottom|left))?|outline)\s*:\s*(?:[\d.]+(?:px|rem|em)?|thin|medium|thick|var\(--[\w-]+\))\s+(?:solid|dashed|dotted|double)\s+(var\([\s\S]*?\))\s*(!\s*important)?\s*$/i);
    if (!m || !simpleVar.test(m[2])) continue;
    const prop = m[1]+'-color';
    const addition = prop+':'+m[2]+(m[3] || '');
    if (css.startsWith(';'+addition, i)) {
      const after = i+1+addition.length;
      if (after === css.length || /[;}]/.test(css[after])) continue;
    }
    out += css.slice(last, i)+';'+addition;
    last = i;
  }
  return out+css.slice(last);
}

function normalizeHTML(html) {
  // Only edit actual styles. Leave scripts, text examples and serialized data alone.
  return html.replace(/<!--[\s\S]*?-->|<(script|textarea|title|style)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)(<\/\1\s*>)|<[a-z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>/gi,
    (tag, kind, attrs, body, end) => {
      if (kind) {
        if (kind.toLowerCase() !== 'style' || /\btype\s*=\s*["'](?!text\/css["'])/i.test(attrs)) return tag;
        return tag.slice(0,tag.length-body.length-end.length)+normalizeCSS(body)+end;
      }
      if (tag.startsWith('<!--') || !/\sstyle\s*=/i.test(tag)) return tag;
      return tag.replace(/(\sstyle\s*=\s*)(["'])([\s\S]*?)\2|"[^"]*"|'[^']*'/gi,
        (all, prefix, q, value) => prefix ? prefix+q+normalizeCSS(value,true)+q : all);
    });
}

// Opt-in delivery-only helper for a frozen static import page. The caller supplies
// exact selectors, token-backed CSS and expected counts from the inspected page.
// It refuses invisible/absent pseudo-elements, and rolls back if a pixel changes.
// Never use it on the interactive source/preview or guess a token from RGB.
async function prepareStaticColorPlan(page, plan, options = {}) {
  const parts=plan.parts || [], names=new Set();
  for (const part of parts) {
    if (!part.selector || part.selector.includes(',') || !['::before','::after'].includes(part.pseudo) ||
        !/^gj-import-[a-z0-9-]+$/.test(part.className) || names.has(part.className) ||
        !Number.isInteger(part.count) || part.count<1 || typeof part.declarations!=='string' ||
        !/var\(--[\w-]+\)/.test(part.declarations) || /[{}]/.test(part.declarations))
      throw Error('Explicit static color part plan required');
    names.add(part.className);
  }
  // A fresh-page baseline is useful for static exports whose original page's scripts
  // mutate during a second screenshot. It must come from the exact same initial
  // HTML, viewport, browser, font environment and state.
  if (options.baselineScreenshot != null && !Buffer.isBuffer(options.baselineScreenshot)) throw Error('Expected baseline PNG Buffer');
  if (!options.baselineScreenshot) await page.evaluate(()=>document.fonts.ready);
  const before=options.baselineScreenshot || await page.screenshot({animations:'disabled',fullPage:true});
  let added=false;
  try {
    await page.evaluate(({parts,css})=>{
      if(document.querySelector('[data-gj-import-color-plan]')) throw Error('Static color plan already applied');
      const jobs=parts.map(part=>{
        const nodes=Array.from(document.querySelectorAll(part.selector));
        if(nodes.length!==part.count) throw Error('Unexpected match count: '+part.selector);
        for(const node of nodes) {
          const s=getComputedStyle(node,part.pseudo);
          if(s.content==='none'||s.content==='normal'||s.display==='none'||s.visibility==='hidden')
            throw Error('Pseudo-element is not visible: '+part.selector+part.pseudo);
          for(const [,token] of part.declarations.matchAll(/var\((--[\w-]+)\)/g))
            if(!getComputedStyle(node).getPropertyValue(token).trim()) throw Error('Undefined color/geometry token: '+token);
        }
        return {part,nodes};
      });
      const sheet=document.createElement('style');sheet.setAttribute('data-gj-import-color-plan','');
      sheet.textContent=(css||'')+'\n'+parts.map(p=>p.selector+p.pseudo+'{content:none} .'+p.className+'{'+p.declarations+'}').join('\n');
      document.head.append(sheet);
      for(const {part,nodes} of jobs) for(const node of nodes) {
        const el=document.createElement('span');el.className=part.className;
        el.setAttribute('data-gj-import-color-part','');el.setAttribute('aria-hidden','true');
        node.append(el);
      }
    },{parts,css:plan.css||''});
    added=true;
    await page.evaluate(()=>document.fonts.ready);
    const after=await page.screenshot({animations:'disabled',fullPage:true});
    if (!before.equals(after)) throw Error('Static color plan changes rendered pixels; not accepted');
    // Suppress the original visual part rather than merely painting another one over it.
    const valid=await page.evaluate(parts=>parts.every(p=>Array.from(document.querySelectorAll(p.selector)).every(el=>getComputedStyle(el,p.pseudo).content==='none'&&el.querySelector(':scope > .'+p.className))),parts);
    if(!valid) throw Error('Original pseudo-element was not suppressed');
    return {pixelIdentical:true,materialized:parts.reduce((n,p)=>n+p.count,0)};
  } catch(error) {
    if(added) await page.evaluate(()=>{
      document.querySelectorAll('[data-gj-import-color-part],[data-gj-import-color-plan]').forEach(el=>el.remove());
    });
    throw error;
  }
}

module.exports = { normalizeCSS, normalizeHTML, prepareStaticColorPlan };
