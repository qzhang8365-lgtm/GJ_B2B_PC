# Figma 组件 Key 交付标记

目的：生成的 HTML 在导入 Figma 时，能按 Key 还原成组件库里的实例（自动带上组件母版、变体属性和变量绑定），而不是一堆普通图层。

## 生成前的来源与画幅

以下命令和代码路径相对 Skill 根目录。写 HTML 前确定实际画幅、颜色、文字和属性来源。涉及原生组件时逐个核对实例、样式和文案覆盖；有固定区域时核对真实占位。交付时执行[验收清单](generation-verification.md)，覆盖检查与 Figma 实际回读分开记录。

### HTML 设计画幅与 Figma 导入

- 生成原型、验证页、独立 HTML 和静态导入版时，在根标签写入 `<html lang="zh-CN" data-gj-platform="pc" data-gj-width="1440">`。宽度为实际设计画板的 CSS 像素正整数，示例值仅用于没有其他依据的页面。不要使用内容区最大宽度、截图物理像素或当前浏览器窗口宽度。
- 原样保留已有 viewport 和响应式布局。新建自适应页面使用 `width=device-width, initial-scale=1`。两个 data 属性仅供导入工具读取，禁止用它们设置 CSS 宽度或改变浏览器视口。
- 交付时运行 `node scripts/embed-icons.cjs 页面.html --design-width=1440`，将示例数字换成约定画幅，再用同一命令加 `--check` 核对。不同画幅分别处理。未传参时依次沿用根标签宽度、canvas-manifest 的 page.viewport.width、已有数字 viewport 宽度，最后回退 1440。静态导出后也须保留根标签标记。插件需支持读取 data-gj-width 才能按此宽度导入。

### 颜色变量与导入检查

- 文字、背景、边框、图标按语义引用已登记的颜色 Token。优先单独写 color、background-color、border-color、fill、stroke。边框有单边差异时保留对应方向。自定义别名应能沿 var() 追溯到来源，不能按相同色值猜 Key。无母版绑定的间距和尺寸保留实测值。
- 渐变逐个保留色标来源，阴影保留颜色引用，伪元素单独检查。涉及混色、透明度或多个来源时保留表达式，不能把结果强绑到其中一个变量。自定义业务色单列说明。
- embed-icons.cjs 为内嵌样式和行内样式中可识别的边框、轮廓简写补齐独立颜色声明。--check 检查这些声明。外链样式和动态生成样式在源文件处理。交付时分别核查 CSS 来源、插件提取的各属性 token、Figma 实际绑定。组件 Key 命中或截图一致不能替代变量验收。插件未识别的来源列为待联调。
- 可用 `node scripts/audit-colors.cjs 文件.json` 复核插件 extractPage 的单页结果或移动端图层快照。前者按 RGBA 记录列出缺少 Token 的路径，含备用图层和重复项。后者检查已声明的颜色来源是否有 Key，并列出待确认表达式。结果只用于复核，不能当成实际 Figma 绑定数。

### 文字样式 Key 与静态导入验收

- 选定本端已登记的完整文字样式时，在实际文字承载元素标记 `data-gj-text-style="<规范样式原名>"`；交付运行 `embed-icons.cjs` 会从本端统一 Token JSON 补充 `data-figma-text-style-key`。不得根据相同字号/字重、页面宽度或另一端样式猜 Key。已经明确标注的 Key 冲突由 `--check` 拒绝；未标注的文字不自动绑定。
- TEXT Style Key 与独立字体变量 Key 是不同机制。样式 Key 命中不保证插件识别、库已发布、实际绑定或视觉一致。检查实际字号/行高/字重和字体来源；数字字体与源样式冲突时保留批准的网页样式，标记待核实。按 PC 实际目标画幅核实尺寸，禁止使用移动端画幅换算。
- 静态导入的渐变优先逐个保留真实色标 `var()`，单边边框只在其他边视觉不受影响时补通用 `border-color`。伪元素的 Token 若插件丢失，仅对明确确认的装饰性静态状态可使用 `scripts/lib/color-source.cjs` 的 `prepareStaticColorPlan(page, plan, {baselineScreenshot})`：指定 selector/pseudo/count/Token 声明，严格对比同条件截图，失败撤销；正式序列化输出须重新加载复验。不要修改网页站点、交互源、图标/内容/触控伪元素。无来源的业务尺寸/圆角或混色结果保留实测值。
- 验收分别报告声明来源、IR Key、Figma 实际绑定及视觉差异；明确区分有意固定值、无 Key、未提取、数值/字体冲突、未发布/无权限和未验证状态。不得将 IR 提取通过称为 Figma 绑定通过。

### 属性级显式变量 Key 交付协议

