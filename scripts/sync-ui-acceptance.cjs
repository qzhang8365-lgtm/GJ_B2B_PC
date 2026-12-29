'use strict';
// The standalone source lives beside this script. Mirror only managed files.
const fs=require('node:fs'),path=require('node:path');
const src=path.join(__dirname,'ui-acceptance');
const dest=process.argv[2];
if(!dest || !fs.existsSync(path.join(dest,'scripts/accept-ui.cjs')) ||
  !require(path.resolve(dest,'package.json')).name.includes('mobile')) throw Error('请指定移动端 Skill 根目录');
const target=path.resolve(dest,'scripts/ui-acceptance');
const check=process.argv.includes('--check');
const names=fs.readdirSync(src).filter(n=>/\.(cjs|md)$/.test(n));
if(!check)fs.mkdirSync(target,{recursive:true});
for(const name of names) {
  const file=path.join(target,name);
  const content=fs.readFileSync(path.join(src,name));
  if(check)require('node:assert/strict').ok(fs.existsSync(file)&&content.equals(fs.readFileSync(file)),name+' 不一致');
  else fs.writeFileSync(file,content);
}
console.log(names.length+' 个共用文件'+(check?'一致':'已同步'));
