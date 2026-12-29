'use strict';
const {pathToFileURL,fileURLToPath}=require('node:url');
const path=require('node:path'),fs=require('node:fs'),http=require('node:http');
const {fields,collect,standards,actualFonts}=require('./measure.cjs');
const general=require('../lib/general-icons.cjs');
const remote=s=>/^https?:\/\//i.test(s);

async function address(target,adapter,file){
  if(remote(target))return {url:target};
  const [input,fragment]=target.split('#');
  const abs=input.startsWith('file:')?fileURLToPath(input):path.resolve(input);
  const suffix=fragment?'#'+fragment:'';
  if((file||input.startsWith('file:'))&&!general.virtual(abs))return {url:pathToFileURL(abs).href+suffix,abs};
  const dir=abs.startsWith(adapter.root+path.sep)?adapter.root:path.dirname(abs);
  const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
    '.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf'};
  const files=new Set();
  const server=http.createServer((req,res)=>{
    try{
      const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      const requested=path.resolve(dir,'.'+name);
      if(dir===adapter.root && general.serve(requested,res)){files.add(requested);return}
      const f=fs.realpathSync(requested);
      if(!f.startsWith(fs.realpathSync(dir)+path.sep)||!fs.statSync(f).isFile())throw Error();
      files.add(f);
      res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');
      res.end(fs.readFileSync(f));
    }catch{res.writeHead(404);res.end()}
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  const origin='http://127.0.0.1:'+server.address().port;
  return {url:origin+'/'+path.relative(dir,abs).split(path.sep).map(encodeURIComponent).join('/')+suffix,
    abs,origin,files,close:()=>server.close()};
}

async function exercise(page,state,side){
  const actions=state[side]??state.steps??[];
  for(const action of actions){
    const locator=page.locator(action.selector);
    if(action.op==='scroll')await locator.scrollIntoViewIfNeeded();
    else if(['hover','focus','click'].includes(action.op))await locator[action.op]();
    else if(action.op==='press'&&['Tab','ArrowRight','ArrowLeft','Escape','ArrowDown','ArrowUp'].includes(action.key))
      await locator.press(action.key);
    else throw Error('未知操作 '+action.op);
  }
  const proof=state[side+'Proof']||state.proof;
  if(!proof&&state.name!=='default')throw Error('缺少状态到达证据 '+state.name);
  if(proof)await page.locator(proof).waitFor({state:'visible'});
}

function cssFor(adapter){
  // Resolve :hover and focus on the inert copy, without moving the real pointer.
  const css=adapter.styles.map(f=>fs.readFileSync(path.join(adapter.root,'assets/styles',f),'utf8')).join('\n');
  return '*{box-sizing:border-box}'+adapter.rootCSS+'\n'+css.replace(/:(focus-visible|focus-within|focus|hover|active|disabled|checked|indeterminate)\b/g,'[data-audit-$1]')
    .replace(/url\([^)]*\)/g,'none')+'\n*{animation:none!important;transition:none!important}';
}
async function baseline(context,adapter,items,canvas){
  const probe=await context.newPage();
  try{
    await probe.setViewportSize({width:canvas[0],height:canvas[1]});
    await probe.setContent('<!doctype html><body></body>');
    await probe.addStyleTag({content:cssFor(adapter)});
    return await probe.evaluate(standards,items);
  }finally{await probe.close()}
}

