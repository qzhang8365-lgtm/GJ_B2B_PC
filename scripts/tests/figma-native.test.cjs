'use strict';
const refs=require('../lib/references.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {cases}=require('./fixtures/native-instances.cjs');
const ROOT=path.resolve(__dirname,'../..'),script=path.join(ROOT,'scripts/figma-keys.cjs');
const schemas=fs.readdirSync(path.join(ROOT,'references/components')).map(n=>path.join(ROOT,'references/components',n,'schema.json')).filter(p=>refs.existsSync(p)).map(p=>JSON.parse(refs.readFileSync(p)));
const catalog=(family,name)=>{const s=schemas.find(s=>s.component===family);return {...s?.variantSets,...s?.source?.components}[name];};
const keys=(family,name)=>new Set((catalog(family,name).variants||[catalog(family,name)]).map(v=>v.componentKey));
const walk=i=>[i,...(i.children||[]).flatMap(walk)];
const has=(report,family,name)=>report.items.flatMap(walk).some(i=>keys(family,name).has(i.key));
const strip=s=>s.replace(/\sdata-figma-(?:key|props|overrides|children|nodes|compose|parts)\s*=\s*(?:"[^"]*"|'[^']*')/g,'');
function page(html,run){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gj-native-test-')),file=path.join(dir,'page.html');fs.writeFileSync(file,html);const invoke=(...args)=>{const r=spawnSync(process.execPath,[script,file,...args,'--json'],{cwd:ROOT,encoding:'utf8',maxBuffer:16e6});assert.equal(r.stderr,'');assert.equal(r.status,0,r.stdout);return JSON.parse(r.stdout)[0];};try{return run(invoke,file);}finally{fs.rmSync(dir,{force:true,recursive:true});}}
for(const c of cases)test('真实整件 '+c.family+'::'+c.name,()=>page(c.html,(invoke,file)=>{const r=invoke();assert.ok(has(r,c.family,c.name),JSON.stringify(r.compositions));const written=fs.readFileSync(file,'utf8');assert.equal(strip(written),c.html);invoke('--check');invoke();assert.equal(fs.readFileSync(file,'utf8'),written);}));
test('35 格日期面板支持整件；42 格必须保留所有日期，不截断成 35 格',()=>{const c=cases.find(c=>c.name==='Calendar_Date');page(c.html.replace('</div></div>', '<button class="gj-calendar-day">29</button>'.repeat(7)+'</div></div>'),invoke=>{const r=invoke();assert.ok(!has(r,'DatePicker','Calendar_Date'));assert.ok(r.compositions.some(c=>/42\/35/.test(c.reason)));});});
test('表格按列内行地址覆盖，合并单元格和容量之外保留组合',()=>{const c=cases.find(c=>c.name==='2.Table-Medium');page(c.html,invoke=>{const r=invoke(),t=r.items.find(i=>i.setName===c.name),source=catalog('Table',c.name).nativeTargets[t.key?catalog('Table',c.name).nodeId:''];const cells=t.children.filter(c=>c.visible),addresses=new Map(source.nodes.map(n=>[n.id,n]));assert.deepEqual(cells.map(c=>[addresses.get(c.targetNodeId).row,addresses.get(c.targetNodeId).column]),[[0,0],[1,0],[2,0],[0,1],[1,1],[2,1]]);assert.ok(JSON.stringify(cells).includes('客户甲'));assert.ok(JSON.stringify(cells).includes('机构'));});for(const html of [c.html.replace('<th>','<th colspan="2">'),c.html.replace('</tbody>','<tr><td>额外客户</td><td>机构</td></tr>'.repeat(7)+'</tbody>')])page(html,invoke=>assert.ok(!has(invoke(),'Table',c.name)));});
test('级联选择逐列匹配，单列溢出不借用下一列槽位',()=>{const c=cases.find(c=>c.name==='Cascader-Menu');page(c.html,invoke=>{const r=invoke(),t=r.items.find(i=>i.setName===c.name),v=(catalog('Cascader',c.name).variants||[catalog('Cascader',c.name)]).find(v=>v.componentKey===t.key),nodes=new Map(catalog('Cascader',c.name).nativeTargets[v.nodeId].nodes.map(n=>[n.id,n]));assert.deepEqual(t.children.filter(c=>c.visible).map(c=>nodes.get(c.targetNodeId).role),['column-0','column-1','column-2']);});page(c.html.replace('省份甲</span></button>','省份甲</span></button>'+('<button class="gj-cascader-item">额外省份</button>').repeat(8)),invoke=>assert.ok(!has(invoke(),'Cascader',c.name)));});
test('滑块记录连续数值和源节点，不能只贴默认位置',()=>page(cases.find(c=>c.name==='swiper').html,invoke=>{const r=invoke(),range=r.items[0].nodes.find(n=>n.kind==='range');assert.deepEqual(range.values,[30]);assert.deepEqual(range.ratios,[0.25]);assert.ok(range.trackNodeId&&range.thumbNodeIds.length===1);}));
test('富文本完整内容与高亮范围同时保留',()=>page(cases.find(c=>c.name==='Search_item/result').html,invoke=>{const n=invoke().items[0].nodes.find(n=>n.visible&&n.kind==='text');assert.equal(n.characters,'完整 客户 结果');assert.equal(n.characters.slice(n.ranges[0].start,n.ranges[0].end),'客户');}));
test('缺图清除根图片填充，不隐藏整张资讯卡片',()=>{const c=cases.find(c=>c.name==='News_item/thumbnail_large');page(c.html.replace(/<img[^>]*>/,''),invoke=>{const r=invoke();assert.ok(has(r,c.family,c.name));const n=r.items[0].nodes;assert.ok(n.some(n=>n.kind==='image'&&n.value===null));assert.ok(!n.some(n=>n.kind==='visibility'&&n.targetNodeId===catalog(c.family,c.name).nodeId&&n.visible===false));});});
test('未覆盖的 SVG、交互控件和额外业务文字阻止套用默认母版',()=>{const c=cases.find(c=>c.name==='Metric_horizontal');for(const extra of ['<svg><path d="M0 0L30 20"></path></svg>','<button>新操作</button>','<p>未登记业务信息</p>'])page(c.html.replace('</div>',extra+'</div>'),invoke=>assert.ok(!has(invoke(),c.family,c.name)));});
test('填值跳转输入不能冒用无数字文字层的分页母版',()=>{const c=cases.find(c=>c.name==='Pagination_item/arrow/Pagination_item/jump_to');page(c.html.replace('value=""','value="12"'),invoke=>{const r=invoke();assert.ok(!has(r,c.family,c.name));assert.ok(r.compositions.some(c=>c.reason.includes('母版不能表达控件值')));});});
test('Navbar 退出按钮固定使用真实 Small 变体，单双引号保持同样结果',()=>{const c=cases.find(c=>c.name==='Navbar');for(const html of [c.html,c.html.replace('class="gj-navbar-logout"',"class='gj-navbar-logout'")])page(html,invoke=>{const r=invoke(),button=r.items.flatMap(walk).find(i=>keys('Button','Button').has(i.key));assert.equal(button.props.Size,'Small(24px)');});});

test('Dropdown 七个方向变体登记各自的真实 Options Slot，不再包含待覆盖的默认七行',()=>{
  const m=catalog('Dropdown','dropdown menu'),prop=Object.keys(m.componentProperties).find(p=>m.componentProperties[p].type==='SLOT');
  assert.equal(m.variants.length,7);assert.equal(m.componentProperties[prop].slotSettings.maxChildren,null);
  const addresses=new Set();
  for(const v of m.variants){const nodes=m.nativeTargets[v.nodeId].nodes,slots=nodes.filter(n=>n.t==='SLOT');assert.equal(slots.length,1);assert.equal(slots[0].refs.slotContentId,prop);assert.ok(!nodes.some(n=>n.set==='Cascader-Menu/Item'));addresses.add(slots[0].id);}
  assert.equal(addresses.size,7);
});
test('Dropdown 0、2、10 项均保留整件与 Slot，子项各自带 Key、文案和单选状态',()=>{
  for(const count of [0,2,10]){const items=Array.from({length:count},(_,i)=>`<button class="gj-dropdown-item" aria-selected="${i===1}"><span class="gj-dropdown-label">客户 ${i+1}</span></button>`).join('');
    page(`<div class="gj-dropdown">${items}</div>`,invoke=>{const r=invoke(),menu=r.items.find(i=>i.setName==='dropdown menu'),children=r.items.filter(i=>i.setName==='Cascader-Menu/Item');assert.ok(menu);assert.equal(r.compositions.length,0);assert.equal(menu.nodes.filter(n=>n.kind==='slot').length,1);assert.equal(menu.nodes.find(n=>n.kind==='slot').source.selector,'@self');assert.equal(children.length,count);assert.deepEqual(children.map(i=>i.overrides['menu#4208:32']),Array.from({length:count},(_,i)=>`客户 ${i+1}`));assert.equal(children.filter(i=>i.props.state==='checked').length,count>1?1:0);invoke('--check');});
  }
});
test('Dropdown 单选、多选包装定位嵌套菜单 Slot，十项不回退七项容量',()=>{
  for(const mode of ['single','multiple']){const items=Array.from({length:10},(_,i)=>`<button class="gj-dropdown-item" aria-selected="${i===1}"><span class="gj-dropdown-label">选项 ${i+1}</span></button>`).join('');
    page(`<div class="gj-dropdown-${mode}">${items}</div>`,invoke=>{const r=invoke(),root=r.items.find(i=>i.setName===`dropdown_${mode==='single'?'singleselect':'multiselect'}`),slot=walk(root).flatMap(i=>i.nodes||[]).find(n=>n.kind==='slot');assert.ok(slot);assert.equal(slot.source.selector,'@self');assert.equal(r.items.filter(i=>i.setName==='Cascader-Menu/Item').length,10);assert.equal(r.compositions.length,0);invoke('--check');});
  }
});

test('Audio List 原母版登记真实 Items Slot，保留原 Key 并移除固定五行覆盖',()=>{
  const m=catalog('Audio','Audio_List'),prop=Object.keys(m.componentProperties).find(k=>m.componentProperties[k].type==='SLOT'),nodes=m.nativeTargets[m.defaultVariantId].nodes;
  assert.equal(m.variants[0].componentKey,'2307040bc9fa9bf8d65c25886c0245047ce4d179');assert.equal(nodes.filter(n=>n.t==='SLOT').length,1);assert.equal(nodes.find(n=>n.t==='SLOT').refs.slotContentId,prop);assert.equal(m.componentProperties[prop].slotSettings.stretchChildOnInsert,true);assert.equal(m.componentProperties[prop].slotSettings.maxChildren,null);assert.equal(m.htmlBinding.instanceChildren,undefined);assert.equal(m.instanceSlots,undefined);
});
test('Audio List 0、1、3、8 条均整件映射，标题日期时间与 Hover 独立保留',()=>{
  for(const count of [0,1,3,8]){const items=Array.from({length:count},(_,i)=>`<button class="gj-audio-list-item${i===2?' is-hover':''}"><span class="gj-audio-list-item-title">录音 ${i+1}</span><div class="gj-audio-list-item-meta"><time>2026-12-11</time><time>10:20:${String(i).padStart(2,'0')}</time></div></button>`).join('');
    page(`<div class="gj-audio-list">${items}</div>`,invoke=>{const r=invoke(),root=r.items.find(i=>i.setName==='Audio_List'),children=r.items.filter(i=>i.setName==='Audio_Listitem');assert.ok(root);assert.equal(r.compositions.length,0);assert.deepEqual(root.nodes.filter(n=>n.kind==='slot').map(n=>n.source.selector),['@self']);assert.equal(children.length,count);for(const [i,item] of children.entries()){assert.equal(item.overrides['title#5404:0'],`录音 ${i+1}`);assert.equal(item.overrides['text:2025-04-22'],'2026-12-11');assert.equal(item.overrides['text:08:56:44'],`10:20:${String(i).padStart(2,'0')}`);assert.equal(item.props.State,i===2?'hover':'Default');}invoke('--check');});
  }
});
test('Audio List 缺少真实 Slot 地址时不能静默套用默认五行',()=>{
  const m=catalog('Audio','Audio_List'),{plan}=require('../figma-native.cjs'),template={id:m.defaultVariantId,nodes:m.nativeTargets[m.defaultVariantId].nodes.filter(n=>n.t!=='SLOT')};
  const r=plan({template,spec:m.htmlBinding.native,tagText:'<div class="gj-audio-list">',inner:'',innerAt:0,resolveChild:()=>null,assetKey:()=>null});assert.ok(r.issues.some(i=>i.includes('缺少真实 SLOT')));
});

test('Navbar Menu_group 的四种原数量变体均有真实 Items Slot，菜单项不等宽拉伸',()=>{
  const m=catalog('Navbar','Menu_group'),prop=Object.keys(m.componentProperties).find(k=>m.componentProperties[k].type==='SLOT');assert.equal(m.variants.length,4);assert.equal(m.componentProperties[prop].slotSettings.stretchChildOnInsert,false);assert.equal(m.componentProperties[prop].slotSettings.maxChildren,null);assert.equal(m.instanceSlots,undefined);assert.equal(m.htmlBinding.instanceChildren,undefined);const ids=new Set();for(const v of m.variants){const slots=m.nativeTargets[v.nodeId].nodes.filter(n=>n.t==='SLOT');assert.equal(slots.length,1);assert.equal(slots[0].refs.slotContentId,prop);ids.add(slots[0].id);}assert.equal(ids.size,4);
});
test('Navbar Menu_group 0至8项选择合法原变体，保留每项文案和唯一选中态',()=>{
  for(const count of [0,1,2,3,4,5,6,8]){const items=Array.from({length:count},(_,i)=>`<button class="gj-navbar-menu-item${i===1?' is-active':''}">业务 ${i+1}</button>`).join('');page(`<nav class="gj-navbar-menu">${items}</nav>`,invoke=>{const r=invoke(),g=r.items.find(i=>i.setName==='Menu_group'),children=r.items.filter(i=>i.setName==='Menu_item');assert.ok(g);assert.equal(g.props.count,count>=4&&count<=6?String(count):'Default');assert.equal(r.compositions.length,0);assert.equal(children.length,count);assert.deepEqual(children.map(i=>i.overrides['text:Menu']),Array.from({length:count},(_,i)=>`业务 ${i+1}`));assert.equal(children.filter(i=>i.props.status==='active').length,count>1?1:0);assert.deepEqual(g.nodes.filter(n=>n.kind==='slot').map(n=>n.source.selector),['@self']);invoke('--check');});}
});
test('完整 Navbar 嵌套 Slot 不吞菜单项，八项仍保留独立 Key、选中和下拉属性',()=>{
  const items=Array.from({length:8},(_,i)=>`<button class="gj-navbar-menu-item${i===1?' is-active':''}">菜单 ${i+1}${i===7?'<span class="gj-navbar-menu-caret"></span>':''}</button>`).join('');page(`<div class="gj-navbar"><nav class="gj-navbar-menu">${items}</nav><button class="gj-navbar-logout">退出</button></div>`,invoke=>{const r=invoke(),root=r.items.find(i=>i.setName==='Navbar'),group=walk(root).find(i=>keys('Navbar','Menu_group').has(i.key)),children=r.items.filter(i=>i.setName==='Menu_item');assert.ok(root&&group);assert.ok(group.nodes.some(n=>n.kind==='slot'));assert.equal(children.length,8);assert.equal(children[1].props.status,'active');assert.equal(children[7].props.collapseicon,'true');assert.equal(root.props.Menu,'true');assert.equal(r.compositions.length,0);invoke('--check');});
});
