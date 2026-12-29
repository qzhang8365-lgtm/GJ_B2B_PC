'use strict';
const esc=v=>String(v??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function render(report){
  const {summary,runs}=report;
  const crop=(src,box,label)=>{
    if(!src)return '';
    const link='<a href="'+esc(src)+'">'+label+' ↗</a>';
    if(!box)return link;
    const x=Math.max(0,box.x-18),y=Math.max(0,box.y-18);
    return '<figure>'+link+'<div style="width:'+Math.ceil(box.width+36)+'px;height:'+Math.ceil(box.height+36)+'px;background-image:url('+src+');background-position:-'+x+'px -'+y+'px"><i style="left:'+(box.x-x)+'px;top:'+(box.y-y)+'px;width:'+box.width+'px;height:'+box.height+'px"></i></div></figure>';
  };
  const labels={fail:'失败',pass:'通过',review:'待核',unverified:'未验证',incomplete:'未完成',info:'已归因'};
  const area={'preview-shell':'预览外框','preview-controls':'演示控制区','pattern-css':'模式页样式',page:'页面'};
  const rank={fail:0,incomplete:1,unverified:1,review:2,pass:3,info:4};
  const grouped=new Map();
  for(const run of runs)for(const f of run.issues.filter(i=>i.level==='fail')){
    const key=JSON.stringify([f.area,f.type,f.source,f.field||f.detail,f.standard,f.actual]);
    if(!grouped.has(key))grouped.set(key,{f,pages:new Set(),count:0});
    const g=grouped.get(key);
    g.pages.add(run.id);
    g.count++;
  }
  const overview=!grouped.size?'':'<h2>失败项归并</h2><p>按来源、检查项与取值合并重复记录。次数按场景内的报告行计算，同一根因可能影响多个页面。</p><table><tr><th>区域</th><th>检查项与依据</th><th>规范</th><th>被测</th><th>次数</th><th>页面数</th></tr>'+
    [...grouped.values()].map(({f,pages,count})=>'<tr><td>'+esc(area[f.area]||f.area||'页面')+'</td><td>'+esc(f.field||f.detail)+'<small>'+esc(f.source)+'</small></td><td>'+esc(f.standard)+'</td><td>'+esc(f.actual)+'</td><td>'+count+'</td><td>'+pages.size+'</td></tr>').join('')+'</table>';
  const sections=[...runs].sort((a,b)=>rank[a.status]-rank[b.status]).map(r=>{
    const rows=[...r.issues].sort((a,b)=>rank[a.level]-rank[b.level]).map(f=>'<tr><td>'+esc(f.priority)+' · '+esc(labels[f.level])+'<br>'+esc(f.type)+'</td><td>'+esc(f.selector||f.referenceSelector)+'<br>'+esc(f.detail?.replace(/^::(before|after)height$/, '::$1 height'))+'<small>'+esc([area[f.area]||f.area,f.sample||(f.frame!=null?'frame '+f.frame:''),f.source||f.side,f.context,f.advisory].filter(Boolean).join(' · '))+'</small></td>'+
      [f.condition==='minimum'?'≥ '+f.standard:f.standard,f.original,f.actual,f.deltaSpec,f.deltaDesign].map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>'+
      (f.box||f.referenceBox?'<tr><td colspan="7"><section>'+crop(r.reference?.png,f.referenceBox,'原型')+crop(r.test?.png,f.box,'开发 / 被测')+'</section></td></tr>':'')).join('');
    return '<details class="'+esc(r.status)+'" '+(['incomplete','fail'].includes(r.status)?'open':'')+'><summary>'+esc(r.id)+' · '+esc(r.width)+'px · '+esc(r.state)+' · '+esc(labels[r.status])+'</summary><p>' + (r.changes.previous?'新增 '+r.changes.added.length+' · 持续 '+r.changes.persisting.length+' · 已修复 '+r.changes.resolved.length+' · 待复测 '+r.changes.unconfirmed.length+'<br>':'')+
      [r.reference,r.test].filter(Boolean).map(x=>'<a href="'+esc(x.png)+'">'+esc(x.mode)+' · '+esc(x.reason)+'</a>').join(' / ')+
      '</p>'+(rows?'<table><tr><th>级别</th><th>位置与检查项</th><th>规范</th><th>原型</th><th>被测</th><th>Δ规范</th><th>Δ原型</th></tr>'+rows+'</table>':'')+'</details>';
  }).join('');
  return '<!doctype html><html lang="zh"><meta charset="utf-8"><title>UI 验收报告</title><style>body{background:#f6f8fb;color:#192944;margin:36px auto;padding:0 24px;max-width:1320px;font:14px/1.6 system-ui}details{background:white;padding:18px;margin:12px 0;border:1px solid #dde3ec}details.fail{border-left:4px solid #cc4040}details.review{border-left:4px solid #d69932}details.pass{border-left:4px solid #198858}summary{font-weight:600;cursor:pointer}table{background:white;border-collapse:collapse;width:100%;table-layout:fixed}td,th{padding:9px;border-bottom:1px solid #ddd;text-align:left;overflow-wrap:anywhere}th:nth-child(2){width:30%}small{display:block;color:#666}section{display:flex;gap:16px}figure{max-width:48%;margin:0;overflow:auto}figure div{position:relative;background-repeat:no-repeat}i{position:absolute;outline:2px solid #db4242}a{color:#125ab9}</style><h1>'+esc(report.platform)+' / UI 验收 · '+esc(report.task)+'</h1><p>'+esc(report.runId)+'　<a href="report.json">JSON 与完整证据索引</a></p><p>'+
    Object.entries(summary).map(([k,v])=>esc(k)+' '+esc(v)).join('　')+'</p><p>范围限申报的页面、画幅与状态。未触发状态、来源与人工复核项见 JSON。Δ = 被测 − 对照。</p>'+
    report.gaps.map(g=>'<p>'+esc(g)+'</p>').join('')+overview+'<h2>场景明细</h2>'+sections+'</html>';
}
module.exports={render};