async function capture(browser,adapter,config,side,state,png,selectors){
  const target=config[side],local=!remote(target);
  const addressInfo=await address(target,adapter,config.file);
  const viewport={width:config.width,height:config.height};
  const issues=[],files=new Set();
  let stable=local,context;
  try{
    context=await browser.newContext({viewport,deviceScaleFactor:config.dpr,locale:config.locale,
      colorScheme:config.theme,storageState:config.storageState,serviceWorkers:'block'});
    const page=await context.newPage();
    page.setDefaultTimeout(config.timeout||6000);
    page.on('console',m=>{
      if(m.type()!=='error')return;
      let source='';
      try{source=' '+new URL(m.location().url).pathname}catch{}
      issues.push('控制台错误 '+m.text().slice(0,160)+source);
    });
    page.on('pageerror',e=>issues.push('脚本错误 '+e.message.slice(0,160)));
    page.on('request',req=>{
      const u=new URL(req.url());
      if(u.protocol==='file:')files.add(fileURLToPath(u));
      else if(u.origin!==addressInfo.origin&&!['blob:','data:'].includes(u.protocol))stable=false;
    });
    page.on('response',r=>{if(r.status()>=400)issues.push('HTTP '+r.status()+' '+new URL(r.url()).pathname)});
    page.on('requestfailed',req=>issues.push('资源失败 '+new URL(req.url()).pathname));
    await page.goto(addressInfo.url,{waitUntil:'load',timeout:config.navigationTimeout||30000});
    if(config.scroll){
      await page.evaluate(async()=>{
        const targets=[document.scrollingElement,...[...document.querySelectorAll('*')].filter(e=>e.clientHeight>0&&e.scrollHeight>e.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(e).overflowY))];
        for(const e of new Set(targets)){
          const top=e.scrollTop;
          for(let i=0;i<12&&i*e.clientHeight<e.scrollHeight;i++){
            e.scrollTop=i*e.clientHeight;
            await new Promise(r=>requestAnimationFrame(r));
          }
          e.scrollTop=top;
        }
      });
    }
    const frameSelector=config[side+'Frame']||config.frame;
    const frame=frameSelector?await (await page.locator(frameSelector).elementHandle()).contentFrame():page;
    if(!frame)throw Error('找不到业务画幅');
    if(config.ready)await frame.locator(config.ready).waitFor({state:'visible'});
    await exercise(frame,state,side);
    await frame.waitForTimeout(config.wait??300);
    await frame.evaluate(async()=>{
      await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,3000))]);
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    });
    const proof=state[side+'Proof']||state.proof;
    if(proof&&!await frame.locator(proof).isVisible())throw Error('采集时状态已失效 '+state.name);
    const mapping=Object.fromEntries(Object.entries(config.map||{}).map(([k,v])=>[k,typeof v==='string'?v:v[side]]));
    const frames=config.subjects&&adapter.phoneFrames&&!frameSelector
      ? await page.locator(adapter.phoneFrames).elementHandles():[];
    const snap={items:[],issues:[],spec:{},canvas:[viewport.width,viewport.height,config.dpr],
      frames:[],native:{findings:[],checks:[]}};
    const tasks=[];
    const preview=config.subjects&&addressInfo.abs===path.resolve(adapter.root,config.id)?config.id:undefined;
    const constraints=adapter.constraints||{};
    const simulate=(constraints.simulate||[]).filter(rule=>preview&&rule.preview===preview);
    const attributes=[...new Set([...cssFor(adapter).matchAll(/\[((?:aria|data)-(?!audit-)[a-z-]+)/g)].map(m=>m[1]))];
    const masks=[];
    // Select actual preview documents, not the component documentation controls.
    for(const handle of frames.length?frames:[null]){
      const f=handle?await handle.contentFrame():frame;
      if(!f){snap.issues.push('嵌入画幅不可访问');continue}
      const owner=handle||(frameSelector?await f.frameElement():null);
      const bounds=owner?await owner.boundingBox():null;
      if(owner&&!bounds)continue;
      const part=await f.evaluate(collect,{scope:config[side+'Scope']||config.scope,selectors,mapping,fields,attributes,inputs:constraints.inputs,simulate});
      if(!owner)await actualFonts(page,part.items);
      else {
        // CDP exposes same-process child documents. A cross-process frame stays explicitly unverified.
        try{await actualFonts(page,part.items,owner)}catch{}
        const index=snap.frames.length;
        const sample=await owner.evaluate(e=>e.closest('[data-demo]')?.getAttribute('data-demo'));
        snap.frames.push({bounds,canvas:part.canvas,sample});
        if(!handle)snap.canvas=part.canvas;
        const [sx,sy]=await page.evaluate(()=>[scrollX,scrollY]);
        const scaleX=bounds.width/part.canvas[0],scaleY=bounds.height/part.canvas[1];
        for(const item of part.items){
          const r=item.rect;
          item.shotBox={x:bounds.x+sx+r.x*scaleX,y:bounds.y+sy+r.y*scaleY,width:r.width*scaleX,height:r.height*scaleY};
          item.selector='frame['+index+'] '+item.selector;
          if(handle)item.key='frame['+index+'] '+item.key;
          item.frame=index;
        }
      }
      const swatch=handle&&await handle.evaluate(e=>e.classList.contains('phone-swatch'));
      const spec=await baseline(context,swatch?{...adapter,rootCSS:'html{font-size:100px}'}:adapter,part.structure,part.canvas);
      constraints.apply?.(part.items,spec,preview);
      const offset=snap.items.length;
      for(const item of part.items){
        if(spec[item.index])snap.spec[item.index+offset]=spec[item.index];
        if(item.parent!=null)item.parent+=offset;
        item.index+=offset;
        snap.items.push(item);
      }
      snap.issues.push(...part.issues);
      masks.push(...(config.mask||[]).map(s=>f.locator(s)));
      tasks.push({f,frameIndex:owner?snap.frames.length-1:undefined});
    }
    if(!snap.items.length)snap.issues.push('没有可检查的页面内容');
    await page.screenshot({path:png,fullPage:true,scale:'css',mask:masks,animations:'disabled',timeout:15000});
    // The legacy picker checks can navigate. Never replay them on an external app or a docs iframe.
    for(const {f,frameIndex} of tasks){
      const pickers=local&&f===page&&state.name==='default'&&!config.subjects&&!config.skipPickers;
      const native=await adapter.scan(f,{pickers,generated:config.generated,container:config.container,subjects:config.subjects,preview,snapshot:snap,frameIndex});
      for(const finding of native.findings){
        if(frameIndex!=null){
          finding.frame=frameIndex;
          finding.sample=snap.frames[frameIndex].sample;
        }
        snap.native.findings.push(finding);
      }
      if(native.checks)snap.native.checks.push(native.checks);
    }
    await adapter.calibrateCapture?.({page,config:{...config,id:preview},snap,issues});
    snap.issues.push(...new Set(issues));
    if(addressInfo.abs)files.add(addressInfo.abs);
    for(const f of addressInfo.files||[])files.add(f);
    return {snap,files:[...files],stable:stable&&!config.storageState};
  }finally{
    try{await context?.close()}finally{addressInfo.close?.()}
  }
}
module.exports={capture,remote,exercise};
