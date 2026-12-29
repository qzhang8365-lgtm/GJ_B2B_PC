// Installed previews only. Resolve images in static/file previews and mobile srcdoc frames.
(() => {
  const files = window.GJ_PACKED_ICONS;
  const seen = new WeakSet();
  function data(name) {
    const entry = files[name];
    if (!entry) return null;
    return 'data:image/' + (name.endsWith('.png') ? 'png' : name.endsWith('.jpg') ? 'jpeg' : 'svg+xml') + ';base64,' + entry[1];
  }
  function restore(img) {
    if (img.tagName !== 'IMG') return;
    const pending = img.getAttribute('data-gj-packed-src');
    if (pending) {
      img.removeAttribute('data-gj-packed-src');
      if (!window.gjPreviewAsset && new URL(document.baseURI).protocol !== 'file:') { img.src = pending; return; }
    }
    const src = pending || img.getAttribute('src') || '';
    const match = src.match(/(?:^|\/)(assets\/(?:icons|images)\/[^?#]+)(?:[?#].*)?$/);
    if (!match || (/^(?:https?:|\/\/)/i.test(src) && new URL(src,document.baseURI).origin !== new URL(document.baseURI).origin)) {
      if (pending) img.src=pending;
      return;
    }
    const url = data(match[1]) || window.gjPreviewAsset?.(new URL(src,document.baseURI));
    if (!url && pending) img.src = pending;
    if (url) {
      img.dataset.gjSrc = src;
      img.src = url;
    }
  }
  function watch(doc) {
    if (!doc || !doc.documentElement || seen.has(doc)) return;
    seen.add(doc);
    if (doc.head && new URL(document.baseURI).protocol === 'file:') {
      const rules = [];
      for (const name of Object.keys(files)) {
        if (!/^assets\/(?:icons|images)\/business\/(share|ai-chat)\/[\w-]+\.svg$/.test(name)) continue;
        const selector = name.endsWith('/icon_send.svg') ? '.gj-m-ai-send .gj-icon' :
          '.gj-icon[style*="'+name.slice(7)+'"]';
        rules.push(selector+'{--gj-icon:url("'+data(name)+'")!important}');
      }
      if (rules.length) {
        const style = doc.createElement('style');
        style.textContent = rules.join('\n');
        doc.head.appendChild(style);
      }
    }
    doc.addEventListener('error', e => restore(e.target), true);
    doc.addEventListener('load', e => {
      if (e.target.tagName === 'IFRAME') watch(e.target.contentDocument);
    }, true);
    for (const img of doc.images) if (img.complete && !img.naturalWidth) restore(img);

    function resolveStyle(node) {
      if (!window.gjPreviewAsset) return;
      const style=node.getAttribute('style');
      if (!style || !style.includes('url(') || !style.includes('assets/')) return;
      const next=style.replace(/url\(\s*(['"]?)([^'")]*?assets\/(?:images|icons)\/[\w./-]+(?:\?[^'")]+)?)\1\s*\)/g,
        (all,quote,src)=>{
          const value=window.gjPreviewAsset(new URL(src,doc.baseURI));
          return value ? 'url("'+value+'")' : all;
        });
      if (next!==style) node.setAttribute('style',next);
    }
    const scan = node => {
      if (node.nodeType !== 1) return;
      const selector=window.gjPreviewAsset ? 'img:not([src^="data:"])' : 'img[data-gj-packed-src]';
      if (window.gjPreviewAsset) {
        resolveStyle(node);
        node.querySelectorAll('[style*="assets/"]').forEach(resolveStyle);
      }
      if (node.matches(selector)) restore(node);
      node.querySelectorAll(selector).forEach(restore);
    };
    scan(doc.documentElement);
    new MutationObserver(records => {
      for (const record of records) {
        if (record.type==='attributes') resolveStyle(record.target);
        else record.addedNodes.forEach(scan);
      }
    }).observe(doc, {subtree:true,childList:true,attributes:true,attributeFilter:['style']});
  }
  if (window.gjPreviewAsset || new URL(document.baseURI).protocol === 'file:') {
    window.gjPackedMarkup = html => html
      .replace(/url\(['"]?(?:\.\.\/)*icons\/(business\/share\/[\w-]+\.svg)['"]?\)/g,
        (all, name) => data('assets/icons/'+name) ? 'url('+data('assets/icons/'+name)+')' : all)
      .replace(/(<img\b[^<>]*?\s)(?:data-gj-packed-)?src=(["'])([^"']*?assets\/(?:icons|images)\/[^"']+)\2/gi,
      (all, before, quote, src) => {
        const url = data(src.slice(src.lastIndexOf('assets/')).split(/[?#]/)[0]);
        return url ? before+'data-gj-src='+quote+src+quote+' src="'+url+'"' : all;
      });
  }
  watch(document);
})();
