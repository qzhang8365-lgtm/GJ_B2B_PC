// Read-only review of HTML2Figma extractPage output or mobile layer snapshots.
// A missing token can be intentional. Never reverse-map a literal by RGB.
function audit(data) {
  const review = [];
  let referenced = 0;
  if (Array.isArray(data.layers) && data.tokens) {
    for (const [i,layer] of data.layers.entries()) {
      for (const [property,binding] of Object.entries(layer.bindings || {})) {
        const colors = binding.tokens.filter(id => id.startsWith('color:'));
        if (!colors.length) continue;
        const missing = colors.filter(id => !data.tokens[id]?.figma?.key);
        if (missing.length) review.push({layer:i, property, missing});
        else {
          referenced++;
          if (binding.bindingPolicy === 'review-expression') review.push({layer:i, property, expression:colors});
        }
      }
    }
  } else if (data.root && Array.isArray(data.tokens)) {
    const tokens = new Set(data.tokens);
    function visit(node,path) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node.c) && node.c.length === 4 && node.c[3] > 0) {
        if (node.token && tokens.has(node.token)) referenced++;
        else review.push({path, rgba:node.c, token:node.token || null});
      }
      for (const [key,value] of Object.entries(node)) visit(value,path+'.'+key);
    }
    visit(data.root,'root');
  } else throw Error('需要 extractPage 单页 JSON 或移动端图层 JSON');
  return {referenced, review};
}
module.exports = audit;
if (require.main === module) {
  const data = JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
  console.log(JSON.stringify(audit(data), null, 2));
}
