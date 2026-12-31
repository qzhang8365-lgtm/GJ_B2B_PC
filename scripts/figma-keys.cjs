#!/usr/bin/env node
/*
 * 给 HTML 中已登记 Figma Key 的组件写入导入标记，供 Figma 导入插件按 Key 还原组件实例。
 *
 * 数据来源：references/components/<组件>/schema.json 的 variantSets（变体 Key）与 htmlBinding（类名 → Figma 属性）。
 * 每个命中的组件根元素会被写入：
 *   data-figma-key        该变体自己的 componentKey（importComponentByKeyAsync 直接使用）
 *   data-figma-props      该变体的完整 Figma 变体属性（核对用）
 * htmlBinding 可选字段：rootClass / when / unless / classMap / state / icon / label（TEXT 属性名）/ textLayer（无 TEXT 属性时的文字图层名）
 *   / textMap（TEXT 属性 → 子元素类名）/ boolMap（BOOLEAN 属性 → 条件）/ textPresence / unsupportedClasses。
 * 条件写法：类名 | [属性] | [属性=值] | [属性*=子串] | has:.子类名[属性] | has:标签名[属性] | text~正则 | !条件 | 条件&&条件
 *   | textof:.子类名~正则（第一个该子元素的文字匹配）| precedes:.目标@.祖先（同一祖先内位于目标之前）| in:.祖先类名（组件位于该祖先内，如 Tabs 子项读取外层尺寸）| first-in:.祖先类名 / last-in:.祖先类名（是该祖先内同类组件的第一个/最后一个）。
 * classMap 的属性名不属于本组件真实变体轴、且含 "/" 时（如 TabBadge/Single Digit）写入覆盖项，用于设置嵌套实例的变体属性；没有命中且无 _default 时不写。
 * list：重复子项（如多选标签）按顺序填入母版的固定槽位，写入 "visible:<槽位>"、"<槽位>/text:<图层名>"、"<槽位>/<属性>"；可选 overflow 写入 "+N" 类文字图层。
 * textMap 的取值可写一个或多个候选（数组，取第一个有内容的）：@own（组件自身文字，不含子元素）| .子类名（文字）| 标签名（文字）| 标签名@属性（如 input@value）| 标签名!class（无 class 的该标签，如 Tabs 的文字 span）；末尾加 :n 取第 n 个（如 .gj-date-part:2）。
 * 一个组件集可配置多条 htmlBinding（数组），按顺序匹配。textLayer 可按变体选择：{"Singledigit=true": "9", "_default": "99"}。
 * classMap 按书写顺序取第一个命中的条件；被已标记组件包含的子元素不再单独标记（它是外层实例的一部分）。
 *   data-figma-overrides  文字与图标插槽覆盖：{"Label#..":"文字","Icon#..":"<图标 componentKey>"}
 *                         图标与变体默认图标相同时不写（重复设置同一图标会清掉颜色覆盖）。
 *
 * 用法：node scripts/figma-keys.cjs <页面.html> [更多页面.html] [--check] [--json] [--strict]
 *       node scripts/figma-keys.cjs --coverage [--json|--summary]
 * 默认改写原文件；--check 只校验现有标记是否完整且与当前 schema 一致，不一致时退出码为 1。
 * 只处理静态 HTML；由脚本运行时动态生成的组件不在处理范围内。
 */
const fs = require('node:fs');
const path = require('node:path');
const refs = require('./lib/references.cjs');
const native = require('./figma-native.cjs');

const ROOT = path.resolve(__dirname, '..');
const typographyClasses=new Set(Object.values(require('./lib/text-style-key.cjs').readStyles(ROOT)).map(x=>x.cssClass));
const COMPONENT_ROOT = path.join(ROOT, 'references', 'components');
const MANIFEST = path.join(ROOT, 'references', 'icons', 'manifest.json');
const args = process.argv.slice(2);
const check = args.includes('--check');
const asJson = args.includes('--json');
const strict = args.includes('--strict');
const coverageOnly = args.includes('--coverage');
const pages = args.filter(a => !a.startsWith('--'));
if (!pages.length && !coverageOnly) {
  console.error('用法：node scripts/figma-keys.cjs <页面.html> [更多页面.html] [--check] [--json] [--strict]；或 --coverage [--json]');
  process.exit(2);
}

// ---------- 读取登记数据 ----------
const bindings = [];
const schemas = [];
const catalogKeys = new Map();
const cssIconSources = new Map();
const css = fs.readFileSync(path.join(ROOT, 'assets/styles/gj-b2b-components.css'), 'utf8');
for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const source = rule[2].match(/--gj-icon\s*:\s*url\(([^)]+)\)/);
  if (!source) continue;
  for (const selector of rule[1].split(',')) {
    const simple = selector.trim().match(/^\.([\w-]+)$/);
    if (simple) cssIconSources.set(simple[1], source[1]);
  }
}
for (const dir of fs.readdirSync(COMPONENT_ROOT)) {
  const file = path.join(COMPONENT_ROOT, dir, 'schema.json');
  if (!refs.existsSync(file)) continue;
  const schema = refs.json(file);
  schemas.push(schema);
  for (const [setName, set] of Object.entries(schema.variantSets || {})) {
    if (!set.htmlBinding) continue;
    const index = new Map();
    for (const v of set.variants) index.set(propsKey(v.properties), v);
    for (const html of [].concat(set.htmlBinding)) bindings.push({ component: schema.component, setName, set, html, index, file: path.relative(ROOT, file) });
  }
  for (const [setName, component] of Object.entries(schema.source?.components || {})) {
    for (const name of component.assetFiles || []) catalogKeys.set(name, component.componentKey);
    if (!component.htmlBinding) continue;
    const set = { ...component, variants: [{ componentKey: component.componentKey, nodeId: component.nodeId, properties: {} }] };
    const index = new Map([[propsKey({}), set.variants[0]]]);
    for (const html of [].concat(component.htmlBinding)) bindings.push({ component: schema.component, setName, set, html, index, file: path.relative(ROOT, file) });
  }
}
const iconKeys = new Map();
for (const icon of JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).icons || []) {
  if (icon.figma && icon.figma.componentKey) iconKeys.set(icon.name, icon.figma.componentKey);
}
const fontClassNames = new Map(), fontCodepoints = new Map();
const fontMapText = fs.readFileSync(path.join(ROOT, 'assets/icons/iconfont/font/iconfont-map.js'), 'utf8');
for (const hit of fontMapText.matchAll(/"([^"]+)"\s*:\s*\{\s*"codepoint"\s*:\s*"([A-F0-9]+)"\s*,\s*"cssClass"\s*:\s*"([^"]+)"/g)) {
  if (!iconKeys.has(hit[1])) continue;
  fontClassNames.set(hit[3], hit[1]);
  const namespace = hit[3].startsWith('gj-fill-') ? 'gj-fill' : 'gj-line';
  fontCodepoints.set(namespace + ':' + parseInt(hit[2], 16), hit[1]);
}
const aliasesBlock = fontMapText.match(/window\.ICONFONT_ALIASES\s*=\s*\{([\s\S]*?)\};/)?.[1] || '';
for (const alias of aliasesBlock.matchAll(/'([^']+)'\s*:\s*'([^']+)'/g)) if (iconKeys.has(alias[2])) iconKeys.set(alias[1], iconKeys.get(alias[2]));

