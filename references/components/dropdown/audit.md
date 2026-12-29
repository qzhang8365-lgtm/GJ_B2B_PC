# Dropdown audit

- 只读来源：页面 `2401:12`；组件节点 `3271:6737`、`3271:6785`、`2896:1464`、`2896:353`。
- 已确认 Single/Multiple、六个带箭头方向与无箭头模式，以及 198×240px 基准面板和 32px Item。
- 单选必须只有一个 `aria-selected=true`；Focus/Hover 不得复用 Selected 或显示勾选图标。
- Placeholder 属于 Selector Trigger，不得进入 Dropdown 的 Option 集合。
- 2026-09-09 已用本地规范补齐生成所需的状态矩阵、优先级、视口翻转/裁切、字符查找、异步状态与动态选项同步；`DRP-001` 的运行时 P1 缺口关闭。
- Figma 逐 variant 的指向箭头节点结构和变量绑定仍待只读复查，单独保留为 `DRP-002` P2；不得把本地交互契约写成已经证实的 Figma 属性。

## 2026-09-11：清理预览页残留旧 CSS（新增并关闭 DRP-003）

背景：延续 MDL-010（见 `components/modal/audit.md`）建立的方法，对 `preview/dropdown/index.html` 做同样的死代码核查——用户明确的标准原则是预览页无论静态展示区还是交互区，都应该只用标准组件基座渲染，不应该残留旧 CSS。

排查方法：同 MDL-010，解析页面全部 `<style>` 块，提取每个选择器涉及的类名，逐个类名对照页面真实 `class="..."` 属性（含 JS 动态拼接的模板字符串）确认是否被引用；复合选择器按逗号拆分成分支逐项判断，只删除全部分支都确认无引用的规则，混有真实类的复合选择器保留但裁掉死亡分支。

整条规则删除（1 条）：`.code`。

验证：脚本二次扫描确认页面残留死选择器为 0；`<style>` 块大括号计数与逐字符深度校验均通过（与 button.html 同批次校验时一并发现并排除结构性错误）；本文件删除/裁剪的选择器均逐一比对过页面真实 `class="..."` 与 `classList` 调用，确认为未引用的旧代码，属于低风险清理，未单独截图复核。

结论：DRP-003 已关闭。`preview/dropdown/index.html` 内嵌 CSS 现在只包含仍被页面实际使用的选择器。

## 2026-12-11：原菜单选项区改为真实 Slot（DRP-004 已关闭）

范围：按用户明确要求，只原位改造现有 `dropdown menu` 的可变选项区。不新建组件、变体、代码基座或预览页；未改其它组件，未发布库。此前只读来源记录之后，本次为用户授权的原位结构修改。

| 既有变体 | Options Slot 源节点 | 结果 |
|---|---|---|
| arrow=false, direction=top-left | 5937:249 | 原 Key、默认图像一致 |
| arrow=true, direction=top-left | 5937:411 | 原 Key、默认图像一致 |
| arrow=true, direction=bottom-left | 5937:412 | 原 Key、默认图像一致 |
| arrow=true, direction=top-center | 5937:413 | 原 Key、默认图像一致 |
| arrow=true, direction=bottom-center | 5937:414 | 原 Key、默认图像一致 |
| arrow=true, direction=top-right | 5937:415 | 原 Key、默认图像一致 |
| arrow=true, direction=bottom-right | 5937:416 | 原 Key、默认图像一致 |

- 七个变体共用一个真实 `Options` SLOT 属性；准确属性名、节点地址和 Key 以 `schema.json` 为准，不另建 Key 目录。
- 49 个默认菜单项实例保留原 ID，只调整到对应 Slot 内；原面板背景、圆角、阴影、padding、箭头、滚动条、变体名称和两个单选/多选包装母版全部保留。Slot 纵向 HUG、横向 FILL、gap=0、padding=0，新增条目自动横向填充，无选项数量上限。
- 视觉验证：改造前后分别以 2 倍 PNG 导出 7 个变体和 2 个包装母版，9/9 的字节数与双校验指纹一致；同时人工检查组件集截图。原无箭头菜单 160×240，带箭头菜单 160×248，两个包装母版 198×240，均不变。
- 兼容验证：全部 5 个既有菜单实例的尺寸、行宽、行高、文字、子实例母版和选择属性签名一致。单选仍仅第二项选中；多选仍前两项选中，复选框样式保持。
- 实例增删实测：临时实例分别增加至 9/10 项、删除至 3/2 项，32px 行高、连续排布和横向填充正确；多选实例改宽至 250px 时条目宽 234px。9 项实例切换到 bottom-right 箭头变体，再切回无箭头变体，数量与新增文字均保留。
- 清空与复原：临时单选实例可清空真实 Slot；`resetSlot()` 恢复原 7 项及唯一选中项。空 Slot 在 Figma 中保留默认占位尺寸；这不是业务 Empty 状态实现。
- 映射同步：菜单及两个包装母版直接定位各自真实 Slot，输出 `kind=slot / source.selector=@self`，内部选项独立带 Key。不再逐行占用固定七项模板。新增回归覆盖 0/2/10 项及单选/多选包装。
- 验证中发现包装母版原来的自身委托不能向外传递 Slot 内容的扫描区域；仅通过 Dropdown 自身 schema 改为定位嵌套 Slot 修复，未修改通用映射脚本。
- 本地校验：136 项映射回归通过，Token 校验通过，coverage 与现有登记一致，`git diff --check` 通过。
- 临时验收容器、4 个测试实例及本次新增选项副本已删除；页面无任务临时根节点，原组件集已选中供用户检查。

边界：未发布组件库，未验证跨文件 `importComponentByKeyAsync` 或真实 HTML 导入器。Slot 只解除母版内容容量限制；Figma 默认列表 HUG 高度可随条目增长，网页现有最大高度/滚动逻辑未改。导入器仍须采集网页实际视口、裁切、滚动条可见性与布局，不能把本次源文件验收当成完整导入验收。原 DRP-002 的逐节点变量审计未在本轮关闭。

## PC-P1-01 · 来源复核

2026-12-24 · [Figma Dropdown](https://www.figma.com/design/8b01I1e3TzH1IhYlr3tJzd/?node-id=2401-12)，组件集 / 变体 / 独立组件 2 / 9 / 2。节点 ID、Key、变体属性逐项一致。单选与多选外壳引用 dropdown menu，内部复用 Cascader-Menu/Item 和滚动条。动态选项数、键盘与视口避让按本地规则。 保留 local-contract，未验证真实导入。

见 mapping.json 的 sourceReview.dependencies，按母版汇总各变体直接实例来源及非实例层绑定变量并集。空数组不排除样式或嵌套绑定。具体 Key 与属性查 schema.json 的 variantSets 和 source.components。
