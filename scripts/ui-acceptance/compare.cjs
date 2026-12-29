'use strict';
const round=n=>Math.round(n*1000)/1000;
const unit=x=>String(x).match(/^(-?[\d.]+)(px)?$/);
function delta(a,b){
  const x=unit(a),y=unit(b);
  if(!x||!y||x[2]!==y[2])return null;
  return round(Number(x[1])-Number(y[1]))+(x[2]||'');
}
function same(a,b){
  const d=delta(a,b);
  return a===b||d==='0px'||d==='0';
}
function conforms(actual,norm){
  if(same(actual,norm.value))return true;
  const difference=delta(actual,norm.value);
  if(difference==null)return false;
  if(norm.min)return parseFloat(difference)>=0;
  return !!norm.precision&&Math.abs(parseFloat(difference))<=norm.precision;
}
function values(item){
  const v={...item.props,height:item.layoutHeight||round(item.rect.height)+'px',width:item.layoutWidth||round(item.rect.width)+'px'};
  for(const [pseudo,styles] of Object.entries(item.pseudo))
    for(const [k,x] of Object.entries(styles))v[pseudo+k]=x;
  if(item.fonts?.length)v.renderedFonts=item.fonts.join(', ');
  for(const [k,x] of Object.entries(item.attrs))if(/^aria-(selected|checked|disabled|expanded|pressed|current)$/.test(k))v[k]=x;
  return v;
}
function index(items){
  const groups=new Map();
  for(const item of items){
    if(!groups.has(item.key))groups.set(item.key,[]);
    groups.get(item.key).push(item);
  }
  return groups;
}
function compare(test,ref,expected={}){
  const checked=new Set(),issues=[], counts={spec:0,design:0,matched:0,unmatched:0,ignoredRepeats:0};
  const a=index(test.items),b=index(ref?.items||[]);
  function add(level,type,detail,item,source,extra={}){
    issues.push({level,type,detail,selector:item?.selector,box:item?.shotBox||item?.rect,referenceSelector:source?.selector,
      referenceBox:source?.shotBox||source?.rect,priority:level==='fail'?'P1':'P2',...extra});
  }
  for(const side of [test,ref].filter(Boolean)){
    for(const detail of side.issues)add('unverified','capture',detail);
    const bySelector=new Map(side.items.map(i=>[i.selector,i]));
    for(const f of side.native?.findings||[]){
      const n=bySelector.get(f.selector);
      const isTest=side===test;
      issues.push({priority:f.level==='fail'?'P1':'P2',...f,type:f.type||'contract',side:isTest?'test':'reference',
        [isTest?'box':'referenceBox']:n?.shotBox||n?.rect||f.box});
    }
  }
  for(const key of Object.keys(expected))if(!a.has('@'+key))add('unverified','expected','缺少指定对象 '+key);
  const comparable=ref&&test.canvas.join()===ref.canvas.join();
  if(ref&&!comparable)add('unverified','canvas','两页业务画幅不一致');
  for(const key of new Set([...a.keys(),...b.keys()])){
    const group=a.get(key)||[], base=b.get(key)||[];
    const repeated=Math.max(group.length,base.length)>1;
    if(comparable&&(!group.length||!base.length)){
      counts.unmatched++;
      add('unverified','pair','待配对 '+key,group[0],base[0]);
    }
    if(comparable&&group.length&&base.length&&repeated){
      const signatures=new Set([...group,...base].map(o=>JSON.stringify([o.kind,o.component,o.attrs['aria-selected'],o.cls.filter(c=>/active|selected|disabled/.test(c))])));
      if(key.startsWith('@')||signatures.size>1){
        add('unverified','pair','存在多个候选，需显式映射 '+key,group[0],base[0]);
        counts.unmatched++;base.length=0;
      }else counts.ignoredRepeats+=Math.abs(group.length-base.length);
    }
    for(const [j,node] of group.entries()){
      const prototype=comparable?base[j]:null;
      const standard={...test.spec[node.index]};
      for(const [name,value] of Object.entries(expected[key.slice(1)]||{}))
        if(key.startsWith('@'))standard[name]={value:String(value),source:'任务明确约束'};
      const dev=values(node),design=prototype?values(prototype):{};
      if(standard.heightMode){
        dev.heightMode=node.heightMode;
        design.heightMode=prototype?.heightMode;
      }
      if(prototype)counts.matched++;
      if(node.opaque)add('unverified','opaque','内部绘制或嵌入区域待复核',node,prototype);
      if(node.frame!=null&&node.text&&!node.fonts?.length&&!issues.some(f=>f.type==='frame-font'))add('review','frame-font','嵌入画幅实际字体待核，已读取 CSS 字体栈',node,prototype);
      if(node.frame==null&&node.text&&!node.fonts?.length)add('review','font','实际字形证据不足',node,prototype);
      const fields=new Set([...Object.keys(standard),...(prototype?[...Object.keys(dev),...Object.keys(design)]:[])]);
      for(const field of fields){
        const norm=standard[field],actual=dev[field],original=design[field];
        let check=Boolean(prototype);
        if(field==='width'||field==='height'){
          // Content-driven geometry is not a visual error unless constrained.
          check=check&&(Boolean(norm)||['img','svg','video','canvas','input'].includes(node.tag)||
            (field==='width'&&node.tag==='body')||node.fixed?.[field]||prototype.fixed?.[field]);
        }
        if(field==='renderedFonts'&&(!actual||!original||node.script!==prototype?.script))check=false;
        if(field==='color'&&!node.text&&!node.component&&!prototype?.text&&!norm)check=false;
        if(!norm&&!check)continue;
        if(norm)counts.spec++;
        if(check)counts.design++;
        const specDiff=norm&&!conforms(actual,norm);
        const designDiff=check&&!same(actual,original);
        const conflict=norm&&check&&!conforms(original,norm);
        if(!specDiff&&!designDiff&&!conflict){checked.add(node.selector+'|'+field);continue}
        const level=(conflict&&!specDiff)||(norm?.advisory&&!designDiff)?'review':'fail';
        add(level,'property',field,node,prototype,{
          standard:norm?.value??null,source:norm?.source,expression:norm?.expression,
          area:norm?.area,context:norm?.context,condition:norm?.min?'minimum':undefined,advisory:norm?.advisory,
          original:original??null,actual:actual??null,
          deltaSpec:delta(actual,norm?.value),deltaDesign:delta(actual,original),
          compliance:norm?(specDiff?(norm.advisory?'review':'fail'):'pass'):'unknown',
          fidelity:check?(designDiff?'fail':'pass'):'unverified',conflict:!!conflict
        });
      }
      if(prototype&&node.lineTop!=null&&prototype.lineTop!=null&&node.script===prototype.script&&
          !same(node.lineTop,prototype.lineTop)&&!repeated)
        add('review','alignment','首行文字顶部相对位置',node,prototype,{original:prototype.lineTop,actual:node.lineTop,deltaDesign:delta(node.lineTop,prototype.lineTop)});
      if(prototype&&node.offset&&prototype.offset){
        for(const coord of ['left','top','centerY']){
          const diff=round(node.offset[coord]-prototype.offset[coord]);
          if(!diff||repeated||!key.startsWith('@')||node.parent==null)continue;
          const pa=test.items[node.parent],pb=ref.items[prototype.parent];
          if(!pb||pa.key!==pb.key||pa.rect.width!==pb.rect.width||pa.rect.height!==pb.rect.height)continue;
          add('review','alignment',coord,node,prototype,{original:prototype.offset[coord],actual:node.offset[coord],deltaDesign:diff});
        }
      }
    }
  }
  return {counts,issues,checked};
}
module.exports={compare};