- 生成使用已登记语义变量的 HTML 时，将实际使用的属性和真实 Token 名在目标元素写入 `data-gj-variable-tokens='{"background-color":"--ds-background-container","border-radius":"<本端真实圆角 Token>"}'`。双端 `embed-icons.cjs` 通过本端变量登记表补出 `data-figma-variables`，每个属性为 `{token,key,type}`，其中 key 是真实 Figma Variable Key，type 是 COLOR/FLOAT；CSS 仍负责视觉。组件母版、文字样式原有 Key 协议不变，已有原生实例内部变量绑定优先保留。
- 明示属性级来源，不以数值匹配推导变量。同一个颜色/数值可有多个语义 Key；按声明的本端语义选择，禁止跨端复用同名 Key。四边间距/边框、各角圆角、row-gap/column-gap 分别声明；渐变单层色标使用 `background-image.stop[0]` 等，装饰伪元素例如 `::after.background-color`。混色、非直接来源、复杂表达式、无登记业务值保持原 CSS 并记录待插件适配；不要制造 Key。如修改来源需同步更新/删除过期输出字段再生成。
- `node scripts/embed-icons.cjs <页面.html> --check` 校验生成的属性 Key。可用 `node scripts/lib/variable-key.cjs <页面.html> --render --width=1440`（换成实际画幅）在 Chromium 对照明示 Token 的 CSS 实测值；这不等同于证明真实 CSS 胜出声明关联或 Figma 建图绑定。未声明属性、未观测状态和不匹配字段不可计入通过。动态 DOM 应在冻结/导入前明确生成标记并复验，不把初始静态标记扩展为未经验证的动态状态。

### Figma 组件样式覆盖（所有原生实例）

