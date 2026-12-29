'use strict';
// Resolve only canonical icon paths inside this Skill. Never repair a missing
// project asset by matching its basename, or evaluate the mobile data script.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const dir = path.join(root, 'assets/icons/iconfont');
const mobile = require('../../package.json').name === 'gj-b2b-mobile-design-skill';
const bundle = path.join(dir, '..', mobile ? 'icon-content.js' : 'icon-content.json');
let cache;
function entries() {
  if (cache) return cache;
  const source = fs.readFileSync(bundle, 'utf8');
  const json = mobile ? source.match(/^\s*(?:\/\*[^]*?\*\/\s*)?window\.GJ_ICON_CONTENT\s*=\s*(\{[^]*\})\s*;?\s*$/)?.[1] : source;
  if (!json) throw Error('图标合集格式不正确 ' + bundle);
  const {svg} = JSON.parse(json);
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'references/icons/manifest.json'), 'utf8'));
  const icons = new Map();
  for (const icon of catalog.icons) {
    const file = path.basename(icon.file);
    if (icon.file !== 'iconfont/' + file || !/^icf_[\w.-]+\.svg$/.test(file) ||
        icons.has(file) || typeof svg?.[file] !== 'string' || !/<svg\b/.test(svg[file])) {
      throw Error('图标清单或合集不完整 ' + icon.file);
    }
    icons.set(file, svg[file]);
  }
  if (!icons.size || icons.size !== catalog.count) throw Error('图标数量与清单不符');
  cache = icons;
  return icons;
}
const {createHash} = require('node:crypto');
const groups = mobile ? ['general','fileicon','glassicon','business'] : ['general','fileicon','glassicon'];
groups.push('media');
const packed = new Map();
const iconRoot = path.dirname(dir);
for (const group of groups) {
  const file = path.join(iconRoot, 'packed-'+group+'.js');
  if (!fs.existsSync(file)) continue;
  const prefix = 'window.GJ_PACKED_ICONS=Object.assign(window.GJ_PACKED_ICONS||{},';
  const source = fs.readFileSync(file,'utf8').trim();
  if (!source.startsWith(prefix) || !source.endsWith(');')) throw Error('图标包格式不正确 '+group);
  for (const [name, [digest, encoded]] of Object.entries(JSON.parse(source.slice(prefix.length,-2)))) {
    if (!(group==='media' || name.startsWith('assets/icons/'+group+'/')) ||
        !/^assets\/(icons|images)\/(?:[\w-]+\/)*[\w.-]+\.(svg|png|jpg)$/.test(name))
      throw Error('图标路径不正确 '+name);
    const data = Buffer.from(encoded,'base64');
    if (createHash('sha256').update(data).digest('hex') !== digest) throw Error('图标校验失败 '+name);
    packed.set(path.join(root,name),data);
  }
}
const pages = path.join(root,'preview/pages.js');
const preview = new Map(), children = new Map();
if (fs.existsSync(pages)) {
  const raw = fs.readFileSync(pages,'utf8').trim(), header = 'window.GJ_PAGES=';
  if (!raw.startsWith(header) || !raw.endsWith(';')) throw Error('预览包格式不正确');
  for (const [rel, entry] of Object.entries(JSON.parse(raw.slice(header.length,-1)))) {
    if (!/^preview\/(?:[\w-]+\/)*[\w.-]+\.(html|js)$/.test(rel)) throw Error('预览路径不正确 '+rel);
    preview.set(path.join(root,rel),entry);
  }
}
for (let file of [...preview.keys(),...packed.keys()]) {
  for (let child=file; child!==root; child=path.dirname(child)) {
    const parent=path.dirname(child);
    if (!children.has(parent)) children.set(parent,new Map());
    children.get(parent).set(path.basename(child),child!==file);
  }
}
function canonical(file) {
  const abs = path.resolve(file);
  if (abs.startsWith(root+path.sep)) return abs;
  // The installed directory may be addressed through a symlink, e.g. /tmp on macOS.
  const at=Math.max(abs.lastIndexOf(path.sep+'assets'+path.sep),abs.lastIndexOf(path.sep+'preview'+path.sep));
  if (at<=0) return abs;
  const base=abs.slice(0,at);
  return fs.existsSync(base) && fs.realpathSync(base)===root ? path.join(root,abs.slice(at+1)) : abs;
}
function virtual(file) {
  if (typeof file!=='string' || !/\.(svg|png|jpg|js|html)$/.test(file) || fs.existsSync(file)) return false;
  const abs=canonical(file);
  return packed.has(abs) || preview.has(abs) || (path.dirname(abs)===dir && entries().has(path.basename(abs)));
}
function readdirSync(directory,options) {
  const names=children.get(canonical(directory));
  if (!names) return fs.readdirSync(directory,options);
  const items=fs.existsSync(directory) ? fs.readdirSync(directory,options) : [];
  const present=new Set(items.map(item=>item.name||item));
  for (const [name,isDir] of names) {
    if (present.has(name)) continue;
    items.push(options?.withFileTypes ? {name,isDirectory:()=>isDir,isFile:()=>!isDir,isSymbolicLink:()=>false} : name);
  }
  return items.sort((a,b)=>Buffer.compare(Buffer.from(a.name||a),Buffer.from(b.name||b)));
}
function list(directory) {
  const abs = canonical(directory);
  const names = new Set(fs.existsSync(directory) ? fs.readdirSync(directory) : []);
  if (abs === dir) for (const name of entries().keys()) names.add(name);
  for (const file of packed.keys()) if (path.dirname(file)===abs) names.add(path.basename(file));
  return [...names].sort();
}
function exists(file) { return fs.existsSync(file) || virtual(file) || children.has(canonical(file)); }
function read(file, encoding) {
  if (!virtual(file)) return fs.readFileSync(file, encoding);
  const page=preview.get(canonical(file));
  if (page) {
    if (createHash('sha256').update(page[1]).digest('hex')!==page[0]) throw Error('预览校验失败 '+file);
    return encoding ? Buffer.from(page[1]).toString(encoding) : Buffer.from(page[1]);
  }
  const data = packed.get(canonical(file)) || Buffer.from(entries().get(path.basename(file)));
  return encoding ? data.toString(encoding) : Buffer.from(data);
}
// Static images must be reachable before the end-of-body converter runs.
// Keep the logical URL for key matching, repeated embedding and layer export.
function inlineImages(html, assets) {
  const attr = mobile ? 'data-gj-src' : 'data-gj-pc-src';
  return html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<img\b[^>]*>/gi, tag => {
    if (!/^<img\s/i.test(tag)) return tag;
    const source = tag.match(/\s(src|data-gj-src|data-gj-pc-src)\s*=\s*(["'])([^"']+)\2/ig) || [];
    const original = source.find(item=>item.trimStart().startsWith(attr)) || source.find(item=>/^\ssrc/i.test(item));
    if (!original) return tag;
    const url = original.split(/["']/)[1];
    const key = url.match(/^(?:\.\.?\/|\/)*assets\/((?:images|icons)\/[\w./-]+\.(?:jpg|png|svg))(?:[?#].*)?$/)?.[1];
    if (!key || !assets[key] || /^(?:icons\/iconfont|icons\/animation)\//.test(key)) return tag;
    return tag.replace(/\ssrc\s*=\s*(["'])([^"']*)\1/i, (all,q,src) => {
      if (src !== url && !src.startsWith('data:image/')) return all;
      const origin = original.trimStart().startsWith(attr) ? '' : ' '+attr+'='+q+url+q;
      return origin+' src="'+assets[key]+'"';
    });
  });
}
function serve(file, response) {
  if (!virtual(file)) return false;
  const data=read(file);
  const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
    '.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
  response.writeHead(200, {'Content-Type':mime[path.extname(file)]});
  response.end(data);
  return true;
}
function verify() {
  const icons = entries();
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.svg'));
  if (files.length) {
    if (files.length !== icons.size) throw Error('独立 SVG 不完整，不能打包');
    for (const name of files) {
      if (fs.readFileSync(path.join(dir, name), 'utf8') !== icons.get(name))
        throw Error('独立 SVG 与图标合集不一致 ' + name);
    }
  }
  return icons;
}
module.exports = {dir, readdirSync, previewFiles:()=>[...preview.keys()], list, inlineImages, packedFiles:()=>[...packed.keys()], entries, virtual, read, exists, serve, verify};
if (require.main === module) {
  const icons = verify();
  if (process.argv[2] === '--list') {
    console.log(JSON.stringify([...icons.keys()].map(name => 'assets/icons/iconfont/' + name)));
  } else if (process.argv[2] === '--check') {
    console.log('General SVG', icons.size, 'Additional assets', packed.size, 'OK');
  } else if (process.argv[2] === '--extract' && process.argv.length === 5) {
    const file = process.argv[3];
    const full = path.join(root,file);
    if (icons.has(file)) fs.writeFileSync(process.argv[4],icons.get(file),{flag:'wx'});
    else if (packed.has(full) && file===path.relative(root,full).split(path.sep).join('/')) fs.writeFileSync(process.argv[4],read(full),{flag:'wx'});
    else if (/^assets\/icons\/(?:general|fileicon|glassicon\/png|business)\/(?:[\w-]+\/)*[\w.-]+\.(svg|png)$/.test(file) && exists(full))
      fs.writeFileSync(process.argv[4],read(full),{flag:'wx'});
    else throw Error('请使用清单中的图标名或 assets/icons/ 下的路径');
  } else {
    throw Error('使用 --list、--check 或 --extract <图标名或路径> <新文件路径>');
  }
}