// Validate executable routes, not just whether a field exists. Keep one catalog in component schemas.
const registryProblems = [];
for (const schema of schemas) {
  for (const [name, item] of [...Object.entries(schema.variantSets || {}), ...Object.entries(schema.source?.components || {})]) {
    const variants = item.variants || [{ nodeId: item.nodeId, properties: {} }];
    for (const h of [].concat(item.htmlBinding || [])) {
      if (!h.rootClass && !h.rootTag) registryProblems.push(`${schema.component}/${name}: htmlBinding 缺少根选择器`);
      if (h.rootClass && !schema.htmlCoverage?.roots?.includes(h.rootClass)) registryProblems.push(`${schema.component}/${name}: ${h.rootClass} 未登记组件根`);
      if (h.instanceChildren) for (const v of variants) {
        const targets = item.instanceSlots?.[v.nodeId];
        if (!targets || targets.some(t => !t.nodeId || !t.name) || new Set(targets.map(t => t.nodeId)).size !== targets.length) registryProblems.push(`${schema.component}/${name}: ${v.nodeId} 重复槽位地址缺失/冲突`);
      }
      if(h.native)for(const v of variants){
        const t=item.nativeTargets?.[v.nodeId],nodes=t?.nodes||[],ids=new Set(nodes.map(n=>n.id));
        const fail=reason=>registryProblems.push(`${schema.component}/${name}: ${v.nodeId} ${reason}`);
        if(t?.id!==v.nodeId||!nodes.some(n=>n.id===v.nodeId&&n.t==='COMPONENT'))fail('缺少真实母版根地址');
        if(ids.size!==nodes.length||nodes.some(n=>!n.id||!n.n||!n.t))fail('nativeTargets 地址缺失/冲突');
        if(nodes.some(n=>n.id!==v.nodeId&&!ids.has(n.p)))fail('nativeTargets 父节点不存在');
        if(h.native.table){const cells=nodes.filter(n=>n.role==='table-cell');if(!cells.length||new Set(cells.map(n=>n.row+','+n.column)).size!==cells.length)fail('表格行列槽位缺失/冲突');}
        for(const [axis,map]of Object.entries(h.classMap||{})){
          const values=new Set(variants.map(x=>x.properties?.[axis]).filter(x=>x!==undefined));
          if(!values.size){if(!axis.includes('/'))fail('classMap 属性不存在 '+axis);continue;}
          if(Object.values(map).some(value=>!values.has(value)))fail('classMap 含未登记属性值 '+axis);
        }
      }
    }
    if (item.htmlMapping) {
      const mapping = item.htmlMapping;
      if (!mappingKind(item)) registryProblems.push(`${schema.component}/${name}: 处理策略不完整`);
      for (const cls of mapping.roots || []) if (!schema.htmlCoverage?.roots?.includes(cls)) registryProblems.push(`${schema.component}/${name}: ${cls} 未登记组件根`);
      if (mapping.evidence?.nodeId && !variants.some(v => v.nodeId === mapping.evidence.nodeId)) registryProblems.push(`${schema.component}/${name}: 审核证据不属于此母版`);
    }
    if (!mappingKind(item)) registryProblems.push(`${schema.component}/${name}: 未登记自动处理策略`);
  }
}
for (const manifest of ['manifest.json', 'glass-manifest.json', 'file-manifest.json']) {
  for (const icon of JSON.parse(fs.readFileSync(path.join(ROOT, 'references/icons', manifest), 'utf8')).icons || []) {
    if (!icon.figma?.componentKey) continue;
    for (const name of [icon.file, icon.png].filter(Boolean)) catalogKeys.set(name, icon.figma.componentKey);
  }
}

if (coverageOnly) {
  const components = schemas.map(s => {
    const sets = Object.entries(s.variantSets || {});
    const standalone = Object.entries(s.source?.components || {});
    const entries = [...sets.map(([name, value]) => ({ name, value, type: 'set' })), ...standalone.map(([name, value]) => ({ name, value, type: 'standalone' }))];
    const unresolved = entries.filter(({ value }) => !mappingKind(value));
    return {
      component: s.component,
      sets: sets.length,
      variants: sets.reduce((n, [, set]) => n + set.variants.length, 0),
      standalone: standalone.length,
      automaticSets: sets.filter(([, set]) => mappingKind(set) === 'instance').length,
      automaticStandalone: standalone.filter(([, item]) => mappingKind(item) === 'instance').length,
      classifiedSets: sets.filter(([, value]) => mappingKind(value)).length,
      classifiedStandalone: standalone.filter(([, value]) => mappingKind(value)).length,
      strategies: Object.fromEntries(['instance', 'composition', 'part', 'asset'].map(kind => [kind, entries.filter(({ value }) => mappingKind(value) === kind).map(e => e.name)])),
      unresolved: unresolved.map(e => ({ type: e.type, name: e.name })),
      composedRoots: (s.htmlCoverage?.compositions || []).map(c => c.rootClass),
      semanticSelectionSets: sets.filter(([, set]) => !set.htmlBinding).map(([name]) => name),
      iconManifestLookup: s.component === 'Icon',
    };
  });
  const totals = Object.fromEntries(['sets', 'variants', 'standalone', 'automaticSets', 'automaticStandalone', 'classifiedSets', 'classifiedStandalone'].map(k => [k, components.reduce((n, c) => n + c[k], 0)]));
  const result = { components: components.length, ...totals, unresolved: components.reduce((n, c) => n + c.unresolved.length, 0), registryProblems, rows: components };
  if (args.includes('--summary') && !asJson) {
    const {rows,...summary}=result;
    const problems=rows.filter(r=>r.unresolved.length).map(({component,unresolved})=>({component,unresolved}));
    fs.writeSync(1,JSON.stringify({...summary,problems})+'\n');
  } else if (asJson) fs.writeSync(1, JSON.stringify(result, null, 2) + '\n');
  else {
    console.log(`${result.components} 个组件；整件实例映射 ${result.automaticSets}/${result.sets} 个组件集、${result.automaticStandalone}/${result.standalone} 个独立母版；自动处理登记 ${result.classifiedSets}/${result.sets} 个组件集、${result.classifiedStandalone}/${result.standalone} 个独立母版；未处理 ${result.unresolved} 个。组合/内部部件/资源不冒充整件实例。`);
    for (const c of components) console.log(`${c.component}: 组件集 ${c.automaticSets}/${c.sets}，独立母版 ${c.automaticStandalone}/${c.standalone}，组合根 ${c.composedRoots.length}${c.iconManifestLookup ? '，图标按 manifest' : ''}`);
  }
  if (!asJson) for (const problem of registryProblems) console.log('登记错误：' + problem);
  process.exit(result.unresolved || registryProblems.length ? 1 : 0);
}
if (registryProblems.length) { console.error(registryProblems.join('\n')); process.exit(2); }

