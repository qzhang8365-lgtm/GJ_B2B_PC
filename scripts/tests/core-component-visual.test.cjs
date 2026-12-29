'use strict';
const refs=require('../lib/references.cjs');
// Browser-to-contract checks: catch wrong aliases, inherited fonts and CSS box geometry.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const contract=n=>JSON.parse(refs.readFileSync(path.join(root,'references/tokens/components',n+'.tokens.json'),'utf8'));
test('Tag、Tabs、Button 的实际颜色、字体、尺寸与 Hover 对齐已确认契约',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1000}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const css=['gj-b2b-tokens.css','gj-b2b-components.css'].map(n=>fs.readFileSync(path.join(root,'assets/styles',n),'utf8')).join('\n');
    const tags=contract('tag'),tabs=contract('tabs'),buttons=contract('button');
    const cases=[];let html='';
    function add(kind,cl,content,spec,attrs=''){
      const id='case-'+cases.length;cases.push({id,kind,...spec});
      html+=`<div style="margin:16px;display:flex;gap:12px"><div id="${id}" class="${cl}" ${attrs}>${content}</div></div>`;
    }
    for(const color of tags.properties.color.values)for(const style of ['filled','light','line'])for(const size of ['regular','small'])for(const shape of ['default','pill'])
      add('tag',`gj-tag gj-tag-${color.toLowerCase()} gj-tag-${style}${size==='small'?' gj-tag-small':''}${shape==='pill'?' gj-tag-pill':''}`,'标签',{color,style,size,shape});
    for(const type of ['highlight','card','pill','button','left','bare'])for(const size of type==='left'?['medium']:['small','medium','large'])
      add('tabs',`gj-tabs${type==='bare'?'':' gj-tabs-'+type}${size==='medium'?'':' gj-tabs-'+size}`,'<button class="gj-tab">待处理</button><button class="gj-tab gj-tab-active">已完成</button><button class="gj-tab" disabled>已停用</button>',{type,size});
    for(const level of ['primary','secondary','tertiary','ghost'])for(const size of ['small','medium','large']){
      const id='case-'+cases.length;cases.push({id,kind:'button',level,size});
      html+=`<div style="margin:16px"><button id="${id}" class="gj-btn gj-btn-${level}${size==='medium'?'':' gj-btn-'+size}">操作按钮</button></div>`;
    }
    const closeFile=path.join(root,'assets/icons/iconfont/icf_system_close-md.svg');
    const closeURL='data:image/svg+xml;base64,'+require('../lib/general-icons.cjs').read(closeFile).toString('base64');
    html+=`<div style="margin:16px"><span class="gj-tag">可删除<button id="tag-close" class="gj-tag-close" aria-label="删除标签" style="--gj-icon:url('${closeURL}')"></button></span><button id="tag-add" class="gj-tag-add">新增标签</button></div>`;
    await page.setContent(`<style>${css}</style>${html}`);await page.evaluate(()=>document.fonts.ready);
    const result=await page.evaluate(({cases,tags,tabs,buttons})=>{
      const failures=[];let checks=0;
      function equal(label,a,b){checks++;if(a!==b)failures.push({label,actual:a,expected:b});}
      function value(v,p='color'){const e=document.createElement('span');e.style.setProperty(p,v);document.body.appendChild(e);const r=getComputedStyle(e).getPropertyValue(p);e.remove();return r;}
      const ref=s=>'var(--ds-'+s.toLowerCase().replace(/[^a-z0-9]+/g,'-')+')';
      function font(el,style,label,weight){const m=style.match(/S(\d+)-/i),n=m[1],cs=getComputedStyle(el);for(const [p,suffix]of [['font-size','font-size'],['line-height','line-height'],['font-family','font-family']])equal(label+' '+p,cs.getPropertyValue(p),value(`var(--ds-type-cn-s${n}-${suffix})`,p));equal(label+' weight',cs.fontWeight,weight?String(weight):value(`var(--ds-type-cn-s${n}-font-weight)`,'font-weight'));}
      for(const c of cases){const el=document.getElementById(c.id),cs=getComputedStyle(el),label=c.kind+' '+JSON.stringify(c);
        if(c.kind==='tag'){
          const matrix=tags.stateMatrix[c.style+c.color];equal(label+' background',cs.backgroundColor,value(ref(matrix.background)));equal(label+' color',cs.color,value(ref(matrix.text)));
          if(matrix.border)equal(label+' border',cs.borderTopColor,value(ref(matrix.border)));
          equal(label+' height',el.getBoundingClientRect().height,Number(tags.tokens[`size.${c.size}.height`].value));
          font(el,tags.tokens[`size.${c.size}.textStyle`].value,label);
          equal(label+' radius',cs.borderTopLeftRadius,value(`var(${tags.tokens[`size.${c.size}.${c.shape==='pill'?'radiusPill':'radius'}`].cssVariable})`,'border-top-left-radius'));
        }else if(c.kind==='tabs'){
          const type=c.type==='bare'?'highlight':c.type;
          const [normal,active,disabled]=el.querySelectorAll('.gj-tab');
          const fontType=type==='left'?'leftItem':type;
          const t=tabs.typography[fontType][c.size];font(normal,t.default,label+' default');font(active,type==='left'?t.default:t.active,label+' active',type==='left'?600:undefined);
          const height=Number(tabs.tokens[`${type}.height.${c.size}`].value);
          for(const [n,item]of [['default',normal],['active',active],['disabled',disabled]])equal(label+' '+n+' height',item.getBoundingClientRect().height,height);
        }else{
          equal(label+' height',el.getBoundingClientRect().height,Number(buttons.tokens[`size.${c.size}.height`].resolved));
          font(el,buttons.tokens[`size.${c.size}.textStyle`].value,label);
          equal(label+' radius',cs.borderTopLeftRadius,value(`var(${buttons.tokens[`size.${c.size}.radius`].cssVariable})`,'border-top-left-radius'));
          const s=buttons.stateMatrix[c.level[0].toUpperCase()+c.level.slice(1)].default;
          for(const [p,v]of [['background-color',s.background],['color',s.text],['border-top-color',s.border]])equal(label+' '+p,cs.getPropertyValue(p),value(v==='transparent'?v:ref(v),p));
        }
      }
      return {checks,failures};
    },{cases,tags,tabs,buttons});
    // Actual pointer states, including disabled controls. Allow the shared transitions to settle.
    for(const c of cases.filter(c=>c.kind!=='tag')){
      const target=page.locator('#'+c.id+(c.kind==='tabs'?' .gj-tab:first-child':''));await target.hover();await page.waitForTimeout(150);
      const r=await target.evaluate((el,c)=>{const cs=getComputedStyle(el);const v=(name,p)=>{const probe=document.createElement('span');probe.style.setProperty(p,'var('+name+')');document.body.appendChild(probe);const s=getComputedStyle(probe).getPropertyValue(p);probe.remove();return s;};const type=c.type==='bare'?'highlight':c.type;const prefix=c.kind==='button'?'--ds-component-button-'+c.level+'-hover-':'--ds-component-tabs-'+type+'-hover-';const bg=c.kind==='button'||type==='pill'||type==='button'?v(prefix+'background','background-color'):type==='card'?v('--ds-component-tabs-card-default-background','background-color'):type==='left'?v('--ds-component-tabs-left-background','background-color'):'rgba(0, 0, 0, 0)';return {actualColor:cs.color,expectedColor:v(prefix+'text','color'),actualBackground:cs.backgroundColor,expectedBackground:bg};},c);
      for(const [p,a,b]of [['hover color',r.actualColor,r.expectedColor],['hover background',r.actualBackground,r.expectedBackground]]){result.checks++;if(a!==b)result.failures.push({label:JSON.stringify(c)+' '+p,actual:a,expected:b});}
      if(c.kind==='button'){
        await target.evaluate(el=>{el.disabled=true;});await page.waitForTimeout(150);
        const mismatch=await target.evaluate((el,level)=>{const cs=getComputedStyle(el),out=[];for(const [p,key]of [['background-color','background'],['color','text'],['border-top-color','border'],['opacity','opacity']]){const name='--ds-component-button-'+level+'-disabled-'+key;if(key==='opacity'&&!getComputedStyle(document.documentElement).getPropertyValue(name).trim())continue;const probe=document.createElement('span');probe.style.setProperty(p,'var('+name+')');document.body.appendChild(probe);const expected=getComputedStyle(probe).getPropertyValue(p);probe.remove();if(cs.getPropertyValue(p)!==expected)out.push({property:p,actual:cs.getPropertyValue(p),expected});}return out;},c.level);
        result.checks++;for(const x of mismatch)result.failures.push({label:c.level+' disabled while pointer stays over button',...x});
      }
    }
    const look=el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.color,s.fontSize,s.fontWeight,el.getBoundingClientRect().height];};
    for(const style of ['filled','light','line']){
      const c=cases.find(c=>c.kind==='tag'&&c.color==='Neutral'&&c.style===style&&c.size==='regular'&&c.shape==='default'),target=page.locator('#'+c.id),before=await target.evaluate(look);await target.hover();const after=await target.evaluate(look);result.checks++;if(JSON.stringify(before)!==JSON.stringify(after))result.failures.push({label:'display Tag must not gain hover '+style,before,after});
    }
    for(const [id,variable]of [['tag-close','--ds-background-mk-10'],['tag-add','--ds-background-background']]){
      const target=page.locator('#'+id);await target.hover();const ok=await target.evaluate((el,v)=>{const p=document.createElement('span');p.style.background='var('+v+')';document.body.appendChild(p);const expected=getComputedStyle(p).backgroundColor;p.remove();return getComputedStyle(el).backgroundColor===expected;},variable);result.checks++;if(!ok)result.failures.push({label:id+' hover background'});
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({cases:cases.length,checks:result.checks,failures:result.failures},null,2));
    assert.equal(result.failures.length,0,'browser values differ from component contracts');
  }finally{await browser.close();}
});
