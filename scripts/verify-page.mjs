#!/usr/bin/env node
/**
 * scripts/verify-page.mjs
 *
 * 生成后一致性验证的最小可执行版本，配合
 * references/generation-verification.md 使用。
 *
 * 用法：
 *   node scripts/verify-page.mjs <html文件路径> [--width=1440,1280]
 *
 * 依赖 Playwright，已在仓库根目录 package.json 声明为 devDependency，
 * 首次使用前在仓库根目录执行一次 `npm install` 即可（本机无法联网安装时，
 * 可以在有权限的分析环境里跑，例如 Claude 的沙箱环境）。
 *
 * 输出：结构化 JSON 报告，写到 stdout；发现任何问题时以非 0 退出码
 * 结束，方便接入自动化流程。
 *
 * 本脚本只覆盖可以机械判定的部分：内容溢出、包围盒重叠、间距阶梯、
 * 图标与相邻文字颜色一致性、同行控件尺寸一致性、SVG 图表内文字非等比
 * 拉伸变形（preserveAspectRatio="none"）。尺寸是否命中具体组件
 * Token、浮层是否被正确触发、以及是否复用了共享组件而不是页面私有
 * 重画，仍需按 generation-verification.md 的流程人工核对，或按需继续
 * 扩展本脚本。
 *
 * 已知的误报类型（拿真实页面跑过之后确认过，报告里出现时先按这个核对，
 * 不要直接当缺陷处理）：
 * - overflow：某些组件故意让说明性文字比自己的布局列更宽、居中显示、不裁剪
 *   （例如分步任务组件 `.gj-step` 的步骤名文案比 32px 的圆点列宽很多，
 *   两侧对称溢出但不会被裁切、也不会盖住相邻步骤），这类"有意更宽、不裁剪"
 *   的标签需要人工确认是否真的视觉溢出，不能只看 scrollWidth/clientWidth。
 * - 设计内截断：元素自身声明 text-overflow:ellipsis（横向）或 -webkit-line-clamp（纵向）时，
 *   对应方向的裁切视为组件规则内的省略，不报 overflow。
 * - sibling-overlap：脚本已排除 SVG 内部元素（图表的网格线层、数值标签层等
 *   `<g>` 天然共享同一 viewBox 包围盒，不代表真的互相遮挡）；如果换用其他
 *   图表实现（非内联 SVG），需要自行确认是否要追加类似排除。
 * - icon-text-color-diff-needs-check：非 Button/Text Button 的图标经常故意
 *   使用独立语义色（例如信息提示图标用品牌蓝、次要图标用三级灰），差异本身
 *   不是缺陷，只有查不到对应组件规则记录时才需要去 Figma 或该组件的
 *   rules.md/schema.json 里确认。
 * - sibling-overlap（Badge 角标）：`.gj-badge-dot`/`.gj-badge-count` 通过
 *   `position:absolute` 故意叠在宿主图标/头像右上角（例如导航栏铃铛图标上的
 *   未读红点），这是 Badge 组件按 rules.md 的既定实现方式，不是缺陷；出现在
 *   报告里时先看两个元素是不是「Badge 角标 × 它所依附的图标/头像」，是的话
 *   直接跳过。
 * - icon-text-color-diff-needs-check（误配对）：脚本按 DOM 顺序找"图标+相邻
 *   文字"配对，遇到 Badge/Tag 等角标和旁边不相关的图标或用户名文字被当成一对
 *   比较颜色时（例如导航栏图标 vs 它角标上的数字、头像占位图标 vs 页面上不相关
 *   的用户名文案），这不是同一组"图标+说明文字"，颜色差异没有意义，应先确认
 *   两个元素是否真的属于同一个组件实例再判断。
 * - sibling-overlap（sticky 操作列 × 被滚动列）：`.gj-table-wrap` 真的横向溢出、
 *   `has-overflow` 也正确挂上时，`position:sticky;right:0` 的 `.gj-table-action`
 *   操作列本来就设计成压在被滚动出去的其他列上方（类似 Excel 冻结列），阴影就是
 *   用来提示这里还有更多内容（见 TBL-007）；这类重叠先看是否伴随
 *   scrollable-needs-affordance-check 一起出现、且重叠方是 `.gj-table-action`，
 *   是的话不是缺陷，跳过。
 * - Audio 的 `.gj-audio-progress-track` 与同容器 range input 是同一滑块的视觉轨道和
 *   命中层，必须重叠；Mini 21px、控制区 18px、Full 控制区 26px gap 为 Figma
 *   实测组件值，不套页面布局间距阶梯。
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SPACING_LADDER = [4, 8, 12, 16, 20, 24, 32, 40, 48];

// 设计上就需要覆盖其它内容的浮层类组件，重叠检查时跳过。
const OVERLAY_CLASS_RE =
  /\b(gj-modal|gj-drawer|gj-toast|gj-notification|gj-tooltip|gj-popover|gj-dropdown|gj-mask|gj-scrim|gj-message|gj-cascader-panel)\b/;

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0 || args[0].startsWith('--')) {
    console.error('用法: node scripts/verify-page.mjs <html文件路径> [--width=1440,1280]');
    process.exit(2);
  }
  const filePath = args[0];
  let widths = [1440, 1280];
  for (const a of args.slice(1)) {
    if (a.startsWith('--width=')) {
      widths = a
        .slice('--width='.length)
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0);
    }
  }
  return { filePath, widths };
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch (err) {
    console.error(
      '[verify-page] 找不到 playwright，请先在仓库根目录执行 `npm install`（依赖已在 package.json 声明）。'
    );
    console.error(String(err && err.message ? err.message : err));
    process.exit(3);
  }
}

// 在页面里执行的检查逻辑（会被 page.evaluate 注入，只能用浏览器内置 API）。
function collectFindingsInPage({ spacingLadder, overlayClassSource, enhanced, gallery }) {
  const overlayClassRe = new RegExp(overlayClassSource);
  const findings = [];
  const tolerance = 3; // px 取整/边框/字体渲染误差

  function describe(el) {
    if (!el) return '(unknown)';
    const id = el.id ? `#${el.id}` : '';
    const cls = el.className && typeof el.className === 'string'
      ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.')
      : '';
    return `${el.tagName.toLowerCase()}${id}${cls}`;
  }

  function isVisible(el) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isOverlayEl(el) {
    if (overlayClassRe.test(el.className || '')) return true;
    const cs = getComputedStyle(el);
    return cs.position === 'fixed';
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function isSvgInternal(el) {
    // 图表/图标内部的 <g>/<text>/<line>/<path> 等 SVG 子元素按图层组织，
    // 同一 viewBox 下的多个 <g> 包围盒天然互相覆盖（网格线层、数值标签层等），
    // 这类重叠是图表的正常结构，不是 DOM 布局意义上的"兄弟节点互相盖住"。
    return el.namespaceURI === SVG_NS;
  }

  // Only the enhanced entry uses DOM evidence. Keep the classic diagnostics stable.
  function address(el) {
    const parts = [];
    for (let e=el;e && e!==document.documentElement;e=e.parentElement) {
      if(e.id && document.querySelectorAll('#'+CSS.escape(e.id)).length===1){
        parts.unshift('#'+CSS.escape(e.id));break;
      }
      parts.unshift(e.localName+':nth-child('+([...e.parentElement.children].indexOf(e)+1)+')');
    }
    return parts.join('>');
  }

  function designedOverlap(parent, a, b) {
    const pair=(x,y)=>(a.matches(x)&&b.matches(y))||(a.matches(y)&&b.matches(x));
    const absolute=el=>getComputedStyle(el).position==='absolute';
    if (parent.matches('table') && pair('colgroup','thead,tbody,tfoot')) return '表格列定义与行组共享网格';
    if (parent.matches('tr') && parent.closest('.gj-table-wrap.has-overflow')) {
      const sticky=[a,b].find(el=>el.matches('.gj-table-action') && getComputedStyle(el).position==='sticky');
      const wrap=parent.closest('.gj-table-wrap');
      if(sticky && wrap.scrollWidth>wrap.clientWidth && ![a,b].every(el=>el.matches('.gj-table-action')))
        return '表格横向溢出且操作列固定，滚动线索另查';
    }
    if(parent.matches('.cloud')&&pair('.bubble','.bubble')){
      const [x,y]=[a,b].map(e=>e.getBoundingClientRect());
      const round=e=>/^(50%|999px|9999px)$/.test(getComputedStyle(e).borderRadius);
      if(x.width===x.height&&y.width===y.height&&[a,b].every(round)&&
        Math.hypot(x.left+x.width/2-y.left-y.width/2,x.top+x.height/2-y.top-y.height/2)>=(x.width+y.width)/2)
        return '气泡矩形相交，按圆心距核对无圆形相交';
    }
    if(parent.matches('.avatar-group,.gj-avatar-group')&&pair('.gj-avatar','.gj-avatar')&&
      a.offsetWidth===b.offsetWidth&&(getComputedStyle(b).marginLeft==='-8px'||getComputedStyle(a).marginRight==='-8px')&&
      Math.abs(a.getBoundingClientRect().right-b.getBoundingClientRect().left-8)<.01)
      return '等尺寸头像组按负边距叠放 8px';
    if(!absolute(a)&&!absolute(b))return;
    if(parent.matches('.gj-news-thumb')&&pair('img','.gj-tag-corner')){
      const tag=[a,b].find(e=>e.matches('.gj-tag-corner'));
      if(absolute(tag)&&tag.offsetTop===0&&tag.offsetLeft===0&&tag.offsetWidth<=parent.clientWidth&&tag.offsetHeight<=parent.clientHeight)
        return '新闻缩略图内左上角标';
    }
    if(parent.matches('.gj-input-wrap.textarea-wrap')&&pair('textarea','.gj-input-count')){
      const text=parent.querySelector('textarea'),counter=parent.querySelector('.gj-input-count');
      if(text.getBoundingClientRect().right-parseFloat(getComputedStyle(text).paddingRight)<=counter.getBoundingClientRect().left)
        return '计数器位于文本框预留的右侧空间';
    }
    if(parent.matches('.gj-metric-color-card')&&[a,b].some(e=>e.matches('.gj-metric-color-card-illustration'))){
      const img=[a,b].find(e=>e.matches('.gj-metric-color-card-illustration'));
      const cs=getComputedStyle(img),rect=img.getBoundingClientRect();
      const range=document.createRange();range.selectNodeContents(a===img?b:a);
      const walker=document.createTreeWalker(a===img?b:a,NodeFilter.SHOW_TEXT);
      let clear=true;
      while(walker.nextNode()){
        if(!walker.currentNode.textContent.trim())continue;
        range.selectNodeContents(walker.currentNode);
        if([...range.getClientRects()].some(t=>t.right>rect.left&&t.bottom>rect.top))clear=false;
      }
      if(clear&&img.offsetWidth===80&&img.offsetHeight===60&&cs.right==='0px'&&cs.bottom==='0px')return '指标卡右下插图 80×60，未压到文字';
    }
    if(parent.matches('.gj-carousel')&&pair('.gj-carousel-track','.gj-carousel-arrow,.gj-carousel-indicator'))return '轮播控制层';
    if(parent.matches('.gj-avatar-badge')&&pair('.gj-avatar','.gj-badge-count,.gj-badge-dot'))return '头像角标';
    if(parent.matches('.gj-gridnav-icon-wrap')&&pair('.gj-gridnav-icon','.badge-number,.badge-dot'))return '宫格图标角标';
    if(parent.matches('.gj-slider')&&pair('input[type=range]','.gj-slider-track,input[type=range]'))return '滑块轨道与范围控件';
    if(parent.matches('.gj-image-thumb,.gj-image-preview,.gj-news-card')&&pair('img','.gj-image-thumb-overlay,.gj-image-preview-actions,.gj-news-card-overlay'))return '图片内操作或标题覆盖层';
    if(gallery==='preview/modal/index.html' && parent.matches('.modal-stage')&&pair('.stage-placeholder','#scrim.demo-scrim.show'))return 'Modal 覆盖演示底层';
  }

  function scrollEvidence(el,dx,dy){
    if(dx===dy||!el.matches('.state-scroll,.docs-spec-table-wrap,.gj-time-column,#scrollDemo,#fixedActionDemo,.interaction-stage'))return;
    const cs=getComputedStyle(el),axis=dx?'Left':'Top',key='scroll'+axis;
    const max=dx?el.scrollWidth-el.clientWidth:el.scrollHeight-el.clientHeight;
    const native=cs.scrollbarWidth!=='none'&&getComputedStyle(el,'::-webkit-scrollbar').display!=='none';
    const thumb=el.id==='scrollDemo'&&el.parentElement.querySelector('#scrollThumb');
    if(!native&&!(thumb&&isVisible(thumb)))return;
    const old=el[key],set=value=>el.scrollTo({[axis.toLowerCase()]:value,behavior:'instant'});
    try{set(max);if(Math.abs(el[key]-max)>1)return}finally{set(old)}
    if(Math.abs(el[key]-old)<1)return '预览滚动区有'+(native?'浏览器滚动条样式':'可见滚动滑块')+'，可到末端 '+max+'px 并还原';
  }

  function clippingReason(el) {
    if(gallery==='preview/drawer/index.html'&&el.id==='stage'){
      const drawer=el.querySelector(':scope > #demoDrawer.is-closed[inert][aria-hidden=true]');
      const rect=el.getBoundingClientRect();
      if(drawer&&drawer.getBoundingClientRect().left>=rect.right&&
        [...el.children].filter(c=>c!==drawer&&isVisible(c)).every(c=>c.getBoundingClientRect().right<=rect.right+1&&c.scrollWidth<=c.clientWidth+1))
        return '关闭态 inert 抽屉移出画框，底层内容未越界';
    }
    if(el.matches('.gj-timeline-h-viewport')&&el.parentElement.matches('.gj-timeline-h-shell')&&
       el.querySelector(':scope > .gj-timeline-h')&&el.scrollHeight<=el.clientHeight+tolerance&&
       [...el.parentElement.querySelectorAll(':scope > button.gj-timeline-arrow')].filter(isVisible).length===2)
      return '横向时间轴由双箭头控制，另验可达性';
    if(!el.matches('.gj-image-thumb,.gj-image-preview,.gj-avatar'))return;
    const image=el.querySelector(':scope > img');
    if(!image||!image.naturalWidth||getComputedStyle(image).objectFit!=='cover')return;
    if([...el.childNodes].some(n=>n.nodeType===3&&n.nodeValue.trim()))return;
    const bounds=el.getBoundingClientRect();
    for(const child of el.children){
      if(child===image)continue;
      if(!child.matches('.gj-image-thumb-overlay,.gj-image-preview-actions'))return;
      const r=child.getBoundingClientRect();
      if(r.left<bounds.left||r.right>bounds.right||r.top<bounds.top||r.bottom>bounds.bottom||
         child.scrollWidth>child.clientWidth+tolerance||child.scrollHeight>child.clientHeight+tolerance)return;
    }
    const img=image.getBoundingClientRect();
    if(img.width+tolerance<el.clientWidth||img.height+tolerance<el.clientHeight)return;
    return '仅裁切 cover 图片或行框余量，操作层仍在可见区域';
  }

  function isIntentionalAudioOverlap(parent, a, b) {
    if (!parent.classList.contains('gj-audio-progress')) return false;
    const pair = [a, b];
    return pair.some((el) => el.classList.contains('gj-audio-progress-track')) &&
      pair.some((el) => el.matches('input[type="range"]'));
  }

  function isComponentGapException(el) {
    return el.matches('.gj-audio-mini,.gj-audio-bar,.gj-audio-controls,.gj-audio-bar-controls,.gj-audio-full-controls');
  }

  function matchesComponentGapToken(el, value) {
    const tokens = [
      ['.gj-search', ['--gj-search-gap']],
      ['.gj-carousel-indicator', ['--ds-component-carousel-indicator-gap']],
      ['.gj-calendar-weekdays,.gj-calendar-days', ['--ds-component-date-picker-compact-grid-column-gap', '--ds-component-date-picker-compact-grid-row-gap']],
      ['.gj-timeline-v-item', ['--ds-component-timeline-v-item-column-gap']],
    ];
    const cs = getComputedStyle(el);
    return tokens.some(([selector, names]) => el.matches(selector) && names.some(name => {
      const expected = parseFloat(cs.getPropertyValue(name));
      return Number.isFinite(expected) && Math.abs(expected - value) < 0.05;
    }));
  }

  // ---- 1. 内容溢出 ----
  const allEls = Array.from(document.querySelectorAll('body *'));
  for (const el of allEls) {
    if (!isVisible(el)) continue;
    const cs = getComputedStyle(el);
    const overflowX = cs.overflowX;
    const overflowY = cs.overflowY;
    const isScrollable = (v) => v === 'auto' || v === 'scroll';
    // overflow:visible 意味着内容根本不会被裁切，只是几何上比自己的盒子宽/高
    // （常见于故意居中且不裁剪的说明文字，例如分步任务组件的步骤名称），
    // 这种情况没有"内容丢失"，是否与相邻内容视觉冲突交给下面的兄弟重叠检查
    // 单独判断，这里不重复上报。
    const clipsX = overflowX === 'hidden' || overflowX === 'clip';
    const clipsY = overflowY === 'hidden' || overflowY === 'clip';
    const scrollableX = isScrollable(overflowX);
    const scrollableY = isScrollable(overflowY);
    // 组件规则明确声明的截断不是内容丢失：单行 text-overflow:ellipsis 的横向裁切、
    // -webkit-line-clamp 多行截断的纵向裁切（例如 News 标题单行省略、摘要两行省略，2026-10-26）。
    const designedEllipsisX = cs.textOverflow === 'ellipsis';
    const lineClamp = cs.webkitLineClamp || cs.getPropertyValue('-webkit-line-clamp');
    const designedClampY = lineClamp && lineClamp !== 'none';
    // Library-defined viewports intentionally crop slides / a sole cover image, not page content.
    const carouselViewport = el.matches('.gj-carousel') && el.querySelector(':scope > .gj-carousel-track > .gj-carousel-slide');
    const coverImage = el.matches('.gj-image-thumb') && el.querySelector(':scope > img.gj-image-thumb-img:only-child');
    const designedCover = coverImage && getComputedStyle(coverImage).objectFit === 'cover';
    const overflowsX = el.scrollWidth > el.clientWidth + tolerance && !designedEllipsisX && !carouselViewport && !designedCover;
    const overflowsY = el.scrollHeight > el.clientHeight + tolerance && !designedClampY && !designedCover;
    if ((overflowsX && clipsX) || (overflowsY && clipsY)) {
      findings.push({
        type: 'overflow',
        ...(enhanced ? {reason:clippingReason(el)} : {}),
        selector: describe(el),
        detail: `内容被裁切: scrollWidth=${el.scrollWidth} clientWidth=${el.clientWidth}, scrollHeight=${el.scrollHeight} clientHeight=${el.clientHeight}`,
      });
    } else if ((overflowsX && scrollableX) || (overflowsY && scrollableY)) {
      // 刻意可滚动但需要人工确认是否有可感知的滚动线索（滚动条/渐隐遮罩/提示）。
      findings.push({
        type: 'scrollable-needs-affordance-check',
        ...(enhanced&&gallery?{target:address(el),reason:scrollEvidence(el,overflowsX,overflowsY)}:{}),
        selector: describe(el),
        detail: '内容确实超出，容器已声明 overflow:auto/scroll，需人工确认是否有可见滚动线索',
      });
    }
  }

  // ---- 2. 兄弟节点包围盒重叠 ----
  const parents = new Set(allEls.map((el) => el.parentElement).filter(Boolean));
  for (const parent of parents) {
    const kids = Array.from(parent.children).filter(
      (el) => el.nodeType === 1 && isVisible(el) && !isOverlayEl(el)
    );
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i];
        const b = kids[j];
        if (isOverlayEl(a) || isOverlayEl(b)) continue;
        if (isSvgInternal(a) || isSvgInternal(b)) continue;
        if (isIntentionalAudioOverlap(parent, a, b)) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const overlapX = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const overlapY = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (overlapX > tolerance && overlapY > tolerance) {
          findings.push({
            type: 'sibling-overlap',
            ...(enhanced ? {reason:designedOverlap(parent,a,b)} : {}),
            selector: `${describe(a)} × ${describe(b)}`,
            detail: `重叠区域约 ${Math.round(overlapX)}×${Math.round(overlapY)}px，父容器 ${describe(parent)}`,
          });
        }
      }
    }
  }

  // ---- 3. 间距阶梯 ----
  const containers = allEls.filter((el) => {
    const cs = getComputedStyle(el);
    return (cs.display === 'flex' || cs.display === 'inline-flex' || cs.display === 'grid') && isVisible(el);
  });
  for (const el of containers) {
    if (isComponentGapException(el)) continue;
    const cs = getComputedStyle(el);
    const gapProps = [
      ['gap', cs.gap],
      ['rowGap', cs.rowGap],
      ['columnGap', cs.columnGap],
    ];
    if(enhanced){
      gapProps.shift(); // gap shorthand repeats the same computed longhands.
      if(cs.rowGap===cs.columnGap){
        const vertical=cs.display==='grid'?cs.gridTemplateColumns.split(' ').length===1:cs.flexDirection.startsWith('column');
        gapProps.splice(vertical?1:0,1);
      }
    }
    for (const [name, raw] of gapProps) {
      if (!raw || raw === 'normal') continue;
      const values = raw
        .split(' ')
        .map((v) => parseFloat(v))
        .filter((v) => Number.isFinite(v) && v !== 0);
      for (const v of values) {
        const rounded = enhanced?v:Math.round(v);
        const checkLabel=enhanced&&el.matches('.cell-check-pair > label')&&!!el.querySelector(':scope > input.gj-checkbox')&&name==='columnGap';
        if (checkLabel?v!==8:!spacingLadder.includes(rounded) && !matchesComponentGapToken(el, v)) {
          findings.push({
            type: 'spacing-off-ladder',
            ...(enhanced ? {target:address(el),field:name,actual:raw,
              checkLabel,
              verticalForm:el.matches('.gj-form-item:not(.gj-form-item-horizontal)') && cs.display==='grid' && cs.gridTemplateColumns.split(' ').length===1,
              shell:!!gallery && !el.closest('[class^=gj-],[class*=" gj-"]') && !!el.closest('.controls,.control-panel,.control-fields,.control-grid,.interactive-controls,.docs-spec-table,.icon-grid,.icon-scale,.icon-tags,.docs-control-panel,.control-card')} : {}),
            selector: describe(el),
            detail: checkLabel?`复选框与标签间距 ${raw}，应为 8px`:`${name}=${raw}（计算值 ${rounded}px 不在阶梯 [${spacingLadder.join('/')}] 上）`,
          });
        }
      }
    }
  }

  // ---- 4. Icon 与相邻文字颜色一致性 ----
  const iconEls = allEls.filter((el) => {
    if (!isVisible(el)) return false;
    const cls = el.className && typeof el.className === 'string' ? el.className : '';
    if (!/\bicon\b|\bico-|-icon\b|icf_/i.test(cls) && el.tagName.toLowerCase() !== 'svg') return false;
    const rect = el.getBoundingClientRect();
    // 图标通常是较小的方形元素，避免把大块背景图误判为图标。
    return rect.width > 0 && rect.width < 40 && rect.height > 0 && rect.height < 40;
  });
  // SKILL.md 明确写死的硬规则只覆盖 Button / Text Button：其 Icon 必须
  // currentColor 跟随按钮文字同色。其余组件（Alert、DatePicker 触发器等）
  // 的图标经常故意使用独立于正文的语义色（信息蓝、三级文字灰等），差异本身
  // 不是缺陷，只有在没有对应组件 rules.md/schema.json 记录时才需要人工确认
  // 是否走查过 Figma；所以这里按容器类型分两档上报，而不是一律判定为缺陷。
  const STRICT_CURRENTCOLOR_RE = /\b(gj-btn|gj-text-btn)\b/;
  for (const icon of iconEls) {
    const meta=enhanced&&icon.closest('.gj-news-meta-item');
    if(meta&&icon.matches('svg')&&icon.parentElement.matches('.gj-news-meta-icon')&&
       getComputedStyle(icon).color===getComputedStyle(icon.parentElement).color)continue;
    const container = meta || icon.closest('button, a, .gj-btn, .gj-text-btn, .gj-tag, .gj-tabs-button, li, label') || icon.parentElement;
    if (!container) continue;
    const textNodeParent = Array.from(container.querySelectorAll('*')).find((el) => {
      if (el === icon || icon.contains(el) || el.contains(icon)) return false;
      const text = (el.textContent || '').trim();
      return text.length > 0 && el.children.length === 0;
    });
    const direct=enhanced && container.matches('.gj-btn,.gj-text-btn,.gj-news-meta-item') &&
      [...container.childNodes].some(n=>n.nodeType===3&&n.nodeValue.trim());
    if (!textNodeParent && !direct) continue;
    const iconCs = getComputedStyle(icon);
    const textCs = getComputedStyle(direct?container:textNodeParent);
    const iconColor =
      iconCs.backgroundColor !== 'rgba(0, 0, 0, 0)' && iconCs.maskImage !== 'none'
        ? iconCs.backgroundColor
        : iconCs.color;
    const textColor = textCs.color;
    if (iconColor && textColor && iconColor !== 'rgba(0, 0, 0, 0)' && iconColor !== textColor) {
      const isStrict = STRICT_CURRENTCOLOR_RE.test(container.className || '');
      findings.push({
        type: isStrict ? 'icon-text-color-mismatch' : 'icon-text-color-diff-needs-check',
        selector: `${describe(icon)} vs ${describe(direct?container:textNodeParent)}`,
        ...(enhanced ? {target:address(icon),field:'color',actual:iconColor,
          semantic:icon.matches('.gj-upload-dropzone > .gj-upload-dropzone-icon')?'upload':
            icon.matches('.gj-alert-info > .gj-alert-icon')?'info':
            icon.closest('.gj-video-playlist-item.is-current .gj-video-playlist-current-icon')?'current':
            icon.closest('.gj-metric-label .metric-tooltip-trigger')?'hint':null,
          shell:gallery==='preview/icons/index.html' && !!icon.closest('.icon-card,.icon-scale'),
          avatar:icon.matches('.gj-avatar > .gj-avatar-icon'),
          graphic:icon.matches('img, .gj-gridnav-icon-wrap:has(img)')} : {}),
        detail: isStrict
          ? `Button/Text Button 的 Icon 必须 currentColor 跟随文字：icon=${iconColor} text=${textColor}`
          : `icon=${iconColor} text=${textColor}（非 Button/Text Button，可能是有意的语义色，需核对该组件 rules.md/schema.json 是否记录了此例外）`,
      });
    }
  }

  // ---- 5b. SVG 非等比拉伸（preserveAspectRatio="none" 导致文字变形）----
  const svgEls = allEls.filter((el) => el.tagName && el.tagName.toLowerCase() === 'svg');
  for (const svg of svgEls) {
    const par = svg.getAttribute('preserveAspectRatio');
    if (par && par.trim() === 'none') {
      const hasText = !!svg.querySelector('text');
      if (hasText) {
        findings.push({
          type: 'svg-non-uniform-scale',
          selector: describe(svg),
          detail: `preserveAspectRatio="none" 且内部含 <text>，容器宽高比与 viewBox 不一致时文字会被非等比拉伸变形，禁止使用`,
        });
      }
    }
  }

  // ---- 5. 同行控件尺寸一致性 ----
  const rowContainers = allEls.filter((el) => {
    const cs = getComputedStyle(el);
    return (
      isVisible(el) &&
      (cs.display === 'flex' || cs.display === 'inline-flex') &&
      cs.flexDirection.startsWith('row')
    );
  });
  const CONTROL_CLASS_RE =
    /\b(gj-btn|gj-input-wrap|gj-field|gj-select-trigger|gj-selector-trigger|gj-date-picker-trigger|gj-time-picker-trigger|gj-cascader-trigger)\b/;
  for (const row of rowContainers) {
    const kids = Array.from(row.children).filter(
      (el) => isVisible(el) && CONTROL_CLASS_RE.test(el.className || '')
    );
    if (kids.length < 2) continue;
    const heights = kids.map((el) => Math.round(el.getBoundingClientRect().height));
    const distinct = Array.from(new Set(heights));
    if (distinct.length > 1) {
      findings.push({
        type: 'row-control-height-mismatch',
        ...(enhanced&&gallery?{reason:
          gallery==='preview/input/index.html'&&row.closest('.combo-card.wrong')?.querySelector('.combo-title')?.textContent.includes('禁止')?'明确标注禁止的反例':
          gallery==='preview/upload/index.html'&&row.matches('.button-showcase')&&kids.every(e=>e.matches('.gj-btn'))?'独立尺寸陈列，逐按钮另查规格':undefined}:{}),
        selector: describe(row),
        detail: `同一行内控件高度不一致: ${kids.map((el, i) => `${describe(el)}=${heights[i]}px`).join(', ')}`,
      });
    }
  }

  // 相同 type+selector+detail 的发现去重合并，避免同一类问题在页面里
  // 出现几十次时把报告刷屏（例如同一个共享类在页面里重复了很多次）。
  const seen = new Map();
  for (const f of findings) {
    const key = `${f.type}|${f.selector}|${f.detail}`+(enhanced ? JSON.stringify([f.target,f.reason,f.shell]) : "");
    if (seen.has(key)) {
      seen.get(key).count += 1;
    } else {
      seen.set(key, { ...f, count: 1 });
    }
  }
  return Array.from(seen.values());
}

export function scanPC(page, {enhanced=false,gallery}={}) {
  return page.evaluate(collectFindingsInPage, {
    spacingLadder: SPACING_LADDER, overlayClassSource: OVERLAY_CLASS_RE.source, enhanced, gallery,
  });
}

async function checkAtWidth(chromium, fileUrl, width) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message ? e.message : e)));
    await page.goto(fileUrl, { waitUntil: 'networkidle' });
    const findings = await scanPC(page);
    return { width, pageErrors, findings };
  } finally {
    await browser.close();
  }
}

async function main() {
  const { filePath, widths } = parseArgs(process.argv);
  const absPath = path.resolve(filePath);
  const fileUrl = pathToFileURL(absPath).href;
  const { chromium } = await loadPlaywright();

  const report = { file: absPath, widths: [], summary: {} };
  let totalFindings = 0;

  for (const width of widths) {
    const result = await checkAtWidth(chromium, fileUrl, width);
    totalFindings += result.findings.length;
    report.widths.push(result);
  }

  report.summary = {
    totalFindings,
    note:
      '本报告只覆盖溢出/重叠/间距阶梯/图标文字同色/同行控件高度五类机械检查；' +
      '尺寸是否命中组件 Token、浮层是否正确触发、是否复用共享组件等仍需按 ' +
      'generation-verification.md 流程人工核对。',
  };

  console.log(JSON.stringify(report, null, 2));
  process.exit(totalFindings > 0 ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const enhanced = args.some(a => /^--(task|plan|reference|catalog|library)(=|$)/.test(a));
  const run = enhanced
    ? import('./accept-ui.cjs').then(m => m.default(args))
    : main();
  run.catch((err) => {
    console.error('[verify-page] 运行失败:', err);
    process.exit(4);
  });
}
