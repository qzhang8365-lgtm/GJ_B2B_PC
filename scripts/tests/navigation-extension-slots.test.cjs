'use strict';
const { test } = require('node:test');
const refs=require('../lib/references.cjs');
const assert = require('node:assert/strict');

for (const family of ['sidebar', 'navbar']) {
  test(family + ' 独立追加槽与原控件分离，默认关闭，源地址一致', () => {
    const schema = refs.json(require('node:path').join(__dirname,'../../references/components',family,'schema.json'));
    const mapping = refs.json(require('node:path').join(__dirname,'../../references/components',family,'mapping.json'));
    const side = family === 'sidebar';
    const roots = side
      ? ['light', 'background', 'blue'].map(theme => schema.variantSets['Sidebar_menu_' + theme])
      : [schema.variantSets.Navbar, schema.source.components.Menu_dropdown];
    const addresses = {};
    for (const root of roots) {
      const bindings = new Set();
      for (const variant of root.variants || [root]) {
        const nodes = root.nativeTargets[variant.nodeId].nodes;
        const slots = nodes.filter(node => node.t === 'SLOT' && node.n.endsWith('扩展区'));
        assert.equal(slots.length, 1);
        const { id, n, p, refs } = slots[0];
        assert(nodes.some(node => node.id === p && node.t === 'FRAME'));
        assert(!nodes.some(node => node.p === id));
        assert.equal(root.componentProperties[refs.slotContentId].type, 'SLOT');
        assert.equal(root.componentProperties[refs.visible].type, 'BOOLEAN');
        assert.equal(root.componentProperties[refs.visible].default, false);
        if (side) assert.equal(n, variant.properties.state === 'expanded' ? '展开菜单扩展区' : '收起菜单扩展区');
        bindings.add(refs.slotContentId);
        addresses[variant.nodeId] = { nodeId: id, ...refs };
      }
      assert.equal(bindings.size, side ? 2 : 1);
    }
    assert.equal(Object.keys(addresses).length, side ? 6 : 5);
    assert.deepEqual(addresses, mapping.extensionSlots.targets);
  });
}
