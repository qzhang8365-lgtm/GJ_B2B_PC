// Inlined into the installation's preview/index.html only. Keep the same
// navigation and use the selected page's original URL to resolve relative links.
(() => {
  const root = new URL('../', document.baseURI).href;
  const key = url => url.href.startsWith(root) ? decodeURIComponent(url.href.slice(root.length).split(/[?#]/)[0]) : '';
  const text = url => window.GJ_PAGES[key(url)]?.[1];
  const escape = s => s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
  const docs = window.GJ_LOCAL_DOCS;
  const script = source => '<script>'+source.replace(/<\/script/gi,'<\\/script')+'<\/script>';
  const svg = (docs?.['assets/icons/icon-content.json'] || window.GJ_ICON_CONTENT)?.svg;
  const encoded = new Map();
  function asset(url) {
    const name = key(url);
    if (!name) return;
    if (encoded.has(name)) return encoded.get(name);
    const row = window.GJ_PACKED_ICONS[name];
    const icon = name.startsWith('assets/icons/iconfont/') && svg?.[name.split('/').pop()];
    const mime = {png:'png',jpg:'jpeg',svg:'svg+xml'}[name.split('.').pop()];
    if (row) encoded.set(name,'data:image/'+mime+';base64,'+row[1]);
    if (icon) encoded.set(name,'data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(icon))));
    return encoded.get(name);
  }
  // URLs in preview CSS and runtime templates can be relative to a stylesheet.
  function masks(source) {
    return source.replace(/url\((?:\\?["'])?[^()\s]*?\/(icf_[\w.-]+\.svg)(?:\\?["'])?\)/gi,(all,name)=>{
      const value=asset(new URL('assets/icons/iconfont/'+name,root));
      return value ? 'url('+value+')' : all;
    });
  }
  window.gjPreviewAsset = asset;
  window.gjLocalJson = (base, url) => {
    const value = docs?.[key(new URL(url,base))];
    if (value===undefined) throw Error('缺少离线资料 '+url);
    return Promise.resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
  };
  window.gjOpenPage = (frame, href) => {
    const url = new URL(href,document.baseURI);
    if (key(url)==='preview/patterns/index.html' && docs) {
      return window.gjOpenPage(frame,'patterns/search-list.html');
    }
    if (key(url)==='preview/tabs/composition.html') {
      return window.gjOpenPage(frame,'tabs/index.html#tabs-cases');
    }
    let html = text(url);
    frame.dataset.page = href;
    if (!html) {frame.removeAttribute('srcdoc');frame.src = href;return;}
    // Embedded pages have about:srcdoc as their location. Resolve script-relative
    // paths against the original source, including nested mobile pattern scripts.
    const local = source => source.replace(/\blocation\.href\b/g,'document.baseURI')
      .replace(/\blocation\.protocol\b/g,'new URL(document.baseURI).protocol')
      .replace(/\bfetch\((?=['"][^'"]+\.json)/g,'parent.gjLocalJson(document.baseURI,');
    html = local(html).replace(/<script\b[^>]*?\ssrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi,(tag,src)=>{
      const file = new URL(src,url), code = text(file);
      return code===undefined ? tag : script(local(code).replace(/document\.currentScript\.src/g,()=>JSON.stringify(file.href)));
    });
    html = html.replace(/(\ssrc=["'])([^"'<>]*?assets\/(?:images|icons)\/[\w./-]+\.(?:svg|png|jpg)(?:\?[^"'<>]*)?)(?=["'])/gi,
      (all, prefix, src) => prefix+(asset(new URL(src,url)) || src));
    // The child receives data only for its own preview. Keep lazy-created
    // mobile frames on the same resolver as their enclosing page.
    // Pre-resolve paths that the demos assign synchronously, before the DOM
    // observer sees them. Leave normal page generation and HTTP checks alone.
    if (key(url)==='preview/image/index.html') {
      html=html.replace(/(['"])(assets\/images\/samples\/[\w.-]+\.jpg)\1/g,
        (all,q,name)=>q+(asset(new URL(name,root))||name)+q);
    }
    if (key(url)==='preview/tooltip/index.html') {
      const arrow=asset(new URL('assets/images/tooltip/arrow.svg',root));
      if (arrow) html=html.replace("GJMarkup.root = '../../';",match=>match+
        'GJ_M_TEMPLATES.tooltip.tooltip=GJ_M_TEMPLATES.tooltip.tooltip.replace("{ROOT}assets/images/tooltip/arrow.svg",'+JSON.stringify(arrow)+');');
    }
    if (docs) {
      html=html.replace(/thumb\.src=(\x60[^\x60]+switch-thumb-[^\x60]+\x60)/g,
        (_,path)=>'thumb.src=gjPreviewAsset(new URL('+path+',document.baseURI)) || '+path);
      html=html.replace(/--gj-icon:url\('\$\{src\}'\)/g,
        ()=>"--gj-icon:url('${gjPreviewAsset(new URL(src,document.baseURI)) || src}')");
      html=html.replace(/path:\s*\x60\.\.\/\.\.\/assets\/icons\/animation\/\$\{(name|x\.file)\}(\.json)?\x60/g,
          (_,file,suffix)=>'animationData:JSON.parse(parent.GJ_LOCAL_DOCS["assets/icons/icon-content.json"].json['+file+(suffix?' + ".json"':'')+'])')
        .replace('autoplay:true,path:json','autoplay:true,animationData:JSON.parse(parent.GJ_LOCAL_DOCS["assets/icons/icon-content.json"].json[json.split("/").pop()])');
      // Dynamic templates produce image paths only after the page script runs.
      // Delay just those requests until the corresponding packed bytes are ready.
      html=html.replace(/(<img\b[^<>]*?\s)src=(?=["'][^"'<>]*?\$\{)/gi,'$1data-gj-packed-src=')
        .replace(/(<link\s+rel="preload" href=")([^"]+)(" as="image")/gi,
          (tag,before,src,after)=>before+(asset(new URL(src,url))||src)+after);
      html=masks(html).replace(/<\/head>/i,()=>'<style>'+masks(window.GJ_MASK_RULES)+'</style></head>');
    }
    const setup = '<base href="'+escape(url.href)+'">'+script('window.GJ_PACKED_ICONS=Object.assign({},parent.GJ_PACKED_ICONS);window.GJ_ICON_CONTENT=parent.GJ_ICON_CONTENT;window.gjPreviewAsset=parent.gjPreviewAsset;');
    const helper = '<script src="'+escape(new URL('scripts/lib/packed-preview.js',root).href)+'"><\/script>';
    html = html.replace(/<meta\s+charset=[^>]+>/i, tag=>tag+setup+(html.includes('packed-preview.js')?'':helper));
    if (url.hash) frame.addEventListener('load',()=>{
      frame.contentDocument?.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
    },{once:true});
    frame.srcdoc = html;
  };
  document.addEventListener('DOMContentLoaded',()=>{
    const frame=document.getElementById('contentFrame');
    frame.addEventListener('load',()=>{
      const doc=frame.contentDocument;
      if (!doc) return;
      doc.addEventListener('click',e=>{
        const link=e.target.closest?.('a[href]');
        if (!link || e.defaultPrevented) return;
        const url=new URL(link.getAttribute('href'),doc.baseURI);
        const name=key(url);
        if (name==='preview/index.html' && url.hash) { e.preventDefault();location.hash=url.hash;return; }
        if (!text(url) || !name.endsWith('.html')) return;
        e.preventDefault();
        if (name!==key(new URL(doc.baseURI))) window.gjOpenPage(frame,url.href);
        else if (url.hash) doc.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
      });
    });
  });
})();