- 区分组件变体、实例样式与外层布局。保留原 Key 和内容属性。生成脚本读取行内样式、同节点变量和文字样式，并用 Playwright Chromium 自动比较当前导入画幅下业务类造成的实际差异。普通 CSS 类修改无需手写字段。调整业务 CSS、画幅或静态状态后重新生成并执行 --check。
- 默认按冻结的静态 HTML 检测，支持内嵌样式和可离线读取的本地 CSS。浏览器中计算值未变但需要强制同步时，可选用 `data-gj-style-fields="gap border-bottom"`。未修改字段由母版管理。
- 实例内层只在核实源节点地址后给相应 HTML 子元素加 `data-gj-style-target`，同一元素的业务类改动也会自动检测，有语义变量时继续声明变量。无地址时记录待核项，禁止按顺序或同色猜图层。外层业务容器、插槽与独立子实例分别处理。
- 静态冻结后先运行 embed-icons.cjs，再运行 figma-keys.cjs。运行 `scripts/figma-keys.cjs` 生成独立的 `data-figma-style-overrides` v1，再加 `--check` 检查。不要把 CSS 写入 `data-figma-overrides`。详见[样式覆盖验收](generation-verification.md#组件样式覆盖验收)。插件 v2.67 尚未消费新增协议，声明写入与 Figma 实例回读分别记录。

### 实例内容与状态

- 原生组件绑定必须同时交付**变体身份、业务内容、状态**。页面可见的业务文字不得仅靠 CSS 类名、组件 Key、母版默认文案或插件位置猜测。按钮、Tab、Tag、菜单、导航、输入占位、表格标题/单元格等同样适用。
- 有 TEXT 属性时按本端登记的准确属性名写入 `data-figma-overrides`；没有 TEXT 属性时使用经核实的文字图层名 `text:<图层名>`，同名或不唯一时使用源 `targetNodeId` 的 `data-figma-nodes`。组内每一项的 Key、状态和业务文案须按 DOM 顺序分别记录，禁止用整组默认文案、空覆盖对象或第一个同名节点代替。
- 遵循正式组件结构，将业务 label 与徽标、计数、图标、关闭按钮分开读写；迁移旧页面/Ant 等第三方 DOM 时须同时适配内容提取，不只是换类名。没有可验证的覆盖地址或完整变体时，保留业务 DOM/组合结构并标明原因，不编造 Key/属性/地址；旧版插件的自动文字匹配仅属兼容兜底，未回读不得计为内容覆盖通过。
- 最终静态页面和运行后各独立交互状态都需检查文案数量、顺序、完整字符串（含空值/计数）、变体及 Key。文案丢失、错位或回退为母版示例是阻断项；自动提取通过与真实 Figma 回读通过分开记录。详见 [生成验收](generation-verification.md#业务文字覆盖与导入验收2026-12-30)。

### 固定区域占位与 Figma 导入验收（2026-12-30）
- PC：顶部信息区、工具栏、导航和主体应在外层工作台的正常布局中按顺序排列；工作台固定画幅、内容区独立滚动时，无需给顶部信息区加 sticky。
- 在 HTML→Figma 静态交付中，默认采用真实流内父子/兄弟结构表达固定区与主体位置。旧版插件会把 `position:sticky` 提升为绝对定位，导致原本占位消失；若固定区在独立滚动主体之外、相对定位不改变页面行为，优先使用 `position:relative` 或正常流，禁止无目的使用 sticky/fixed。
- 确需吸顶、固定或浮层时，不得全局删除 position 或降低 z-index 掩盖问题。保留交互源码，按目标画幅冻结导入状态；对非覆盖型区域保留真实布局占位或将固定区与独立滚动区置于同一 Auto Layout 中，按实测高度和安全区只计算一次；真正的覆盖型弹层按其语义保留，避免重复占位。
- 导入前必须验证顶部/底部实际占位、主体起止坐标、滚动边界与提取结果的父子层级和 FILL/HUG/FIXED 策略。内容被非覆盖型固定区遮挡或重叠是交付阻断项；不得仅靠浏览器正常、Key 命中或样式校验通过判断通过。详见[固定区域导入验收](generation-verification.md#固定区域占位与-figma-导入验收2026-12-30)。

## 生成页面时（每次交付必做）

1. 按正常规则用共享 `gj-*` 组件类写 HTML。常用组件按类名自动匹配；不需要手写任何 Key。先查询 schema 的 htmlBinding 与 nativeTargets；存在整件绑定时优先覆盖真实内容，不能仅因母版含示例内容就登记为组合。新增身份类只供映射识别，仍需共享基座类/真实 SVG 提供外观，不是生产组件 API。
2. 运行 `node <skill目录>/scripts/figma-keys.cjs <页面.html>`：脚本按组件 schema 的 `variantSets.*.htmlBinding` 和 `source.components.*.htmlBinding` 从类名、属性、祖先结构及图标资源推出 Figma 变体或独立母版，写入：
   - `data-figma-key`：该变体自己的 componentKey（插件用 `importComponentByKeyAsync` 直接导入）；
   - `data-figma-props`：该变体完整的 Figma 变体属性；
   - `data-figma-overrides`：文字属性与图标插槽覆盖（图标写图标母版 componentKey）。组件没有 TEXT 属性时，文字按图层名记录为 `"text:<图层名>": "文字"`，插件在实例内找到同名 TEXT 图层、加载字体后直接改 `characters`。
3. 交付前运行同命令加 `--check`。有任何报错不得交付，按提示处理：
   - 使用了 Figma 没有的变体（如 `gj-btn-success`）：换成已发布变体，或向用户说明该处导入后无法还原为组件实例；
   - 一个组件里放了多个图标、图标不在 manifest：按组件规则修正。
4. 固定顺序：资源归档 → `embed-icons.cjs` → `figma-keys.cjs`，交付前两个 `--check` 都要通过。图片填充覆盖会记录当前 `src`，内嵌或替换图片后必须重跑映射。

不得手抄或手改 `data-figma-*` 值；Key 只能由脚本从 schema 写入。

固定区域占位是布局还原的独立验收门禁：不因 Key 或文字覆盖校验通过而跳过。涉及吸顶、固定导航、页签及底栏时按 [固定区域导入验收](generation-verification.md#固定区域占位与-figma-导入验收2026-12-30) 核对流内占位、主体边界及实际 Figma 导入回读。

## 规则要点

- 只处理静态 HTML。运行时脚本动态生成的组件不会被标记。
- HTML 注释及 script/style/textarea 内的模板不作为 DOM 扫描；textarea 的真实内容仍供外层 Input 的文字覆盖使用。动态页面需要先导出完成渲染的静态 DOM，再对导出文件运行脚本；静态检查通过不代表动态弹层已检查。
- `--json` 的 `compositions` 单独列出组合容器，并写 `data-figma-compose`：保留 HTML 布局、图片和业务数据，内部可匹配子组件分别带 Key。组合根不强贴整件母版 Key，也不算“整件实例已还原”。旧的组合根 Key 会在重跑时清除，`--check` 会阻断残留。`sources` 是该组合可参考的母版登记，不代表实际使用了其中每个母版，导入器不得把来源列表批量实例化。
- 已登记的组件根找不到映射、图标缺少 Key、属性值无对应变体都会报错，不能再以“命中 0 项”作为成功依据。`--strict` 可额外排查未分类的 `gj-*` 元素，含内部和布局类，需要人工判读，不作为默认交付命令。
- 图标 Key 查询统一读 General、Glass、File 三份权威 manifest。支持实际资源路径、General 调用名称，以及共享 CSS 中简单类选择器声明的 `--gj-icon:url(...)`；不另建图标 Key 副本。
- 字体图标的 class / Unicode 从 `assets/icons/iconfont/font/iconfont-map.js` 读实际 line/fill 命名空间，兼容别名也从该文件解析，随后只到 manifest 查 Key。相同码位在两个命名空间中不能混用。
- 图标与变体默认图标相同时不写图标覆盖：Figma 对实例重复设置同一图标会清掉图标颜色覆盖，退回图标母版颜色（2026-11-11 端到端验证发现）。导入插件也应在换图标前比对当前图标，相同则跳过。
- 组件母版提供内部默认尺寸、圆角、颜色变量与布局规则；页面实例实际宽高、父子排布、gap、padding、填充/自适应行为仍须由浏览器渲染结果采集。当前 Key 标记不包含完整布局快照，`--check` 通过不代表画板还原度已验收。
- 组件库改动（新增变体、改属性名、改绑定）后必须在 Figma 重新发布，跨文件导入才能拿到新版本。

## 自动匹配、语义选择与覆盖检查

```sh
node scripts/figma-keys.cjs page.html
node scripts/figma-keys.cjs page.html --check --json
node scripts/figma-keys.cjs --coverage --json
node --test scripts/tests/figma-keys.test.cjs scripts/tests/figma-native.test.cjs
```

自动匹配读取基座类名，例如 `.gj-audio-item-button.is-playing` 选择 pause，`.gj-video-listplay` 选择上一条/下一条的组合按钮。Dropdown 的 `.gj-dropdown-item` 实际复用 Cascader-Menu/Item；`dropdown_item/scroll` 是滚动条，不能误作菜单项母版。

全部已登记变体与独立母版支持语义选择：

```html
<div data-gj-figma="Audio::Audio_item_button"
     data-gj-figma-props='{"type":"pause","state":"Default"}'></div>
```

`data-gj-figma` 格式是 schema 的 `component::组件集名`，独立母版使用 `component::source.components 中的名称`。省略属性时选真实 `defaultVariantId`；指定属性时必须提供完整组合，并以 schema 的拼写和大小写为准。脚本只从登记中查 Key，不接收手填 Key。语义选择会接管该元素及其内部，不会猜测业务文字或图片覆盖；需要这些内容时应先维护可靠的 htmlBinding 或采用组合结构，不能仅贴一个默认母版掩盖差异。

`--coverage` 从 schema 现算整件类名绑定和全量处理策略，不复制 Key 清单。`automaticSets / automaticStandalone` 统计整件绑定；`classifiedSets / classifiedStandalone` 包含组合、内部部件和资源处理。`unresolved=0`、`registryProblems=[]` 表示登记完整，不表示每个母版都能整件还原。缺少处理策略、根类未登记、重复槽位地址缺失/冲突都会使覆盖检查失败。`references/coverage.json` 的 `figmaMapping` 由同一映射器派生，`nativeInstanceOnly` 单独说明是否全为整件绑定。

Popover 的两枚同名 Button、资讯标题的左右 Tag 已使用真实源节点地址分别定位；Tag 缺省时隐藏对应槽位，同侧超过一枚时保留组合。表格加载骨架不属于 Empty 母版；标准矩形表格、有限日历、柱条/进度图已支持有容量边界的整件覆盖；曲线/扇区等动态路径仍保留真实图形。Metric 四种装饰插图继续引用 Icon schema 的独立母版 Key。

### 业务文字覆盖与导入验收（2026-12-30）
- 新生成标签优先采用标准业务文字节点；兼容迁移后的 `.ant-tabs-tab-btn`、`.gj-tab-label`、原生无 class 的 span 和直接文字。不得把 badge/数量/关闭图标混成标题。
- PC 已登记的文字图层：`Tabs_item/left-item` 使用 `text:Tabs`（复数）；Highlight、Card、Pill、Button 单项使用 `text:Tab`。整组使用所属变体实际 `instanceSlots` 的 `targetNodeId` 递归写入每个子项的 Key、props、overrides；若层名或结构不唯一，按真实源节点地址。
- 业务工作台回归：左侧6项与卡片顶部Highlight 4项原来因 classed div 而无覆盖指令；修复后每项拆分记录原始业务字符串，其他 Card 5项仍正确，原生 Key 不变。静态提取结果不等于实际 Figma 回读。

### 重复槽位与内部部件

`data-figma-children` 是按 DOM 顺序生成的结构化数组，每项包含 `targetNodeId`（所选变体内部的真实源节点 ID）、`targetName`、`visible`、子组件 `key / props / overrides / children / nodes`。同名图层不会共用地址。隐藏槽位只含地址与 `visible:false`，不能换入默认标签。资讯标题以 `.gj-news-title-text` 为锚点区分左右 Tag。

导入器必须先选择正确母版，再递归换入子组件、应用其覆盖。定位源节点时使用原始 ID 或实例 ID 的 `;<targetNodeId>` 后缀；找不到或找到多个必须报错，不能退回第一个同名节点。交换同一 Key 时跳过重复 swap，以保留实例级颜色覆盖。父实例应用会重置子项的属性须在子项覆盖之前完成；最终应用显隐。

`data-figma-parts` 仅登记由所属实例/组合负责的内部部件，例如 Input 光标、日期分隔符、Steps 序号与连线、滚动条。它不是待创建的独立实例清单。

Avatar 的 `image:@self` 覆盖表示用当前 `<img src>` 替换实例根的 IMAGE 填充。先内嵌资源，再写 Key；导入器读取 Data URL 创建图片并保留原来的缩放模式、裁切和圆角。该记录补齐图片来源，实际 Figma 导入仍需实现对应处理并验收。

### 按源节点覆盖整件（2026-12-11）

`htmlBinding.native` 与 `nativeTargets` 仍在原组件 schema 内维护，没有第二份 Key 清单。`scripts/figma-native.cjs` 是映射器的本地依赖，须与主脚本一起交付。

- `nativeTargets[variantNodeId]` 只记录 Figma 实读的根与内部源地址、类型、父节点、真实子母版类别；重复目标依靠 ID 区分。`role / row / column` 是本地选择索引，不创建新的 Figma 母版或属性。
- `texts / richTexts / images / instances / boxes / slots / range / table` 分别覆盖文字、高亮、图片、子实例、几何、真实 SLOT、连续滑块和矩形表格；母版中未使用的文字/实例隐藏，固定标点或装饰需显式保留。
- 产物 `data-figma-nodes` 为节点命令数组：`targetNodeId` + `kind=text/image/visibility/box/slot/range`；子实例在 `data-figma-children` 中递归携带 `nodes`。`text` 使用真实 `characters` 及可选 `ranges`；`image.value=null` 仅清除图片填充，不能隐藏整个根卡片。
- `source={selector,index,attribute?}` 指向当前组件根内部的 HTML 元素；`@self` 为本根。富文本 `ranges` 是 UTF-16 字符下标；导入器应从对应高亮元素采集样式。`box.properties` 指定需从该元素采集的 bounds/fills/strokes/cornerRadius。它不是已经采集完成的尺寸快照。
- `range` 已记录真实 track/fill/thumb 地址及 min/max/values/ratios；导入器还需读取 `trackSource` 的实际几何，把比例转换成轨道上的长度与位置。表格子项 `source` 为实际行列选择器，宽度仍来自浏览器，不能沿用母版固定示例列宽。
- 导入器必须识别全部命令类型并实现图片/字体/几何覆盖；未知类型或无法唯一定位地址时应停止该整件替换，保留真实结构并报告，不能忽略 `nodes` 后只贴 Key。此轮完成的是元数据协议与映射，不是导入器端到端画板验收。
- 门禁检查每个变体都有真实根、唯一地址、存在的父节点、合法变体轴值；执行时检查内容是否完整覆盖，遇到超容量、未覆盖文字/图片/控件/SVG 时回退组合，不截断或悄悄显示母版默认内容。

### 整件绑定的适用边界

| 场景 | 可整件覆盖 | 保留组合的情况 |
|---|---|---|
| 标准表格 | Small/Medium/Large；最多 9 列、7 行正文；按坐标逐格覆盖 | 超容量、合并单元格、不能覆盖的富内容、复杂展开子表 |
| 日期面板 | 月/年 12 格；紧凑日期 35 格；双面板共 70 格；大日历 35 格 | 网页实际产生 42/84 格、额外任务内容无法覆盖 |
| 时间下拉 | 按真实列分别映射、每列限母版容量 | 完整 24 小时/60 分钟长列表、禁用 Time Item 无真实变体 |
| 导航和分组 | 按源地址覆盖菜单、按钮、头像等；缺省槽位隐藏 | 超出数量、文字伪 Logo 没有图片、弹层夹在根内无法覆盖、未知控件 |
| 分页跳转 | 母版只提供空输入框与 Go to 文字 | 已填数字：母版 Rectangle 没有数字 TEXT 槽位，不能假装已还原 |
| Metric 趋势图 | `assets/images/metric/trend-{rise,decline,regular}.svg` 为实读导出的 60×60 原图 | 旧 70×24 Table 曲线或任意业务曲线不冒用 Metric 母版 |
| 图片查看器 | `gj-image-viewer` / `gj-image-modal` 内含标准 `gj-image-preview` 和计数/翻页 | 直接 img、关闭/缩放动作处于其它结构时保留真实查看器与内部图标 |
| 图表 | 真实矩形柱条、百分比条、进度条及有限子项组合；全部绘图元素须覆盖 | 未标识的 SVG/Canvas、曲线路径、扇区/雷达/行情等动态数据形状 |

这些回退不增加“未登记母版”数量，但 JSON 报告必须保留每个实际根的具体原因。用 `--coverage` 看母版能力，用页面 `--json` 的 `compositions` 看该页面的真实适配结果。

### 最终仍需组合或内部部件的清单

以下为当前复核快照，实时状态以 schema 和 --coverage 为准。15 项组合为 14 个动态数据图形母版及 `4.subTable`；12 项内部部件为日期分隔符 3 项、Steps 指示/连线 4 项、Drawer 蒙层、Dropdown 滚动条、GridNav 占位资源、Input 光标和旧版 Video Playlist_item。保留它们不意味着通用组件缺 Key；上层实例或真实 DOM 已负责其位置和行为。

| 家族 | 母版 | 处理原因 |
|---|---|---|
| Dropdown | `dropdown_item/scroll` | 原生滚动条的轨道/滑块参考，不是菜单项。由浏览器捕获滚动容器几何；不得套到菜单文字上。 |
| Drawer | `drawer_mask` | 蒙层属于 Drawer 组合根，保留页面实际可视范围与透明度，不使用母版示例的固定画板尺寸。 |
| Video | `Playlist_item` | 旧播放项母版保持可查；实际共享基座使用新版 音视频/播放列表项，以其完整文字属性覆盖，避免旧母版丢序号。 |
| GridNav | `Placeholder/placeholder` | 母版占位图包含固定 Logo，实际入口资源保留原图；由 GridNav-item 的图标/徽标和资源映射处理。 |
| Input | `input_item/cursor` | 浏览器输入光标属于 Input 内部状态；母版实例内已有光标，不重复创建独立实例。 |
| Chart | `Chart_item/line` | 曲线由固定 VECTOR 路径与填充组成，没有数据点数组属性；仅改宽高不能表达业务曲线，保留实际 SVG 路径。 |
| Chart | `Chart_item/pie` | 扇区角度与占比是固定矢量，不存在可覆盖的数据/角度属性；保留真实分区几何与交互。 |
| Chart | `Chart_item/Ring` | 环形分区是固定路径，需按真实数据重建弧段；不能用母版示例角度替换。 |
| Chart | `Chart_item/Radar` | 雷达顶点及系列多边形为固定矢量，业务维度、数值和顶点数量需要真实几何。 |
| Chart | `Chart_item/Gauge` | 仪表盘进度弧段/指针位置是固定示例，没有连续数值到角度的属性映射。 |
| Chart | `Chart_item/Progress-ring` | 进度环连续弧长没有暴露为可设置属性，保留 HTML/SVG 的实际弧长与数值。 |
| Chart | `Chart_line-single` | 单系列折线的路径与采样点随数据变化，现有母版不提供数据点槽位；坐标轴/标题等可分别整件映射。 |
| Chart | `Chart_line-smooth-single` | 平滑单曲线的控制点及填充路径随数据变化；不能用固定示例曲线替换。 |
| Chart | `Chart_line-multiple` | 多系列折线的系列数和路径均为业务数据，不受固定示例母版槽位约束。 |
| Chart | `Chart_line-smooth-multiple` | 多系列平滑曲线需要保留每条路径的实际控制点、填充与系列数量。 |
| Chart | `Chart_item/wordcloud` | 词数、权重、字号与坐标均动态；母版只有固定词云示例，没有可编辑数据集合。 |
| Chart | `map` | 地域形状、业务标注和分布需要保留实际图形/资源与坐标；不把固定地图示例当业务数据。 |
| Chart | `Chart_curve_market` | 行情曲线的采样路径和时间跨度连续变化，没有数据数组属性可覆盖。 |
| Chart | `Chart_item/market` | 行情/K线的数据点数量、OHLC 与几何随业务变化，不能用固定示例图层替换。 |
| Steps | `progress_item/indicator_serial` | 序号由 progress_item/serial_cell 内部实例与 serial 文字覆盖处理。 |
| Steps | `progress_item/dot` | 圆点、连线的起中末状态由对应 dot_cell 变体包含。 |
| Steps | `progress_item/serial` | 序号、连线的起中末状态由对应 serial_cell 变体包含。 |
| Steps | `progress_item/indicator_dot` | 圆点由 progress_item/dot_cell 内部实例处理。 |
| DatePicker | `Input-Seperator/Picker-Separator` | 日期范围触发器内分隔箭头；由 Date-Picker 整件母版包含。 |
| DatePicker | `Input-Seperator/Input-Split` | 日期范围分隔文本，保留实际字符与所在位置。 |
| DatePicker | `Input-Seperator/Input-slash` | 日期文本中的斜杠由实际日期字符串承载，不重复生成分隔组件。 |
| Table | `4.subTable` | 母版固定了展开区域、折叠单元和 14 个子内容槽位，未提供任意嵌套表格的 SLOT；可变展开行、行列跨度与多层子表保留真实结构，内部标准单元继续映射。 |

## 登记一个组件（维护方）

在 `references/components/<组件>/schema.json` 的 `source` 之后维护 `variantSets`：

- `nodeId` / `componentSetKey` / `defaultVariantId`；
- `variants`：每个变体的 `nodeId`、`componentKey`、完整 `properties`，全部从 Figma 实读，写入后与 Figma 做指纹反向核对；
- `iconSlots`：真实存在且已绑定的 INSTANCE_SWAP 插槽，图标 Key 与 `references/icons/manifest.json` 一致；
- `propertyMap`：Skill 属性名/取值 → Figma 属性名/取值；
- `htmlBinding`：类名 → Figma 属性的对照，供 `figma-keys.cjs` 使用。字段：`rootClass`、`classMap`（含 `_default`）、`state`、`icon`（`childClass` / `onlyClass` / `values` / `slot`）、`label`（TEXT 属性名）、`textLayer`（无 TEXT 属性时的文字图层名）、`textMap`（覆盖键 → 子元素，可写 `.类名` / `标签名` / `标签名@属性` / `标签名!class` 多个候选）、`boolMap`、`when` / `unless`、`textPresence`、`unsupportedClasses`。条件除类名与属性外，还支持 `in:.祖先类名`、`first-in:.祖先类名`、`last-in:.祖先类名`（用于 Tabs / Pagination 子项读取外层尺寸、Steps 判断首尾位置）。

同时在 `source` 写 `componentSetKey`、`defaultVariantId`、`keyRegistrationExcluded`、`keyRegisteredAt`。登记后用 `preview/figma-key-test.html` 或同类验证页跑一遍 `figma-keys.cjs --check`。

独立母版的映射写在 `source.components.<名称>.htmlBinding`，`assetFiles` 可登记对应资源文件名，供插槽查询同一份母版 Key。新增字段：`attrMap`（HTML 属性值 → Figma 轴，未提供时可沿用 classMap）、`assetMap`（真实 INSTANCE_SWAP 属性或 `swap:<真实实例名>` → 资源子元素选择器，资源 Key 必须来自 manifest 或已登记独立母版）、`variantTextMap`（按 `属性=值&&属性=值` 选择文字覆盖表）。组件级 `htmlCoverage.roots` 登记可识别根类，`htmlCoverage.compositions` 记录组合根及原因；组合容器必须保留子组件扫描，不能伪造整件 Key。

- `instanceSlots`：按每个真实变体 nodeId 登记 `{nodeId,name}` 槽位数组；`htmlBinding.instanceChildren` 按组件类型及图层名筛选。不能从默认变体推导其它变体的节点 ID。
- `countMap` 按实际子项数选择 count 轴，`indexMap` 按当前项位置选择 Steps step 轴；`fallbackComposition` 在数量或位置不受支持时保留真实组合。`compositionClasses / compositionWhen` 仅处理基座已定义、Figma 未发布的代码态（Loading/Completed、禁用时间项、NoChart 整件等）；不放行设计库外的自造变体。
- `imageMap`：图片填充目标 → HTML 图片选择器；`@self` 表示实例自身。
- 无法整件替换的母版必须登记 `htmlMapping`：`mode=composition/part/asset`、所属 `roots`、具体 `reason` 和 Figma 读取 `evidence`。不能只写一个状态字，也不能把一张固定数据示例图表声明成可替代任意业务数据的实例。

## Figma 变量 Key

- 登记文件：`references/tokens/figma-variable-keys.json`。GJ_B2B 集合 265 个变量（颜色 242、数值 23）各自的 `key`、`variableId`、`type` 和对应的 CSS 变量；`cssVariableIndex` 可由 `--ds-*` 直接查到 Figma 变量名。
- 用途：导入插件生成非组件图层（布局画框、表格骨架、图表矢量、普通文字）时，把 HTML 中写的 `var(--ds-*)` 用 `figma.variables.importVariableByKeyAsync(key)` 导入后绑定到填充、描边、圆角、间距，而不是写死色值。
- 不发布的变量无法跨文件导入；插件遇到导入失败时退回色值并报告。
- 维护：Figma 新增 / 重命名 / 删除变量后，重新从 Figma 读取全部变量写入该文件，并核对 `verification.fingerprint`（FNV-1a 32，行 `name|variableId|key`，按 JS 默认排序后换行连接）。

## 登记与映射进度（2026-12-11 复核）

- Key 已登记：inventory 中全部 45 个组件（169 个组件集 / 1752 个变体 / 76 个独立主组件，2026-12-10 按当前文件复算），历史登记记录为每个组件均与 Figma 做过指纹反向核对；图标 Key 见 `references/icons/manifest.json`（General 382）、`glass-manifest.json`（Glass 59）、`file-manifest.json`（File 10）。
- 全量处理登记（2026-12-11）：169/169 个组件集、76/76 个独立母版均有处理策略；整件绑定 156 个组件集 + 62 个独立母版，共 218 项（此前 125 项，本轮增加 93 项）；仍按组合处理 15 项、内部部件 12 项。此数表示具有可执行的整件绑定，不表示每种任意 HTML 结构都适配。实时明细以 `--coverage` 为准。
- 本轮新增重复槽位支持覆盖 Checkbox、Radio、五类 Tabs、Breadcrumb、GridNav、Audio 列表、Navbar 菜单组、Steps、Tag 组及 Metric 纵向组合；Popover 双按钮与资讯标题左右 Tag 已消除同名定位歧义。超出固定槽位范围自动保留组合。
- 导入插件需要支持的覆盖键：TEXT 属性名、BOOLEAN 属性名、INSTANCE_SWAP 属性名（值为图标 componentKey）、`text:<图层名>`（实例内同名 TEXT 图层直接改字）、`<嵌套实例名>/<属性名>`（例如 `Confirm button/Label#2410:0`：找到实例内同名且已开放外部修改的嵌套实例，设置其属性；嵌套实例名本身可能含 `/`，例如 `progress_item/indicator_serial/serial#4465:0`，插件应按**最后一个** `/` 拆分）。`text:<图层名>` 取实例内按图层顺序的第一个同名 TEXT 图层。
- 2026-11-11 新增覆盖键：`visible:<图层名>`（显示 / 隐藏实例内同名图层，用于多选标签槽位 Tag 1–3 和 `+N`）、`<嵌套实例名>/text:<图层名>`（改嵌套实例里的文字，例如 `Tag 1/text:Select`）、`<嵌套实例名>/<变体属性>`（嵌套实例不需要开放外部修改也能设置，例如 `TabBadge/Single Digit`）。
- 2026-11-11 新增覆盖键 `swap:<嵌套实例名>`：值为组件 Key，插件 `importComponentByKeyAsync` 后对该嵌套实例 `swapComponent`。用于把单元格里的 Tag / 文字按钮 / 输入框换成 HTML 实际使用的变体（槽位 `Tag 1–2`、`Action 1–3`、`Input_outlined`），以及把图标操作换成对应图标（`Icon 1–3`）。换入后，该子组件自己的覆盖项以 `<槽位>/<覆盖键>` 写出，如 `Tag 1/Label#2950:66`、`Action 2/Label#1158:1`。
- 2026-11-11 新增覆盖键 `slot:<SLOT 属性名>`：值为组件根元素内的 HTML 选择器（如 `.gj-modal-content`）。插件找到实例中 `componentPropertyReferences.slotContentId` 等于该属性名的 SLOT 图层，清空其中占位内容，把该 HTML 元素内部转换后的图层依次放入（宽度设为填充）。该区域内的已登记组件照常带自己的 `data-figma-key`，按 Key 生成实例后放入插槽。Modal / Drawer 的插槽为纵向自动布局，高度随内容。
- htmlBinding 新增：`slotContent`（`selector` 可为数组；`property` 可按变体选择 SLOT 属性）、`slots[].within`（只在指定子区域内找子组件，如 `.gj-modal-footer`）、`visibleMap`（图层显隐，如无 Footer、无关闭按钮）。
- 覆盖键路径解析：键中 `swap: / visible: / text:` 前面的部分是嵌套实例路径；路径按 `/` 逐段匹配实例名，实例名本身可含 `/`（如 `progress_item/indicator_serial`），取能匹配的最长前缀。普通属性键（含 `#` 的 TEXT / BOOLEAN / INSTANCE_SWAP 名或变体属性名）若本实例 `componentProperties` 中存在就直接设置，否则同样按路径解析。
- htmlBinding 新增：`rootTag`（以标签名作为根，如 td / th）、`slots` / `slotsIgnore`（内部已登记组件换入嵌套槽位）、`list.swapIcon` / `list.skipWhenEmpty`、`emptyText`（无文字时写空字符串，避免显示母版占位文字）。
- 插件实现要点：
  - 运行前设置 `figma.skipInvisibleInstanceChildren = false`，否则找不到默认隐藏的槽位和图层。
  - 应用顺序：先 `swap:`，再设本实例与嵌套实例属性，再改显隐，最后改文字（换组件 / 切换嵌套变体可能重置其中文字）。
  - 插槽内容：先把子组件实例放进 SLOT，再对它应用覆盖项。先覆盖再放入时，部分文字覆盖会丢失（2026-11-11 跨文件实测）。
  - 表格：单元格实例宽度按 HTML 中该列实际宽度设置（单元格母版为自适应宽度，不设会导致列不对齐）。
  - 母版不绑定 TEXT 属性也能导入真实文字：实例内任意层级的 TEXT 图层都可以直接改 `characters`。
- Avatar 真实图片已记录为 `image:@self`，需要导入器实现 IMAGE 填充覆盖。多选标签最多 3 个 + `+N`，HTML 超过 3 个标签时脚本报错。

## 2026-12-10 用户授权补齐

- 原 Button 分类页增加三套 Button_Danger，三档 × 四态 × 四种 Icon，共 48 个变体；`gj-btn-danger` 与 `gj-btn-delete` 自动选择相应母版，普通 Button 的 Level 与旧 Key 保持不变。
- Selector 单选新增 Error 轴与 9 个变体；多选三档 disabled 的 focused=false，Key 不变。
- Radio 原集补 unchecked + mousedown 1 个变体。新 Key 均从 Figma 回读到各自 schema。
- 危险按钮各集的 Label / icon 属性后缀由该集定义，不能复用普通 Button 后缀。默认删除图标与 HTML 同名时仍跳过重复 swap，以保留白色绑定。
- 后续跨文件导入前需发布组件库。本任务未提交 Git、未发布 Skill Release，也未声称完成新的导入器端到端验证。
