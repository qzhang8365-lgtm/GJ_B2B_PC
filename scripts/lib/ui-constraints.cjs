'use strict';
// Only the state card on the registered preview simulates Hover without a pointer.
const simulate=[{preview:'preview/pagination/index.html',selector:'.state-card .gj-page-btn.hover-demo',state:'hover'}];
function apply(items,spec,preview){
  for(const node of items){
    const has=c=>node.cls.includes(c);
    const s=spec[node.index];
    if(!s)continue;
    if(has('gj-divider-plain')&&has('gj-divider')&&!node.text&&!node.hasText){
      // A line with no label paints no glyphs. Keep the stroke and pseudo-element checks.
      for(const k of ['fontSize','lineHeight','fontWeight'])delete s[k];
    }
    if(has('gj-checkbox-group')){
      for(const k of ['columnGap','rowGap'])s[k]={value:'16px',min:true,source:'checkbox/rules.md · 多个选项间距不小于 16px'};
    }
    if(has('gj-carousel')){
      // Carousel height is configurable. Compare each slide with the frame and with the design.
      delete s.height;
      for(const slide of items.filter(i=>i.cls.includes('gj-carousel-slide'))){
        let parent=items[slide.parent];
        while(parent&&!parent.cls.includes('gj-carousel'))parent=items[parent.parent];
        if(parent===node)(spec[slide.index]??={}).height={value:node.layoutHeight||node.rect.height+'px',source:'carousel/rules.md · 同一轮播内各屏等高'};
      }
    }
    if(['th','td'].includes(node.tag)&&preview==='preview/patterns/search-list.html'&&s.paddingRight){
      const children=items.filter(i=>i.parent===node.index);
      const checkbox=children.length===1&&children[0].cls.includes('gj-checkbox')&&children[0];
      if(checkbox&&!node.text){
        const left=checkbox.rect.x-node.rect.x;
        const right=node.rect.width-checkbox.rect.width-left;
        s.paddingRight.context='单元格内复选框实际留白左 '+left+'px、右 '+right+'px。此处核对 CSS 内边距';
        s.paddingRight.area='pattern-css';
      }
    }
    if(has('gj-avatar-letter')&&preview==='preview/avatar/index.html'){
      for(const k of ['fontSize','lineHeight','fontWeight'])if(s[k])s[k].advisory='AVT-001 仅有比例参考，核定字母头像字号与字重前需人工确认';
    }
    if(has('gj-checkbox-label')&&items[node.parent]?.cls.includes('check-row')&&
        /^preview\/(toast|modal|notification|tooltip|skeleton|drawer)\/index\.html$/.test(preview)){
      if(s.fontSize)s.fontSize.area='preview-controls';
    }
  }
}
module.exports={apply,simulate};
