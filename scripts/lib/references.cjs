'use strict';
// Only resolve files inside this installation. The source checkout has no index.
const fs = require('node:fs');
const resources = require('./general-icons.cjs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const file = path.join(root, 'references/guide-index.json');
const index = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const directories = new Map(), guides = new Map();
for (const name of Object.keys(index)) {
  const dir = path.dirname(path.join(root,name));
  if (!directories.has(dir)) directories.set(dir, []);
  directories.get(dir).push(path.basename(name));
}
function key(input) {
  if (!directories.size || typeof input !== 'string') return;
  const name = path.relative(root,input).split(path.sep).join('/');
  if (Object.hasOwn(index,name)) return name;
}
function readFileSync(input, encoding) {
  const name = key(input);
  if (!name) return resources.read(input, encoding);
  const [guide, offset, size, expected] = index[name];
  if (!/^references\/(?:components\/[\w-]+\/guide|tokens\/sources)\.md$/.test(guide))
    throw Error('非法规范索引 ' + name);
  if (!guides.has(guide)) guides.set(guide, fs.readFileSync(path.join(root,guide)));
  const data = guides.get(guide).subarray(offset,offset+size);
  if (data.length !== size || createHash('sha256').update(data).digest('hex') !== expected)
    throw Error('规范内容与索引不一致 ' + name);
  return encoding ? data.toString(encoding) : Buffer.from(data);
}
function existsSync(input) {
  return !!key(input) || resources.exists(input) || (typeof input==='string' && directories.has(path.resolve(input)));
}
function readdirSync(input, options) {
  const names = directories.get(path.resolve(input));
  if (!names) return resources.readdirSync(input,options);
  const actual = fs.existsSync(input) ? fs.readdirSync(input, options) : [];
  const visible = actual.filter(e=>!['guide.md','sources.md',...names].includes(e.name||e));
  const virtual = names.map(name=> options?.withFileTypes ?
    {name, isFile:()=>true, isDirectory:()=>false, isSymbolicLink:()=>false} : name);
  return visible.concat(virtual).sort((a,b)=>Buffer.compare(Buffer.from(a.name||a),Buffer.from(b.name||b)));
}
function json(input) {return JSON.parse(readFileSync(input,'utf8'));}
module.exports = {readFileSync,existsSync,readdirSync,json,key,packed:!!directories.size};
if (require.main === module) {
  const input = process.argv[2];
  if (!input || !/^(references|preview)\//.test(input) || input.includes('..'))
    throw Error('用法 node scripts/lib/references.cjs references/components/button/rules.md 或 preview/button/index.html');
  process.stdout.write(readFileSync(path.join(root,input)));
}
