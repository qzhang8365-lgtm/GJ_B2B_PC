const { test } = require('node:test');
const refs=require('../lib/references.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '../..');
const SCRIPT = path.join(ROOT, 'scripts/figma-keys.cjs');
const schemas = fs.readdirSync(path.join(ROOT, 'references/components'))
  .map(n => path.join(ROOT, 'references/components', n, 'schema.json'))
  .filter(refs.existsSync).map(f => JSON.parse(refs.readFileSync(f, 'utf8')));
function invoke(file, ...args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...(file ? [file] : []), ...args, '--json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  assert.ifError(r.error);
  assert.equal(r.stderr, '', r.stderr);
  return { status: r.status, report: JSON.parse(r.stdout) };
}
function fixture(html, run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gj-key-test-'));
  const file = path.join(dir, 'page.html');
  fs.writeFileSync(file, html);
  try { run(file); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function roundTrip(file) {
  const r = invoke(file);
  assert.equal(r.status, 0, JSON.stringify(r.report.flatMap(p => p.items.filter(i => i.problems.length))));
  const written = fs.readFileSync(file, 'utf8');
  assert.equal(invoke(file, '--check').status, 0);
  assert.equal(invoke(file).status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), written, '重复运行必须幂等');
  return r.report[0];
}
test('每个已登记变体和独立母版都能按语义名称查询，Key 完全来自原登记', () => {
  const expected = [];
  let html = '';
  for (const s of schemas) {
    for (const [name, set] of Object.entries(s.variantSets || {})) {
      for (const variant of set.variants) {
        expected.push(variant.componentKey);
        html += `<div data-gj-figma="${s.component}::${name}" data-gj-figma-props='${JSON.stringify(variant.properties)}'></div>\n`;
      }
    }
    for (const [name, component] of Object.entries(s.source?.components || {})) {
      expected.push(component.componentKey);
      html += `<div data-gj-figma="${s.component}::${name}"></div>\n`;
    }
  }
  fixture(html, file => assert.deepEqual(roundTrip(file).items.map(i => i.key), expected));
});
test('新增类名映射选择真实变体，并保留文字、层级和文件图标', () => {
  fixture(`<button class="gj-audio-item-button is-playing"></button>
    <button class="gj-time-trigger gj-time-trigger-has-value"><span>16:20:30</span></button>
    <button class="gj-time-trigger gj-time-trigger-range gj-time-trigger-has-value"><span class="gj-time-part">09:00:00</span><span class="gj-time-part">18:30:00</span></button>
    <button class="gj-time-segment gj-time-segment-period">AM</button>
    <div class="gj-cascader-tree"><button class="gj-cascader-item gj-cascader-item-l2"><span class="gj-cascader-label">研究团队</span></button></div>
    <button class="gj-sidebar-item gj-sidebar-item-third">客户资料</button>
    <div class="gj-video-listplay"><button class="gj-video-btn" data-icon="skip-previous"></button><button class="gj-video-btn" data-icon="skip-forward"></button></div>
    <i class="gj-icon gj-video-playlist-menu"></i>
    <button class="gj-dropdown-item" aria-selected="true"><span class="gj-dropdown-label">已选择</span></button>
    <div class="gj-upload-file-item"><img class="gj-upload-file-icon" src="assets/icons/fileicon/24px-pdf.svg"><span class="gj-upload-file-name">业务报告.pdf</span></div>`, file => {
    const { items } = roundTrip(file);
    assert.equal(items.length, 10);
    assert.equal(items[0].props.type, 'pause');
    assert.equal(items[1].overrides['text:10:03:56'], '16:20:30');
    assert.equal(items[2].overrides['text:10:03:56'], '09:00:00');
    assert.equal(items[2].overrides['text:10:10:50'], '18:30:00');
    assert.equal(items[3].overrides['text:PM'], 'AM');
    assert.equal(items[4].children[0].overrides['text:树选择二级'], '研究团队');
    assert.equal(items[5].overrides['text:三级导航'], '客户资料');
    assert.equal(items[6].props.type, 'Video_item_listplaybutton');
    assert.equal(items[7].component, 'Icon');
    assert.equal(items[8].props.state, 'checked');
    assert.equal(items[9].overrides['text:file name'], '业务报告.pdf');
    assert.match(items[9].overrides['swap:file icon'], /^[a-f0-9]{40}$/);
  });
});
test('General、Glass、File 三类图标均由权威 manifest 解析', () => {
  const icons = ['manifest.json', 'glass-manifest.json', 'file-manifest.json']
    .flatMap(n => JSON.parse(fs.readFileSync(path.join(ROOT, 'references/icons', n))).icons);
  fixture(icons.map(i => `<img src="assets/${i.file || i.png}">`).join('\n'), file => {
    assert.deepEqual(roundTrip(file).items.map(i => i.key), icons.map(i => i.figma.componentKey));
  });
});
test('彩色指标卡保留实际色彩、文字和四种装饰插图，资源 Key 不另建副本', () => {
  const icons = schemas.find(s => s.component === 'Icon').source.components;
  fixture([1, 2, 3, 4].map((i, n) => `<div class="gj-metric-color-card" data-color="${['blue', 'purple', 'cyan', 'sky'][n]}"><span class="gj-metric-color-card-label">指标${i}</span><strong class="gj-metric-color-card-value">${i}%</strong><img class="gj-metric-color-card-illustration" src="assets/images/metric/transparent-illustration-${i}.svg"></div>`).join('\n'), file => {
    const r = roundTrip(file);
    assert.deepEqual(r.items.map(i => i.props.Color), ['blue', 'purple', 'cyan', 'sky']);
    r.items.forEach((item, n) => {
      assert.equal(item.overrides['illustration#5048:3'], icons[`Transparent_illustration/${n + 1}`].componentKey);
      assert.equal(item.overrides['data#5048:5'], `${n + 1}%`);
    });
  });
});
test('已补齐的下拉菜单整件覆盖旧 Key，并保留真实子项文字', () => {
  fixture(`<div class="gj-dropdown" data-figma-key="stale"><button class="gj-dropdown-item"><span class="gj-dropdown-label">客户</span></button></div>`, file => {
    assert.equal(invoke(file, '--check').status, 1);
    const r = roundTrip(file);
    assert.equal(r.compositions.length, 0);
    assert.equal(r.items.length, 2);
    assert.equal(r.items[0].component, 'Dropdown');
    assert.equal(r.items[0].nodes.find(n => n.kind === 'slot').source.selector, '@self');
    assert.equal(r.items[1].setName, 'Cascader-Menu/Item');
    assert.equal(r.items[1].overrides['menu#4208:32'],'客户');
    assert.ok(!fs.readFileSync(file, 'utf8').includes('stale'));
  });
});
test('资讯标题的同名标签槽位保留为两个独立业务标签', () => {
  fixture('<div class="gj-news-title"><span class="gj-news-title-text">行业报告</span><span class="gj-tag">研究</span><span class="gj-tag">置顶</span></div>', file => {
    const r = roundTrip(file);
    assert.equal(r.compositions[0].rootClass, 'gj-news-title');
    assert.deepEqual(r.items.map(i => i.component), ['Tag', 'Tag']);
    assert.deepEqual(r.items.map(i => i.label), ['研究', '置顶']);
  });
});
test('不把脚本、注释里的 HTML 模板误当成当前 DOM', () => {
  fixture(`<!-- <button class="gj-btn gj-btn-danger">注释</button> -->
    <script>const html = '<button class="gj-btn gj-btn-danger">动态</button>';</script>
    <button class="gj-btn">保存</button>`, file => assert.equal(roundTrip(file).items.length, 1));
});
test('兼容内嵌运行时导出的资源标记，写入仅改变 Figma 元数据', () => {
  const raw = `<button class="gj-btn"><span class="gj-btn-icon gj-pc-inline-icon" data-gj-pc-icon="icf_file_download"><svg></svg></span>下载</button>\n<img class="gj-upload-file-icon" src="data:image/svg+xml;base64,PHN2Zz4=" data-gj-pc-src="assets/icons/fileicon/24px-pdf.svg" />`;
  fixture(raw, file => {
    const r = roundTrip(file);
    assert.equal(r.items.length, 2);
    assert.equal(r.items[1].component, 'Icon');
    const clean = fs.readFileSync(file, 'utf8').replace(/\sdata-figma-(?:key|props|overrides)\s*=\s*(?:"[^"]*"|'[^']*')/g, '');
    assert.equal(clean, raw);
  });
});
test('错误语义、非法属性 JSON、未映射图标不能静默通过', () => {
  for (const html of [
    '<div data-gj-figma="Button::missing"></div>',
    '<div data-gj-figma="Button::Button" data-gj-figma-props="null"></div>',
    '<div data-gj-figma="Button::Button" data-gj-figma-props="[]"></div>',
    '<span class="gj-icon" data-icon="icf_missing"></span>',
    '<button class="gj-video-btn" data-icon="unexpected"></button>',
  ]) fixture(html, file => {
    const r = invoke(file, '--check');
    assert.equal(r.status, 1);
    assert.ok(r.report[0].problems > 0);
  });
});
test('导航同值兼容类不误报冲突，默认步骤为 wait，加载骨架不冒用 Empty', () => {
  fixture(`<a class="gj-sidebar-item is-active is-selected" aria-current="page">工作台</a>
    <div class="gj-steps"><div class="gj-step gj-step-process"><b>填写资料</b></div><div class="gj-step"><b>确认</b></div></div>
    <div class="gj-empty-state table-loading-state"><span>加载中</span></div>`, file => {
    const r = roundTrip(file);
    assert.equal(r.items[0].props.active, 'true');
    assert.equal(r.items[0].props.selected, 'true');
    assert.equal(r.items[1].props.state, 'process');
    assert.equal(r.items[2].props.state, 'wait');
    assert.ok(r.compositions.some(c => c.rootClass === 'table-loading-state'));
  });
});
test('覆盖状态从同一份 schema 生成，不把语义可选等同于全部自动匹配', () => {
  const r = invoke(null, '--coverage');
  assert.equal(r.status, 0);
  assert.equal(r.report.components, schemas.length);
  assert.ok(r.report.automaticSets < r.report.sets);
  assert.equal(r.report.classifiedSets, r.report.sets);
  assert.equal(r.report.classifiedStandalone, r.report.standalone);
  assert.equal(r.report.unresolved, 0);
  assert.ok(r.report.rows.find(r => r.component === 'Icon').iconManifestLookup);
  assert.ok(r.report.rows.find(r => r.component === 'Dropdown').composedRoots.includes('gj-dropdown'));
});
test('已补齐的五处变体命中真实 Key，危险别名和禁用优先级保持一致', () => {
  fixture(`<button class="gj-selector-trigger gj-selector-trigger-error"><span class="gj-selector-placeholder">请选择</span></button>
    <button class="gj-selector-trigger" disabled><span class="chip-line"><span class="gj-selector-item chip-disabled"><span>资管产品</span></span></span></button>
    <label class="gj-radio-label forced-mousedown"><input class="gj-radio" type="radio"><span>单选项</span></label>
    <button class="gj-btn gj-btn-danger"><span class="gj-btn-icon" style="--gj-icon:url('icf_system_delete.svg')"></span>删除</button>
    <button class="gj-btn gj-btn-primary gj-btn-delete">删除</button>
    <button class="gj-selector-trigger gj-selector-trigger-error" disabled><span class="gj-selector-placeholder">请选择</span></button>`, file => {
    const r = roundTrip(file);
    assert.equal(r.items.length, 6);
    assert.equal(r.items[0].props.Error, 'true');
    assert.deepEqual(r.items[1].props, { size: 'Middle', state: 'disabled', focused: 'false' });
    assert.deepEqual(r.items[2].props, { disabled: 'false', checked: 'false', animation: 'mousedown' });
    for (const i of [3, 4]) {
      assert.equal(r.items[i].props.Size, 'Medium(32px)');
      assert.equal(r.items[i].overrides['Label#5856:0'], '删除');
    }
    assert.equal(r.items[3].props.Icon, 'left_icon');
    assert.equal(r.items[4].props.Icon, 'none');
    assert.ok(!Object.hasOwn(r.items[3].overrides, 'icon#5856:1'), '同名默认删除图标不重复 swap');
    assert.equal(r.items[5].props.Error, 'false');
    assert.equal(r.items[5].props.Disabled, 'true');
  });
});

test('密码输入框按真实尺寸、内容和可见状态映射，不能落入普通输入框',()=>{
 const schema=schemas.find(s=>s.component==='Input');
 const set=schema.variantSets.Input_Password;
 for(const size of ['small','medium','large'])for(const filled of [false,true])for(const visible of [false,true]){
  const props={Size:size,Filled:String(filled),Visible:String(visible)};
  const expected=set.variants.find(v=>JSON.stringify(v.properties)===JSON.stringify(props)||Object.keys(props).every(k=>v.properties[k]===props[k]));
  if(!expected)continue;
  fixture(`<div class="gj-input-wrap password ${size==='medium'?'':size}"><input type="${visible?'text':'password'}"${filled?' value="demo"':''}></div>`,file=>{
   const report=roundTrip(file);
   assert(fs.readFileSync(file,'utf8').includes(expected.componentKey));
  });
 }
});

test('重复同名 Radio/Checkbox 槽位按源节点逐个映射，保留每项真实文字和状态', () => {
  fixture(`<div class="gj-radio-group gj-radio-group-vertical"><label class="gj-radio-label"><input class="gj-radio" type="radio"><span>直签</span></label><label class="gj-radio-label"><input class="gj-radio" type="radio" checked><span>渠道</span></label><label class="gj-radio-label"><input class="gj-radio" type="radio" disabled><span>历史</span></label></div>
  <div class="gj-checkbox-group"><label class="gj-checkbox-label"><input class="gj-checkbox" type="checkbox" checked><span>股票</span></label><label class="gj-checkbox-label"><input class="gj-checkbox" type="checkbox"><span>基金</span></label></div>`, file => {
    const r = roundTrip(file);
    assert.equal(r.items.length, 2);
    const radio = r.items[0];
    assert.deepEqual(radio.props, { align: 'vertical', count: '3' });
    assert.equal(new Set(radio.children.map(c => c.targetNodeId)).size, 3);
    assert.deepEqual(radio.children.map(c => c.overrides['text:选择项']), ['直签', '渠道', '历史']);
    assert.deepEqual(radio.children.map(c => c.props.checked), ['false', 'true', 'false']);
    assert.equal(radio.children[2].props.disabled, 'true');
    assert.deepEqual(r.items[1].children.map(c => c.overrides['text:选择项']), ['股票', '基金']);
    assert.match(fs.readFileSync(file, 'utf8'), /data-figma-children=/);
  });
});
test('组内 Tabs 实际尺寸、顺序、活动状态及徽标保留', () => {
  fixture(`<div class="gj-tabs gj-tabs-highlight gj-tabs-small"><button class="gj-tab gj-tab-active"><span>资料</span></button><button class="gj-tab"><span>跟进</span><span class="gj-tab-badge">8</span></button><button class="gj-tab" disabled><span>归档</span></button></div>`, file => {
    const r = roundTrip(file), item = r.items[0];
    assert.equal(r.items.length, 1);
    assert.equal(item.props.count, '3');
    assert.equal(item.props.Size, 'Small');
    assert.deepEqual(item.children.map(c => c.overrides['text:Tab']), ['资料', '跟进', '归档']);
    assert.deepEqual(item.children.map(c => c.props.Size), ['Small', 'Small', 'Small']);
    assert.deepEqual(item.children.map(c => c.props.active), ['true', 'false', 'false']);
    assert.equal(item.children[1].overrides['TabBadge/Single Digit'], 'true');
    assert.equal(item.children[2].props.disabled, 'true');
  });
});
test('超出固定母版数量时自动回到组合，不丢子项，不套默认占位内容', () => {
  fixture(`<div class="gj-radio-group">${Array.from({length: 7}, (_, i) => `<label class="gj-radio-label"><input class="gj-radio" type="radio"><span>项目${i}</span></label>`).join('')}</div>`, file => {
    const r = roundTrip(file);
    assert.equal(r.items.length, 7);
    assert.equal(r.compositions.length, 1);
    assert.ok(r.compositions[0].sources.some(s => s.name === 'Radiobutton Group'));
    const tag = fs.readFileSync(file, 'utf8').match(/<div[^>]+>/)[0];
    assert.ok(!tag.includes('data-figma-key='));
    assert.ok(tag.includes('data-figma-compose='));
  });
});
test('Popover 两枚同名 Button 用不同源节点定位，并分别保留文字与变体', () => {
  fixture(`<div class="gj-popover"><strong class="gj-popover-title">即将删除记录</strong><p class="gj-popover-desc">删除后无法恢复</p><div class="gj-popover-actions"><button class="gj-btn gj-btn-secondary">取消</button><button class="gj-btn gj-btn-danger">删除</button></div></div>`, file => {
    const r = roundTrip(file), item = r.items[0];
    assert.equal(r.items.length, 1);
    assert.equal(item.props.button, '2');
    assert.equal(item.children.length, 2);
    assert.notEqual(item.children[0].targetNodeId, item.children[1].targetNodeId);
    assert.equal(item.children[0].targetName, item.children[1].targetName);
    assert.ok(Object.values(item.children[0].overrides).includes('取消'));
    assert.ok(Object.values(item.children[1].overrides).includes('删除'));
    assert.equal(item.overrides['text:任务创建成功'], '即将删除记录');
  });
});
test('资讯标题左右 Tag 以标题为锚点定位，缺省标签隐藏，不出现默认标签', () => {
  for (const [left, right] of [[true, true], [false, true], [true, false], [false, false]]) {
    fixture(`<div class="gj-news-title">${left ? '<span class="gj-tag">研究</span>' : ''}<span class="gj-news-title-text">行业报告</span>${right ? '<span class="gj-tag">置顶</span>' : ''}</div>`, file => {
      const r = roundTrip(file), item = r.items[0];
      assert.equal(r.items.length, 1);
      assert.equal(item.component, 'News');
      assert.equal(item.overrides['Text#5153:1'], '行业报告');
      assert.equal(item.overrides['LeftTag#5376:4'], left);
      assert.equal(item.overrides['RightTag#5153:0'], right);
      assert.equal(item.children[0].visible, left);
      assert.equal(item.children[1].visible, right);
      if (left) assert.ok(Object.values(item.children[0].overrides).includes('研究'));
      if (right) assert.ok(Object.values(item.children[1].overrides).includes('置顶'));
    });
  }
});
test('Avatar 真实图片填充及内嵌空状态图片均可解析，不退回母版图片', () => {
  const source = 'data:image/png;base64,iVBORw0KGgo=';
  fixture(`<span class="gj-avatar gj-avatar-picture"><img src="${source}"></span><img src="${source}" data-gj-pc-src="assets/images/empty/no-chart.png">`, file => {
    const r = roundTrip(file);
    assert.equal(r.items[0].overrides['image:@self'], source);
    assert.equal(r.items[1].component, 'Empty');
    assert.equal(r.items[1].props.type, 'no chart');
  });
});
test('图表与表单组合写明来源并保留真实 SVG/数据/字段，不使用固定整件 Key', () => {
  const raw = '<div class="gj-chart"><svg viewBox="0 0 400 200"><path d="M0 33 L80 29 L170 14"/><text x="7" y="11">增长 37%</text></svg></div><div class="gj-form-item"><label class="gj-form-label">客户</label><div class="gj-input-wrap"><input value="示例机构"></div></div>';
  fixture(raw, file => {
    const r = roundTrip(file);
    assert.equal(r.compositions.length, 1);
    const html = fs.readFileSync(file, 'utf8');
    assert.equal(html.replace(/\sdata-figma-(?:key|props|overrides|children|nodes|compose|parts)\s*=\s*(?:"[^"]*"|'[^']*')/g, ''), raw);
    assert.ok(r.compositions[0].sources.some(s => s.name === 'Chart_item/line'));
    assert.ok(r.items.some(i => i.component === 'Form' && i.children.some(c=>Object.values(c.overrides).includes('示例机构'))));
  });
});
test('重复槽位标记和组合/部件来源标记过时会阻断，重跑可幂等修复', () => {
  fixture('<div class="gj-radio-group"><label class="gj-radio-label"><input class="gj-radio" type="radio"><span>甲</span></label><label class="gj-radio-label"><input class="gj-radio" type="radio"><span>乙</span></label></div><div class="gj-dropdown"></div>', file => {
    roundTrip(file);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('targetNodeId', 'obsoleteTarget'));
    assert.equal(invoke(file, '--check').status, 1);
    roundTrip(file);
  });
});
test('每个结构化重复槽位的地址都属于实际登记变体，不能缺少某个数量/尺寸组合', () => {
  for (const s of schemas) for (const [name, set] of Object.entries(s.variantSets || {})) {
    if (![].concat(set.htmlBinding || []).some(h => h.instanceChildren)) continue;
    assert.deepEqual(Object.keys(set.instanceSlots).sort(), set.variants.map(v => v.nodeId).sort(), `${s.component}/${name}`);
    for (const slots of Object.values(set.instanceSlots)) {
      assert.equal(new Set(slots.map(s => s.nodeId)).size, slots.length);
      assert.ok(slots.every(s => s.name && /^\d+:\d+$/.test(s.nodeId)));
    }
  }
});
test('图标字体 class 与 Unicode 按真实 line/fill 命名空间映射，保留兼容别名', () => {
  const text = fs.readFileSync(path.join(ROOT, 'assets/icons/iconfont/font/iconfont-map.js'), 'utf8');
  const entries = [...text.matchAll(/"([^"]+)"\s*:\s*\{\s*"codepoint"\s*:\s*"([A-F0-9]+)"\s*,\s*"cssClass"\s*:\s*"([^"]+)"/g)];
  const general = JSON.parse(fs.readFileSync(path.join(ROOT, 'references/icons/manifest.json'))).icons;
  const keys = new Map(general.map(i => [i.name, i.figma.componentKey]));
  const html = entries.map(e => `<i class="${e[3].startsWith('gj-fill-') ? 'gj-fill' : 'gj-line'} ${e[3]}"></i>`).join('');
  fixture(html, file => assert.deepEqual(roundTrip(file).items.map(i => i.key), entries.map(e => keys.get(e[1]))));
  const glyphs = ['gj-line', 'gj-fill'].map(ns => entries.find(e => e[3].startsWith(ns + '-') && e[2] === 'F000'));
  fixture(glyphs.map(e => `<i class="${e[3].startsWith('gj-fill-') ? 'gj-fill' : 'gj-line'}">&#xF000;</i>`).join(''), file => assert.deepEqual(roundTrip(file).items.map(i => i.key), glyphs.map(e => keys.get(e[1]))));
  fixture('<i class="gj-icon" data-icon="icf_system_delete_back"></i>', file => assert.equal(roundTrip(file).items[0].key, keys.get('icf_system_delete-back')));
  const entry = entries.find(e => e[1] === 'icf_system_refresh');
  fixture(`<button class="gj-btn"><i class="gj-btn-icon gj-line ${entry[3]}"></i>更新</button>`, file => {
    const r = roundTrip(file).items[0]; assert.ok(Object.values(r.overrides).includes('更新'));assert.ok(Object.values(r.overrides).includes(keys.get(entry[1])));
  });
});
test('真实代码态没有 Figma 变体时保留组合，不冒用默认母版，设计库外变体仍拦截', () => {
  fixture('<button class="gj-btn gj-btn-loading">处理中</button><button class="gj-btn gj-btn-completed">已完成</button><button class="gj-time-item gj-time-item-disabled" disabled>08</button><button class="gj-time-item" disabled>09</button>', file => {
    const r=roundTrip(file);assert.equal(r.compositions.length,4);assert.equal(r.items.length,0);
    for(const m of fs.readFileSync(file,'utf8').matchAll(/<button[^>]*>/g))assert.ok(!m[0].includes('data-figma-key='));
  });
  fixture('<button class="gj-btn gj-btn-success">成功</button>', file=>assert.equal(invoke(file).status,1));
});
test('跨月选中端点优先选中态，真实 disabled 优先于范围和 Today',()=>{
  fixture('<button class="gj-calendar-day gj-calendar-day-other gj-calendar-day-end">1</button><button class="gj-calendar-day gj-calendar-day-selected gj-calendar-day-end gj-calendar-day-today" disabled>2</button>',file=>{
    const r=roundTrip(file);assert.equal(r.items[0].props.Disable,'false');assert.equal(r.items[0].props.status,'selected');assert.equal(r.items[0].props.Range_Edge,'end');
    assert.equal(r.items[1].props.Disable,'true');assert.equal(r.items[1].props.status,'default');assert.equal(r.items[1].props.Range_Edge,'none');assert.equal(r.items[1].props.Today,'false');
  });
});
test('NoChart 空状态保留真实文字与按钮，插图使用已登记的独立 NoChart 变体',()=>{
  fixture('<div class="gj-empty-state"><img src="assets/images/empty/no-chart.png"><span class="gj-empty-state__title">暂无收益数据</span><button class="gj-btn">重新查询</button></div>',file=>{
    const r=roundTrip(file);assert.equal(r.compositions.length,1);assert.deepEqual(r.items.map(i=>i.component),['Empty','Button']);assert.equal(r.items[0].props.type,'no chart');assert.ok(Object.values(r.items[1].overrides).includes('重新查询'));
  });
});
test('成组组件内部的注释和运行时模板不参与槽位数量计算',()=>{
  fixture(`<div class="gj-radio-group"><label class="gj-radio-label"><input class="gj-radio" type="radio"><span>真实甲</span></label><!-- <label class="gj-radio-label">假项</label> --><script>const template='<label class="gj-radio-label"><input disabled></label>';</script><label class="gj-radio-label"><input class="gj-radio" type="radio"><span>真实乙</span></label></div>`,file=>{
    const r=roundTrip(file);assert.equal(r.items.length,1);assert.equal(r.items[0].props.count,'2');assert.deepEqual(r.items[0].children.map(c=>c.overrides['text:选择项']),['真实甲','真实乙']);
  });
});
test('原生父组件不能吞掉内部代码态，组合回退后各可映射子组件继续处理',()=>{
 fixture('<div class="gj-popover"><strong class="gj-popover-title">处理中</strong><div class="gj-popover-actions"><button class="gj-btn gj-btn-loading">提交中</button></div></div>',file=>{
  const r=roundTrip(file);assert.equal(r.compositions.length,2);assert.ok(!fs.readFileSync(file,'utf8').match(/<div class="gj-popover"[^>]*data-figma-key=/));
 });
});
test('Empty 动作槽位保留真实按钮 Key 与属性，Popover 图标引用实际资源 Key',()=>{
 fixture('<div class="gj-empty-state gj-empty-state--text-only"><span class="gj-empty-state__title">尚无记录</span><button class="gj-btn gj-btn-secondary">添加记录</button></div><div class="gj-popover"><span class="gj-popover-icon" style="--gj-icon:url(\'icf_system_safety1-fill.svg\')"></span><strong class="gj-popover-title">已安全保存</strong><div class="gj-popover-actions"><button class="gj-btn">确认</button></div></div>',file=>{
  const r=roundTrip(file);assert.equal(r.items[0].props.Type,'TextOnly');assert.match(r.items[0].overrides['swap:Action'],/^[a-f\d]{40}$/);assert.ok(Object.values(r.items[0].overrides).includes('添加记录'));
  const icons=JSON.parse(fs.readFileSync(path.join(ROOT,'references/icons/manifest.json'))).icons;
  assert.equal(r.items[1].overrides['Instance#4518:103'],icons.find(i=>i.name==='icf_system_safety1-fill').figma.componentKey);
 });
});
test('Empty 整件的插图由 Type 承担，不误当成缺少的动作槽位',()=>{
 for(const action of [false,true])fixture(`<div class="gj-empty-state"><img src="assets/images/empty/empty.png"><span class="gj-empty-state__title">暂无记录</span>${action?'<button class="gj-btn gj-btn-secondary">新增</button>':''}</div>`,file=>{
  const r=roundTrip(file);assert.equal(r.items.length,1);assert.equal(r.items[0].props.Type,'Empty');assert.equal(r.items[0].props.Action,action?'Button':'None');
 });
});

test('PC 组件写入样式后仍保留内容 Key，修改 CSS 后 --check 拒绝旧声明',()=>{
  fixture('<button class="gj-btn" style="border:0;padding:0 8px">确认</button>', file=>{
    const r=roundTrip(file);
    const html=fs.readFileSync(file,'utf8');
    assert.ok(html.includes(r.items[0].key));
    assert.match(html,/data-figma-style-overrides='[^']*"read":\["border","padding"\]/);
    fs.writeFileSync(file,html.replace('0 8px','0 12px'));
    assert.notEqual(invoke(file,'--check').status,0);
    roundTrip(file);
    assert.match(fs.readFileSync(file,'utf8'),/"padding":"0 12px"/);
  });
});

test('第三方旧 DOM 兼容：左侧及卡片顶部 Ant div 页签不回退到默认文案，Key、顺序和状态保持', () => {
  const labels=['客户信息','账户信息','资产负债信息','服务产品','服务信息','主题'];
  const top=['客户基本信息','协议签署','客户特征','登录流水'];
  const list=(kind,items)=>'<div class="gj-tabs gj-tabs-'+kind+'">'+items.map((text,i)=>'<div class="ant-tabs-tab gj-tab'+(i?'':' gj-tab-active')+'"><div role="tab" class="ant-tabs-tab-btn">'+text+'</div></div>').join('')+'</div>';
  fixture(list('left',labels)+list('highlight',top),file=>{
    const {items}=roundTrip(file);
    assert.deepEqual(items[0].children.map(c=>c.overrides['text:Tabs']),labels);
    assert.deepEqual(items[1].children.map(c=>c.overrides['text:Tab']),top);
    assert.equal(new Set(items[0].children.map(c=>c.targetNodeId)).size,6);
    assert.equal(new Set(items[1].children.map(c=>c.targetNodeId)).size,4);
    assert.equal(items[0].children[0].props.State,'active');
    assert.equal(items[1].children[0].props.active,'true');
    assert.ok(items.flatMap(i=>i.children).every(c=>/^[a-f0-9]{40}$/.test(c.key)));
  });
});

test('未知页签文字结构不得生成只带默认文案的原生实例', () => {
  fixture('<div class="gj-tabs gj-tabs-left"><div class="gj-tab gj-tab-active"><div class="unknown-business-label">业务甲</div></div><div class="gj-tab"><div class="unknown-business-label">业务乙</div></div></div>',file=>{
    const result=roundTrip(file);
    const out=fs.readFileSync(file,'utf8');
    assert.match(out,/data-figma-compose=/);
    assert.doesNotMatch(out,/data-figma-key=/);
    assert.ok(result.compositions.length>0);
    assert.match(out,/业务甲/); assert.match(out,/业务乙/);
  });
});