function mappingKind(value) {
  const definitions = [].concat(value.htmlBinding || []);
  if (definitions.length && definitions.every(h => h && (h.rootClass || h.rootTag))) return 'instance';
  if (value.assetFiles?.length) return 'asset';
  const m = value.htmlMapping;
  return m && ['composition', 'part', 'asset'].includes(m.mode) && m.roots?.length && m.reason ? m.mode : null;
}
function sourceReferences(cls, mode) {
  return schemas.flatMap(s => [...Object.entries(s.variantSets || {}), ...Object.entries(s.source?.components || {})]
    .filter(([, v]) => (v.htmlMapping?.mode === mode && v.htmlMapping.roots.some(c => cls.includes(c)))
      || (mode === 'composition' && [].concat(v.htmlBinding || []).some(h => h.fallbackComposition && cls.includes(h.rootClass))))
    .map(([name, v]) => ({ component: s.component, name, nodeId: v.nodeId, ...(v.componentSetKey ? { componentSetKey: v.componentSetKey } : { componentKey: v.componentKey }), role: mode })));
}
function clearMarkers(tagText) { return tagText.replace(/\sdata-figma-(key|props|overrides|children|nodes|compose|parts)\s*=\s*("[^"]*"|'[^']*')/g, ''); }
function writeMarkers(tagText, want) {
  return clearMarkers(tagText).replace(/(\/?)>$/, Object.entries(want).map(([k, v]) => ` ${k}='${escAttr(v)}'`).join('') + '$1>');
}

function propsKey(p) { return JSON.stringify(Object.keys(p).sort().map(k => [k, p[k]])); }

// ---------- 极简 HTML 扫描 ----------
const START_TAG = /<([a-zA-Z][\w-]*)(\s(?:[^>"']|"[^"]*"|'[^']*')*)?>/g;
function attr(tagText, name) {
  const m = tagText.match(new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i'));
  return m ? (m[2] !== undefined ? m[2] : m[3]) : null;
}
function hasBoolAttr(tagText, name) { return new RegExp('\\s' + name + '(\\s|=|>|/)', 'i').test(tagText); }
function classes(tagText) { return (attr(tagText, 'class') || '').split(/\s+/).filter(Boolean); }
const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source', 'area', 'col', 'embed', 'wbr']);
function scanDOM(html) { return html.replace(/<!--[\s\S]*?-->|<(script|style|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, text => text.replace(/[^\n\r]/g, ' ')); }
function innerOf(html, tagName, contentStart) {
  if (VOID_TAGS.has(tagName.toLowerCase())) return '';
  const re = new RegExp('<(/?)' + tagName + '\\b[^>]*>', 'gi');
  re.lastIndex = contentStart;
  let depth = 1, m;
  while ((m = re.exec(html))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(contentStart, m.index);
  }
  return html.slice(contentStart);
}
function decode(s) { return s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); }
function escAttr(s) { return s.replace(/&/g, '&amp;').replace(/'/g, '&#39;'); }
function innerText(html) { return decode(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(); }
function attrTest(tagText, expr) {
  // expr: name | name=value | name*=value
  const m = expr.match(/^([\w-]+)(?:(\*?=)(.*))?$/);
  if (!m) return false;
  if (!m[2]) return hasBoolAttr(tagText, m[1]) || attr(tagText, m[1]) !== null;
  const v = m[1] === 'src' ? (attr(tagText, 'data-gj-pc-src') || attr(tagText, m[1])) : attr(tagText, m[1]);
  if (v === null) return false;
  return m[2] === '=' ? v === m[3] : v.includes(m[3]);
}
function childTags(inner, cls) {
  const re = new RegExp('<[a-zA-Z][\\w-]*\\s(?:[^>"\']|"[^"]*"|\'[^\']*\')*class\\s*=\\s*["\'][^"\']*\\b' + cls + '\\b[^"\']*["\'](?:[^>"\']|"[^"]*"|\'[^\']*\')*>', 'g');
  return [...scanDOM(inner).matchAll(re)];
}
// 当前正在解析的组件位置（供 in: / first-in: / last-in: 条件使用）；root 为 ".类名" 或 "标签名"
const CTX = { html: '', idx: 0, root: '' };
// sel：".类名"（精确类名）或 "标签名"
function findEls(html, sel) {
  html = scanDOM(html);
  if (sel.startsWith('.')) return childTags(html, sel.slice(1)).filter(h => classes(h[0]).includes(sel.slice(1))).map(h => ({ at: h.index, tag: h[0], name: h[0].match(/^<([a-zA-Z][\w-]*)/)[1] }));
  return [...html.matchAll(new RegExp('<' + sel + '\\b(?:[^>"\']|"[^"]*"|\'[^\']*\')*>', 'gi'))].map(h => ({ at: h.index, tag: h[0], name: sel }));
}
function ancestor(sel) {
  let best = null;
  for (const t of findEls(CTX.html, sel)) {
    if (t.at >= CTX.idx) break;
    const end = t.at + t.tag.length + innerOf(CTX.html, t.name, t.at + t.tag.length).length;
    if (end > CTX.idx) best = { at: t.at, end };
  }
  return best;
}
function siblingPos(sel) {
  const a = ancestor(sel);
  if (!a) return null;
  // 只计该祖先的直接一层同类组件（跳过嵌套在同类组件内的）
  const all = findEls(CTX.html.slice(a.at, a.end), CTX.root).map(t => ({ at: t.at + a.at, end: t.at + a.at + t.tag.length + innerOf(CTX.html, t.name, t.at + a.at + t.tag.length).length }));
  const inside = all.filter(t => !all.some(o => o !== t && o.at < t.at && o.end > t.at)).map(t => t.at);
  return { first: inside[0] === CTX.idx, last: inside[inside.length - 1] === CTX.idx };
}
// 条件：类名 | [属性] | [属性=值] | [属性*=子串] | has:.类名 | has:.类名[属性…] | text~正则
function cond(c, tagText, inner, cls) {
  if (c === '_default') return true;
  if (Array.isArray(c)) return c.every(x => cond(x, tagText, inner, cls));
  if (c.includes('&&')) return c.split('&&').every(x => cond(x.trim(), tagText, inner, cls));
  if (c.startsWith('!')) return !cond(c.slice(1), tagText, inner, cls);
  if (c.startsWith('count:')) { const m = c.slice(6).match(/^(\.[\w-]+)=(\d+)$/); return !!m && findEls(inner, m[1]).length === Number(m[2]); }
  if (c.startsWith('textof:.')) { const [sel, re] = c.slice(7).split('~'); return new RegExp(re).test(pickText(inner, sel)); }
  // precedes:.目标@.祖先：在同一祖先内，本组件位于目标元素之前（如输入框前置附加项）
  if (c.startsWith('precedes:')) { const [target, anc] = c.slice(9).split('@'); const a = ancestor(anc); if (!a) return false; return findEls(CTX.html.slice(a.at, a.end), target).some(t => t.at + a.at > CTX.idx); }
  if (c.startsWith('in:')) return !!ancestor(c.slice(3));
  if (c.startsWith('first-in:')) { const p = siblingPos(c.slice(9)); return !!(p && p.first); }
  if (c.startsWith('last-in:')) { const p = siblingPos(c.slice(8)); return !!(p && p.last); }
  if (c.startsWith('text~')) return new RegExp(c.slice(5)).test(innerText(inner));
  if (c.startsWith('[')) return attrTest(tagText, c.slice(1, -1));
  if (c.startsWith('has:')) {
    const byClass = c[4] === '.';
    const m = c.slice(byClass ? 5 : 4).match(/^([\w-]+)(?:\[(.+)\])?$/);
    if(!m)return native.select(native.parse(inner,tagText),c.slice(4)).length>0;
    const hits = byClass ? childTags(inner, m[1]) : [...scanDOM(inner).matchAll(new RegExp('<' + m[1] + '\\b(?:[^>"\']|"[^"]*"|\'[^\']*\')*>', 'gi'))];
    return m[2] ? hits.some(h => attrTest(h[0], m[2])) : hits.length > 0;
  }
  return cls.includes(c);
}

// textMap 取值：.类名 | 标签名 | 标签名@属性 | 标签名!class
function pickText(inner, src) {
  // @own：只取组件自身的文字，去掉所有子元素（含其中文字）
  if (src === '@own') {
    let t = inner, prev;
    do { prev = t; t = t.replace(/<([a-zA-Z][\w-]*)\b[^>]*>[^<]*<\/\1>/g, ''); } while (t !== prev);
    return innerText(t);
  }
  let hit, attrName = null, nth = 1;
  const nm = src.match(/^(.*):(\d+)$/); if (nm) { src = nm[1]; nth = Number(nm[2]); }
  if (src.startsWith('.')) hit = childTags(inner, src.slice(1)).filter(h => classes(h[0]).includes(src.slice(1)))[nth - 1];
  else {
    const m = src.match(/^([a-zA-Z][\w-]*)(?:@([\w-]+)|(!class))?$/);
    const all = [...inner.matchAll(new RegExp('<' + m[1] + '\\b(?:[^>"\']|"[^"]*"|\'[^\']*\')*>', 'gi'))];
    hit = (m[3] ? all.filter(x => attr(x[0], 'class') === null) : all)[nth - 1];
    attrName = m[2] || null;
  }
  if (!hit) return '';
  if (attrName) return (decode(attr(hit[0], attrName) || '')).trim();
  const tn = hit[0].match(/^<([a-zA-Z][\w-]*)/)[1];
  return innerText(innerOf(inner, tn, hit.index + hit[0].length));
}

// ---------- 组件根元素匹配 ----------
// rootClass：根元素类名；rootTag：根元素标签名（如表格单元格 td / th）
function isRoot(x, tagName, cls) { return x.html.rootTag ? tagName.toLowerCase() === x.html.rootTag : [].concat(x.html.rootClasses || x.html.rootClass).some(c=>cls.includes(c)); }
function rootSel(x) { return x.html.rootTag || '.' + (x.html.rootClass || x.html.rootClasses[0]); }
function matchBinding(tagName, tagText, inner, cls, at) {
  CTX.idx = at;
  const b = bindings.find(x => isRoot(x, tagName, cls) && (CTX.root = rootSel(x))
    && (!x.html.when || cond(x.html.when, tagText, inner, cls))
    && (!x.html.unless || !cond(x.html.unless, tagText, inner, cls)));
  if (b) CTX.root = rootSel(b);
  return b;
}
// 组件内部包含的其他已登记组件（不含嵌套在它们内部的），按出现顺序
function childComponents(inner, innerAt) {
  const out = [], re = new RegExp(START_TAG.source, 'g');
  const scan = scanDOM(inner);
  let m, skipUntil = -1;
  while ((m = re.exec(scan))) {
    if (m.index < skipUntil) continue;
    const tagText = m[0], tagName = m[1], cls = classes(tagText);
    if (!bindings.some(x => isRoot(x, tagName, cls))) continue;
    const cInner = innerOf(inner, tagName, m.index + tagText.length);
    const saved = { ...CTX };
    const b = matchBinding(tagName, tagText, cInner, cls, innerAt + m.index);
    if (b) {
      const r = resolve(b, tagText, cInner, innerAt + m.index + tagText.length);
      out.push({ b, r, at: innerAt + m.index });
      if (r.variant) skipUntil = m.index + tagText.length + cInner.length;
    }
    Object.assign(CTX, saved);
  }
  return out;
}
function iconNameIn(text) {
  const m = text.match(/icf_[A-Za-z0-9_.-]+?(?=\.svg)/) || text.match(/data-(?:icon|gj-pc-icon)\s*=\s*["'](icf_[^"']+)["']/);
  if (m) return m[1] || m[0];
  return (text.match(/\bgj-(?:line|fill)-[\w-]+/g) || []).map(c => fontClassNames.get(c)).find(Boolean) || null;
}
function fontGlyphName(cls, inner) {
  const namespace = cls.find(c => c === 'gj-line' || c === 'gj-fill');
  if (!namespace) return null;
  const t = innerText(inner).replace(/&#x([\da-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)));
  return [...t].length === 1 ? fontCodepoints.get(namespace + ':' + t.codePointAt(0)) || null : null;
}

// ---------- 解析单个组件 ----------
function resolve(b, tagText, inner, innerAt = 0) {
  const cls = classes(tagText);
  const h = b.html, problems = [];
  const codeState = Object.entries(h.compositionClasses || {}).find(([c]) => cls.includes(c));
  const codeCondition = Object.entries(h.compositionWhen || {}).find(([c]) => cond(c, tagText, inner, cls));
  if (codeState || codeCondition) return { props: {}, composition: (codeState || codeCondition)[1], overrides: {}, problems: [], label: innerText(inner), holes: [], children: [] };
  for (const c of cls) if (h.unsupportedClasses && h.unsupportedClasses[c]) problems.push(`${c}：${h.unsupportedClasses[c]}`);
  const props = {};
  const nestedProps = {};
  for (const [figmaProp, map] of Object.entries(h.classMap || {})) {
    if (figmaProp.includes('/') && !b.set.variants.some(v=>Object.hasOwn(v.properties,figmaProp))) {
      const hit = Object.keys(map).find(k => k !== '_default' && cond(k, tagText, inner, cls));
      const v = hit !== undefined ? map[hit] : map._default;
      if (v !== undefined) nestedProps[figmaProp] = v;
      continue;
    }
    const plain = cls.filter(c => map[c] !== undefined);
    const hit = Object.keys(map).find(k => k !== '_default' && cond(k, tagText, inner, cls));
    // 多个类同时命中且没有写明组合条件（a&&b）时提示
    if (new Set(plain.map(c => map[c])).size > 1 && !(hit && hit.includes('&&'))) problems.push(`${figmaProp} 同时命中多个类：${plain.join(' ')}`);
    props[figmaProp] = hit !== undefined ? map[hit] : map._default;
  }
  for (const [property, rule] of Object.entries(h.attrMap || {})) {
    const raw = attr(tagText, rule.attribute);
    props[property] = raw !== null && rule.values && rule.values[raw] !== undefined ? rule.values[raw] : (rule.default ?? props[property]);
    if (raw !== null && rule.values && rule.values[raw] === undefined) problems.push(`${rule.attribute}=${raw}没有对应Figma取值`);
  }
  for (const [property, rule] of Object.entries(h.countMap || {})) {
    const count = rule.components ? childComponents(inner, innerAt).filter(k => rule.components.includes(k.b.component)).length : findEls(inner, rule.selector).length;
    props[property] = rule.values?.[count] ?? rule.default ?? String(count);
  }
  for (const [property, rule] of Object.entries(h.indexMap || {})) {
    const elements = findEls(inner, rule.selector);
    const i = elements.findIndex(e => cond(rule.condition, e.tag, innerOf(inner, e.name, e.at + e.tag.length), classes(e.tag)));
    props[property] = (rule.prefix || '') + String(i < 0 ? (rule.default || elements.length || 1) : i + 1);
  }
  // 按是否含文字决定的变体属性（如 Divider 的 Title）
  if (h.textPresence) {
    const hasText = !!decode(inner.replace(/<[^>]+>/g, '')).trim();
    props[h.textPresence.figmaProperty] = hasText ? h.textPresence.withText : h.textPresence.withoutText;
  }
  // 状态
  const st = h.state;
  let state = 'default';
  if (!st) {} else if (hasBoolAttr(tagText, 'disabled') || cls.includes('is-disabled') || attr(tagText, 'aria-disabled') === 'true') state = 'disabled';
  else if (cls.includes('is-pressed')) state = 'pressed';
  else if (cls.includes('is-hover')) state = 'hover';
  if (st) props[st.figmaProperty] = st[state];
  // 图标位置与图标名
  let iconName = null;
  if (h.icon) {
    const iconRe = new RegExp('<[a-zA-Z][\\w-]*\\s(?:[^>"\']|"[^"]*"|\'[^\']*\')*class\\s*=\\s*["\'][^"\']*\\b' + h.icon.childClass + '\\b[^>]*>', 'g');
    const icons = [...inner.matchAll(iconRe)];
    const text = decode(inner.replace(/<[^>]+>/g, '')).trim();
    let placement = 'none';
    if (h.icon.onlyClass && cls.includes(h.icon.onlyClass)) placement = 'only';
    else if (icons.length && h.icon.figmaProperty) {
      const before = decode(inner.slice(0, icons[0].index).replace(/<[^>]+>/g, '')).trim();
      placement = before ? 'right' : 'left';
      if (!text) problems.push('只有图标没有文字，但未使用 icon-only 类');
    }
    if (icons.length > 1) problems.push(`含 ${icons.length} 个图标，Figma 变体只有一个图标位`);
    if (h.icon.figmaProperty) {
      if (!h.icon.values[placement]) problems.push(`图标位置 ${placement} 在 Figma 无对应变体`);
      props[h.icon.figmaProperty] = h.icon.values[placement];
    }
    if (icons.length) {
      const tn = icons[0][0].match(/^<([a-zA-Z][\w-]*)/)[1];
      iconName = iconNameIn(icons[0][0]) || attr(icons[0][0], 'data-icon') || fontGlyphName(classes(icons[0][0]), innerOf(inner, tn, icons[0].index + icons[0][0].length));
      if (!iconName) problems.push('图标元素未找到 icf_*.svg 图标名');
    }
  }
  const variant = b.index.get(propsKey(props));
  // A fixed-slot master cannot represent an arbitrary-length group. Keep the real DOM and map its children.
  if (!variant && h.fallbackComposition) return { props, composition: h.fallbackComposition, overrides: {}, problems: [], label: innerText(inner), holes: [], children: [] };
  if (!variant) problems.push(`Figma 无此属性组合：${JSON.stringify(props)}`);
  // 覆盖项
  const overrides = { ...nestedProps };
  const children = [];
  let nodes=[],nativeHoles=[];
  if(variant && h.native){
    const template=b.set.nativeTargets?.[variant.nodeId];
    if(!template)problems.push('缺少所选变体的真实 nativeTargets');
    else {
      const planned=native.plan({template,spec:h.native,tagText,inner,innerAt,
        resolveChild:(el,delegate,offset,addClasses)=>{
          const saved={...CTX};let child;
          if(delegate){const [component,setName]=delegate.split('::');child=bindings.find(x=>x.component===component&&x.setName===setName);if(child){CTX.idx=el.at<0?CTX.idx:offset+el.at;CTX.root=rootSel(child);}}
          else child=matchBinding(el.tag,el.raw,el.inner,classes(el.raw),el.at<0?CTX.idx:offset+el.at);
          const proxy=addClasses?.length?el.raw.replace(/\sclass\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,'').replace(/^(<[\w:-]+)/,'$1 class="'+[...classes(el.raw),...addClasses].join(' ')+'"'):el.raw;
          const result=child&&resolve(child,proxy,el.inner,el.at<0?offset:offset+el.openEnd);Object.assign(CTX,saved);return result;
        },assetKey:source=>[...catalogKeys].find(([name])=>source.includes(name))?.[1] || iconKeys.get(iconNameIn(source))});
      if(planned.issues.length)return {props,composition:planned.issues.join('；'),overrides:{},problems:[],label:innerText(inner),holes:[],children:[],nodes:[]};
      children.push(...planned.children);nodes=planned.nodes;nativeHoles=planned.holes;
    }
  }
  if (variant && h.instanceChildren) {
    const definition = h.instanceChildren;
    const targets = b.set.instanceSlots?.[variant.nodeId] || [];
    const kids = childComponents(inner, innerAt).filter(k => !definition.components || definition.components.includes(k.b.component));
    const allowed = targets.filter(t => !definition.layerNames || definition.layerNames.includes(t.name));
    let assigned = allowed.map((target, i) => ({ target, kid: kids[i] }));
    let mismatch = kids.length !== allowed.length;
    if (definition.anchor) {
      const anchor = findEls(inner, definition.anchor)[0];
      const before = anchor ? kids.filter(k => k.at < innerAt + anchor.at) : kids;
      const after = anchor ? kids.filter(k => k.at > innerAt + anchor.at) : [];
      mismatch = !anchor || allowed.length !== 2 || before.length > 1 || after.length > 1;
      assigned = allowed.map((target, i) => ({ target, kid: (i === 0 ? before : after)[0] }));
    }
    if (mismatch && h.fallbackComposition) return { props, composition: h.fallbackComposition, overrides: {}, problems: [], label: innerText(inner), holes: [], children: [] };
    if (mismatch) problems.push(`重复实例数量/位置不一致：HTML ${kids.length} 个，母版 ${allowed.length} 个；不能显示默认占位项`);
    const composedKid = kids.find(k => k.r.composition);
    if (composedKid) return { props, composition: '子项为代码组合态，保留真实结构：' + composedKid.r.composition, overrides: {}, problems: [], label: innerText(inner), holes: [], children: [] };
    assigned.forEach(({target, kid: k}, i) => {
      if (definition.visibilityProperties?.[i]) overrides[definition.visibilityProperties[i]] = !!k;
      if (!k) { if (definition.anchor) children.push({ targetNodeId: target.nodeId, targetName: target.name, visible: false }); return; }
      if (!k.r.variant || k.r.problems.length) { problems.push(`第 ${i + 1} 个子组件：${k.r.problems.join('；') || '没有可用实例映射'}`); return; }
      children.push({ targetNodeId: target.nodeId, targetName: target.name, visible: true, key: k.r.variant.componentKey, props: k.r.props, overrides: k.r.overrides, children: k.r.children || [] });
    });
  }
  for (const [layer, selector] of Object.entries(h.imageMap || {})) {
    const element = findEls(inner, selector)[0];
    if (!element) continue;
    const source = attr(element.tag, 'src');
    if (source) overrides['image:' + layer] = decode(source);
  }
  // Assets are resolved only through the canonical icon manifests, never by a guessed Key.
  for (const [property, selector] of Object.entries(h.assetMap || {})) {
    const element = findEls(inner, selector)[0];
    if (!element) continue;
    const source = decode(element.tag);
    const key = [...catalogKeys].find(([name]) => source.includes(name))?.[1]
      || iconKeys.get(iconNameIn(source));
    if (key) overrides[property] = key;
    else problems.push(`${selector} 的资源未登记可用 Figma Key；不能替换成母版默认图标`);
  }
  // slots：组件内部的其他已登记组件（Tag、TextButton、Input…）按类型依次填入母版中的嵌套实例槽位，
  // 写入 "swap:<槽位>"（换成该子组件对应变体的 componentKey）、"<槽位>/<覆盖键>" 与 "visible:<槽位>"。
  // 子区域：.类名 对应元素的内部（找不到时为 null）
  const region = sels => { const e = [].concat(sels).map(sel => findEls(inner, sel)[0]).find(Boolean); if (!e) return null; const start = e.at + e.tag.length; const body = innerOf(inner, e.name, start); return { inner: body, at: innerAt + start, end: innerAt + start + body.length }; };
  // slotContent：组件的内容插槽（Figma SLOT 属性）。写入 "slot:<SLOT 属性名>": "<HTML 选择器>"，插件把该元素内部转换后放进插槽；
  // 该区域内的已登记组件照常单独标记（不被外层实例吞掉）。
  const holes = [...nativeHoles];
  if (h.slotContent) {
    let prop = h.slotContent.property;
    if (typeof prop === 'object') { const hit = Object.keys(prop).find(k => k !== '_default' && k.split('&&').every(t => { const [p, v] = t.split('='); return props[p] === v; })); prop = hit ? prop[hit] : prop._default; }
    const r = region(h.slotContent.selector);
    if (!r) problems.push(`未找到内容区 ${h.slotContent.selector}`);
    else if (prop) { overrides['slot:' + prop] = [].concat(h.slotContent.selector).find(sel => findEls(inner, sel).length); holes.push([r.at, r.end]); }
  }
  // visibleMap：图层显隐（如无 Footer、无关闭按钮）
  // 值可为条件，或 {"when": "Prop=值", "cond": 条件}（只在该变体存在此图层时写）
  for (const [layer, c] of Object.entries(h.visibleMap || {})) {
    if (typeof c === 'object' && c.when && !c.when.split('&&').every(t => { const [p, v] = t.split('='); return props[p] === v; })) continue;
    overrides['visible:' + layer] = cond(typeof c === 'object' ? c.cond : c, tagText, inner, cls);
  }
  if (h.slots) {
    const kids = [];
    for (const g of h.slots) {
      const r = g.within ? region(g.within) : { inner, at: innerAt };
      if (!r) continue;
      for (const k of childComponents(r.inner, r.at)) if (!kids.some(x => x.at === k.at)) kids.push(k);
    }
    kids.sort((a, b) => a.at - b.at);
    const composedKid = kids.find(k => k.r.composition && !(h.slotsIgnore || []).includes(k.b.component));
    if (composedKid) return { props, composition: '内部槽位为代码组合态，保留真实结构：' + composedKid.r.composition, overrides: {}, problems: [], label: innerText(inner), holes: [], children: [] };
    const used = new Map();
    for (const k of kids) {
      if ((h.slotsIgnore || []).includes(k.b.component)) continue;
      const g = h.slots.find(g => g.components.includes(k.b.component));
      if (!g) { problems.push(`内部的 ${k.b.component}「${k.r.label}」在母版中没有对应槽位`); continue; }
      const n = used.get(g) || 0; used.set(g, n + 1);
      if (n >= g.names.length) { problems.push(`${g.components.join('/')} 有 ${n + 1} 个以上，母版只有 ${g.names.length} 个槽位`); continue; }
      const slot = g.names[n];
      if (!k.r.variant) { problems.push(`槽位 ${slot}：${k.r.problems.join('；')}`); continue; }
      overrides['swap:' + slot] = k.r.variant.componentKey;
      for (const [ok, ov] of Object.entries(k.r.overrides)) overrides[slot + '/' + ok] = ov;
      for (const pr of k.r.problems) problems.push(`槽位 ${slot}：${pr}`);
    }
    // 只对实际用到的槽位组写显隐（未用到的组在该变体中可能不存在）
    for (const g of h.slots) if (used.get(g)) g.names.forEach((slot, i) => { overrides['visible:' + slot] = i < used.get(g); });
  }
  for (const L of [].concat(h.list || [])) {
    const items = childTags(inner, L.items.replace(/^\./, '')).filter(x => classes(x[0]).includes(L.items.replace(/^\./, '')));
    if (!items.length && L.skipWhenEmpty) continue;
    if (items.length > L.slots.length) problems.push(`${L.items} 有 ${items.length} 个，母版只有 ${L.slots.length} 个槽位`);
    L.slots.forEach((slot, i) => {
      const it = items[i];
      overrides['visible:' + slot] = !!it;
      if (!it) return;
      const tn = it[0].match(/^<([a-zA-Z][\w-]*)/)[1];
      const itInner = innerOf(inner, tn, it.index + it[0].length);
      if (L.swapIcon) {
        const name = iconNameIn(it[0] + itInner), key = name && iconKeys.get(name);
        if (key) overrides['swap:' + slot] = key;
        else problems.push(`${L.items} 第 ${i + 1} 个${name ? '图标 ' + name + ' 在 manifest 中没有 Figma componentKey' : '未找到 icf_*.svg 图标名'}`);
      }
      const t = L.text ? pickText(itInner, L.text) : innerText(itInner);
      if (t && L.textLayer) overrides[slot + '/text:' + L.textLayer] = t;
      for (const [prop, map] of Object.entries(L.props || {})) {
        const hit = Object.keys(map).find(k => k !== '_default' && cond(k, it[0], itInner, classes(it[0])));
        const v = hit !== undefined ? map[hit] : map._default;
        if (v !== undefined) overrides[slot + '/' + prop] = v;
      }
    });
    if (L.overflow) {
      const t = pickText(inner, L.overflow.from);
      overrides['visible:' + L.overflow.layer] = !!t;
      if (t) overrides['text:' + L.overflow.layer] = t;
    }
  }
  let labelHtml = inner;
  for (const selector of ['.gj-line', '.gj-fill']) for (const e of findEls(inner, selector).reverse()) {
    const end = e.at + e.tag.length + innerOf(inner, e.name, e.at + e.tag.length).length + ('</' + e.name + '>').length;
    labelHtml = labelHtml.slice(0, e.at) + ' '.repeat(end - e.at) + labelHtml.slice(end);
  }
  const label = innerText(labelHtml);
  for (const [prop, c] of Object.entries(h.boolMap || {})) overrides[prop] = cond(c, tagText, inner, cls);
  const variantTextMap = Object.entries(h.variantTextMap || {}).find(([condition]) => condition.split('&&').every(t => {
    const [p, v] = t.split('='); return props[p] === v;
  }))?.[1];
  const textMap = variantTextMap || h.textMap;
  for (const [prop, sources] of Object.entries(textMap || {})) {
    for (const src of [].concat(sources)) {
      const t = pickText(inner, src);
      if (t) { overrides[prop] = t; break; }
    }
  }
  if (b.component==='Tabs' && b.setName.startsWith('Tabs_item/') && textMap && label) {
    const field = b.setName==='Tabs_item/left-item' ? 'text:Tabs' : 'text:Tab';
    if (Object.hasOwn(textMap,field) && !overrides[field])
      return { props, composition: '页签业务文字覆盖目标未命中，保留 HTML', overrides: {}, problems: [], label, holes: [], children: [], nodes: [] };
  }
  if (textMap) {}
  else if (h.label && label) overrides[h.label] = label;
  // 组件没有 TEXT 属性时，按文字图层名覆盖：键为 "text:<图层名>"，导入插件在实例内找同名 TEXT 图层直接改字
  else if (h.textLayer && label) {
    // textLayer 可为字符串，或按已解析变体属性选择：{"Prop=值": "图层名", "_default": "图层名"}
    let layer = h.textLayer;
    if (typeof layer === 'object') { const hit = Object.keys(layer).find(k => k !== '_default' && k.split('&&').every(t => { const [p, v] = t.split('='); return props[p] === v; })); layer = hit ? layer[hit] : layer._default; }
    if (layer) overrides['text:' + layer] = label;
  }
  // emptyText：组件内没有文字时也写入空字符串（如空表头、空单元格），避免显示母版占位文字
  if (h.emptyText && h.textLayer && !label) {
    let layer = h.textLayer;
    if (typeof layer === 'object') { const hit = Object.keys(layer).find(k => k !== '_default' && k.split('&&').every(t => { const [p, v] = t.split('='); return props[p] === v; })); layer = hit ? layer[hit] : layer._default; }
    if (layer) overrides['text:' + layer] = '';
  }
  if (h.textMap && h.label && label && !Object.keys(h.textMap).includes(h.label)) overrides[h.label] = label;
  if (h.icon && h.icon.slot && iconName) {
    const key = iconKeys.get(iconName);
    const slot = (b.set.iconSlots || []).find(s => s.property === h.icon.slot);
    // 与变体内默认图标相同时不写覆盖：Figma 对实例重复设置同一图标会清掉图标颜色覆盖，退回图标母版颜色。
    if (key && slot && key === slot.componentKey) {}
    else if (key) overrides[h.icon.slot] = key;
    else problems.push(`图标 ${iconName} 在 manifest 中没有 Figma componentKey，无法覆盖插槽`);
  }
  return { props, variant, overrides, problems, iconName, label, holes, children, nodes };
}

// ---------- 主流程 ----------
const {withClassStyles,closeStyles}=require('./lib/class-styles.cjs');
async function generate() {
let failed = false;
const report = [];
for (const page of pages) {
  const abs = path.resolve(page);
  let html = fs.readFileSync(abs, 'utf8');
  // Ignore comments and raw-text elements without changing byte offsets; template literals are not DOM.
  const scanHtml = scanDOM(html);
  const edits = [], items = [], claimed = [], compositions = [];
  const markComposition = (tagText, cls, at, owner, reason, rootClass) => {
    const sources = sourceReferences(cls, 'composition');
    const parts = sourceReferences(cls, 'part');
    const descriptor = { component: owner, mode: 'preserve-dom', sources };
    const want = { 'data-figma-compose': JSON.stringify(descriptor), ...(parts.length ? { 'data-figma-parts': JSON.stringify(parts) } : {}) };
    const line = html.slice(0, at).split('\n').length;
    compositions.push({ line, component: owner, rootClass: rootClass || cls[0], reason, sources });
    const expected = writeMarkers(tagText, want);
    if (check) {
      if (expected !== tagText) items.push({ line, component: owner, key: null, label: '', problems: ['组合元信息缺失/过时或残留实例 Key；重跑脚本更新，内部子组件分别映射'] });
    } else if (expected !== tagText) edits.push([at, tagText.length, expected]);
  };
  let m;
  START_TAG.lastIndex = 0;
  while ((m = START_TAG.exec(scanHtml))) {
    const tagText = m[0], tagName = m[1];
    const cls = classes(tagText);
    if (claimed.some(([a, z, holes]) => m.index > a && m.index < z && !holes.some(([x, y]) => m.index >= x && m.index < y))) continue; // 已被外层组件实例包含（内容插槽区域除外）
    const inner = innerOf(html, tagName, m.index + tagText.length);
    CTX.html = html;
    let b = matchBinding(tagName, tagText, inner, cls, m.index);
    let r;
    // Explicit semantic selection is available for every registered set/standalone; never accept a hand-entered Key.
    const explicit = attr(tagText, 'data-gj-figma');
    if (explicit) {
      const split = explicit.indexOf('::'), componentName = explicit.slice(0, split), setName = explicit.slice(split + 2);
      const schema = schemas.find(s => s.component === componentName);
      const set = schema?.variantSets?.[setName];
      const solo = schema?.source?.components?.[setName];
      let props = {}, problems = [];
      try {
        props = JSON.parse(decode(attr(tagText, 'data-gj-figma-props') || '{}'));
        if (!props || Array.isArray(props) || typeof props !== 'object') throw new Error();
      } catch { props = {}; problems.push('data-gj-figma-props必须是合法JSON对象'); }
      let variant;
      if (set) {
        if (!Object.keys(props).length) variant = set.variants.find(v => v.nodeId === set.defaultVariantId);
        else variant = set.variants.find(v => propsKey(v.properties) === propsKey(props));
      } else if (solo && !Object.keys(props).length) variant = { componentKey: solo.componentKey, properties: {} };
      if (!variant) problems.push(`未登记的Figma组件或属性组合：${explicit}`);
      b = { component: componentName || 'Unknown' };
      r = { variant, props: variant?.properties || props, overrides: {}, problems, label: innerText(inner), holes: [] };
    }
    if (!b) {
      // Leaf icon assets already have canonical keys in the icon manifests.
      const source = [attr(tagText, 'src'), attr(tagText, 'style'), attr(tagText, 'data-gj-pc-src'), attr(tagText, 'data-icon'), attr(tagText, 'data-gj-pc-icon') && `data-gj-pc-icon="${attr(tagText, 'data-gj-pc-icon')}"`, ...cls, ...cls.map(c => cssIconSources.get(c))].filter(Boolean).join(' ');
      const asset = [...catalogKeys].find(([name]) => source.includes(name));
      const generalName = attr(tagText, 'data-icon') || iconNameIn(source) || fontGlyphName(cls, inner);
      const iconKey = asset?.[1] || (generalName && iconKeys.get(generalName));
      if (iconKey && (cls.some(c => /(?:^gj-icon$|^gj-(?:line|fill)(?:-|$)|(?:-icon|-illustration)$)/.test(c)) || tagName.toLowerCase() === 'img')) {
        b = { component: 'Icon' };
        r = { variant: { componentKey: iconKey, properties: {} }, props: {}, overrides: {}, problems: [], label: generalName || asset?.[0] || '', holes: [] };
      }
    }
    if (!b) {
      const owner = schemas.find(s => (s.htmlCoverage?.roots || []).some(c => cls.includes(c)));
      if (!owner) {
        if (strict && cls.some(c => c.startsWith('gj-') && !typographyClasses.has(c))) items.push({ line: html.slice(0, m.index).split('\n').length, component: 'Unknown', label: '', key: null, problems: ['未分类的gj-*结构；须确认它是组件根节点还是内部/布局元素'] });
        continue;
      }
      const composition = (owner.htmlCoverage?.compositions || []).find(c => cls.includes(c.rootClass));
      if (composition) {
        markComposition(tagText, cls, m.index, owner.component, composition.reason, composition.rootClass);
        continue; // Keep the layout/data; children are independently matched.
      }
      items.push({ line: html.slice(0, m.index).split('\n').length, component: owner.component, label: '', key: null, problems: ['库内组件尚无可用HTML映射，不能静默通过'] });
      continue;
    }
    if (!r) r = resolve(b, tagText, inner, m.index + tagText.length);
    if (r.composition) { markComposition(tagText, cls, m.index, b.component, r.composition, b.html.rootClass); continue; }
    claimed.push([m.index, m.index + tagText.length + inner.length, r.holes || []]);
    const line = html.slice(0, m.index).split('\n').length;
    const want = r.variant ? {
      'data-figma-key': r.variant.componentKey,
      'data-figma-props': JSON.stringify(r.variant.properties),
      'data-figma-overrides': JSON.stringify(r.overrides),
      ...(r.children?.length ? { 'data-figma-children': JSON.stringify(r.children) } : {}),
      ...(r.nodes?.length ? { 'data-figma-nodes': JSON.stringify(r.nodes) } : {}),
      ...(sourceReferences(cls, 'part').length ? { 'data-figma-parts': JSON.stringify(sourceReferences(cls, 'part')) } : {}),
    } : null;
    const item = { line, component: b.component, setName:b.setName, label: r.label, props: r.props, key: r.variant && r.variant.componentKey, overrides: r.overrides, children: r.children || [], nodes: r.nodes || [], problems: r.problems };
    if (check) {
      const have = Object.fromEntries(Object.keys(want || {}).map(k => [k, attr(tagText, k)]));
      const decoded = Object.fromEntries(Object.entries(have).map(([k, v]) => [k, v === null ? null : decode(v)]));
      if (!want) item.problems.push('无法解析出 Figma 变体，不能交付');
      else for (const k of Object.keys(want)) if (decoded[k] !== want[k]) item.problems.push(`${k} 缺失或与 schema 不一致`);
      for (const k of ['data-figma-children', 'data-figma-nodes', 'data-figma-compose', 'data-figma-parts']) if (!want?.[k] && attr(tagText, k) !== null) item.problems.push(`${k} 已过时，须重新生成`);
    } else if (want) {
      const next = writeMarkers(tagText, want);
      edits.push([m.index, tagText.length, next]);
    }
    if (item.problems.length) failed = true;
    items.push(item);
  }
  if (!check) for (const [at, len, text] of edits.reverse()) html = html.slice(0, at) + text + html.slice(at + len);
  try {
    const styled = await withClassStyles(html,'pc',abs);
    if (check && styled !== html) throw Error('样式覆盖信息过期，请重新运行 figma-keys.cjs');
    if (!check && (edits.length || styled!==html)) fs.writeFileSync(abs,styled);
  } catch (e) {
    items.push({line:1,component:'Style',label:'组件样式覆盖',problems:[e.message]});
  }
  if (items.some(i => i.problems.length)) failed = true;
  report.push({ page, total: items.length, keyed: items.filter(i => i.key).length, problems: items.filter(i => i.problems.length).length, compositions, items });
}

if (asJson) fs.writeSync(1, JSON.stringify(report, null, 2) + '\n');
else for (const r of report) {
  console.log(`${r.page}：实例候选 ${r.total} 个，写入/校验 Key ${r.keyed} 个，组合容器 ${r.compositions.length} 个（子组件分别匹配），有问题 ${r.problems} 个${check ? '（--check）' : ''}`);
  for (const i of r.items.filter(i => i.problems.length)) console.log(`  第 ${i.line} 行 ${i.component}「${i.label}」：${i.problems.join('；')}`);
}
process.exitCode=failed ? 1 : 0;
}
generate().finally(closeStyles).catch(e=>{console.error(e.message);process.exitCode=1;});
