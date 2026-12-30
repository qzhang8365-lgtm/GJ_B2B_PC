# 生成后一致性验证

## 共用引擎接入

按 [两端共用说明](../scripts/ui-acceptance/README.md) 确定检查范围，沿用 `node scripts/verify-page.mjs` 加 `--task` 或 `--plan`。单次采集同时供原有页面检查、规范核对与可选的双页对照使用。下文同页面、同画幅、同状态的旧命令无需再跑。保留本端容器、断点、交互、专项检查及人工判定要求。仅当本地输入和环境可复现才启用 `--stable`，强制实测项加 `--force`。不得用局部或历史结果代替整页交付。

记录报告路径、实测与复用范围、异常和未验证项。未声明状态需补齐，未经核对的来源、推断样式、字体或控件语义不得算作已验证。

本文件解决一个反复出现的问题：页面生成完成后，仅靠读代码、看 diff 或肉眼截图很难发现内容溢出、尺寸不准、图标颜色跑偏、间距不合理这类缺陷——`design-system-rules.md`「工程实现踩坑记录」里已经记录过多次这类回归，共同结论是必须用真实浏览器渲染 + 读计算样式实测，不能只读源码。本文件把这条结论固化成生成任一页面模式、组件预览页或业务原型后**必须执行**的验证协议，而不是留在个别事故的事后记录里。

## 业务文字覆盖与导入验收（2026-12-30）
1. 渲染后逐项清点可见业务文字及所属原生组件、实际状态；多项 Tab/按钮/菜单等以各自 DOM 节点为比较单位，记录每个子件预期文案、顺序、真实 Key 和具体覆盖目标。
2. 核对静态/运行后交付协议：文字属性或经确认的 `text:<图层名>`、源节点命令、组内子实例覆盖必须实际携带业务文案；label、badge、count、icon、close 分离；不要把 `data-figma-style-overrides` 的样式同步当成 characters 覆盖。空对象不能算通过。
3. 对常规组件、旧 DOM/第三方迁移、长文案、选中/未选/禁用以及动态修改后复测；至少有一条真实业务文案不同于母版示例的正向用例和一条缺失或无可靠地址的反向用例。不同标签数量须分别核对，超容量保留可编辑业务结构。
4. 导入插件提取结果先做逐项字符串和 Key 比对；真实 Figma 中再核对实例主组件/变体及 TEXT characters 回读值（含实际隐藏状态），不允许仅用 Key 命中数量宣布还原成功。任意业务文案缺失/错位/默认占位即失败；无法确认地址或未真实导入列为待验收，不声称通过。


## 固定区域占位与 Figma 导入验收（2026-12-30）

1. 针对所有有固定页头、吸顶页签/筛选、侧栏或底栏的页面，记录哪些区域参与正常布局，哪些是真正有意覆盖内容的浮层，属于哪个滚动容器，以及实际占位高度、间距、安全区和 z-index；不得仅按 CSS position 名称决定是否绝对定位。
2. 独立滚动主体的上下固定区域优先采用外层纵向布局：固定区域使用实际高度（固定或随内容），主体填充剩余空间并独立滚动。有业务要求的 sticky/fixed 保留交互能力；静态导入冻结状态须以实际矩形和真实占位保证还原，若额外占位不可避免，只留一次，不使用任意固定像素或负边距遮盖异常。源码与静态导入版分别验证，不静默改动真实交互。
3. 浏览器渲染后比较固定区和主体的矩形：对于不允许覆盖的纵向相邻区，顶部区域 bottom <= 主体 top，主体 bottom <= 底部区域 top（存在底栏时），间距按设计值核对；同一行侧栏同理。测量主体的滚动区域和高度，检查窄屏、长内容、页签切换及实际需求的滚动/固定状态。
4. 插件提取后核对层级、坐标、真实占位、流内顺序与 FILL/HUG/FIXED，确认在 Figma Auto Layout 中重新布局后仍满足上述边界，不把绝对定位元素当成占位。最终用真实 Figma 导入回读外层 Frame、固定区、主体、边界与层级；浏览器、插件提取和 Figma 回读分开记录，无法实测的阶段列为待验收。任何非预期遮挡、重复占位、内容被裁切或剩余空间计算错误为阻断项。
5. 回归案例（业务工作台）：外层 900px 高时，顶部实际占位 176px、主体从 y=176 起占 724px；旧插件将 sticky 提为绝对层而主体 FILL 覆盖全高。改用流内定位后两者分别参与垂直布局。按 1440/1280 或任务约定画幅复查，176px 仅为此案例实测值，不是全局导航高度。


## 何时必须执行

- 新生成或修改任何 `preview/patterns/*.html`、`preview/<component>/index.html`，或依据本 Skill 产出的业务页面原型，交付前必须跑完本文件的检查项。
- 修改共享样式（`gj-b2b-tokens.css`、`gj-b2b-components.css`）或任一组件的 Token/Schema 后，至少对该组件预览页和引用了它的所有页面模式重跑一遍。
- 仅做文案、Token 值等不影响布局的修改可以跳过，但必须在交付说明里注明跳过原因。

## 强制方法：渲染实测，不凭读码判断

- 必须用 Playwright（或等效的真实浏览器自动化）加载生成结果，读取 `getBoundingClientRect()` 与 `getComputedStyle()` 的实测值；选择器语法正确、代码"看起来对"不等于生效，`.gj-tabs` 跨列/`.field input` 误伤 checkbox 等历史案例都是选择器没写错但实际不生效或作用域错了。
- 断点覆盖规则如果写在 `@media` 里，必须在目标视口宽度下实测，不能只看规则是否存在；复制别的页面的 CSS 规则时必须连同其 `@media`/`@supports` 包裹一起复制，并在两个视口宽度下分别验证。
- 至少覆盖两个视口宽度：1440px（设计基准）与 1280px（最低承诺支持宽度）；页面模式还需按 `page-patterns.md` 里对应的降级规则加测 1024px 或更窄的应急宽度。
- 修完问题后必须重新渲染截图/重新实测，不能只 diff 代码确认"应该改对了"。

### 项目资源独立性

- 依据本 Skill 生成或覆盖业务页面后，先按 `project-asset-delivery.md` 将页面直接依赖及其依赖闭包归档到目标项目 `assets/`；不得复制整个 Skill、完整 Icon 库或未使用资源。
- 从目标项目根目录运行 `node <skill目录>/scripts/stage-project-assets.mjs <页面HTML或目录> --write`，再以 `--check` 复核。公共 Skill 路径、项目外绝对路径、项目内缺失资源任一命中即为阻断。
- 交付前临时移走或不可用化公共 Skill 路径，并在断网环境重新加载页面；样式、运行时、Icon、字体和图片必须仍能完整工作。
- 原型、验证页和 Figma 网页导入用 HTML 在完成依赖闭包归档后，还必须执行下一节的内嵌转换门禁。资源归档解决“资源在哪里”，内嵌转换解决“导入工具能否识别”，两套检查不能互相替代。

### 原型与 Figma 网页导入的强制内嵌转换

Figma Capture design / 网页导入工具不能可靠识别 CSS `mask` / `-webkit-mask`、伪元素中的遮罩图标、`file://` 本地图片，以及用 `inset box-shadow` 表达的 1px 描边或分割线。浏览器预览正常也不能证明导入结果完整。原型、验证页及 Figma 网页导入用 HTML 必须在生成完成、项目资源归档之后执行：

```bash
node <skill目录>/scripts/embed-icons.cjs <页面.html> [更多页面]
node <skill目录>/scripts/embed-icons.cjs <页面.html> [更多页面] --check
```

- 脚本会扫描页面、页面引用的本地 CSS/JS、共享组件 CSS 与组件运行时，把依赖的 SVG 源码写入 `window.GJ_PC_ICONS`，把 Skill 图片写入 `window.GJ_PC_ASSETS`，并把 `assets/scripts/gj-b2b-inline-icons.js` 的全文写在固定的 `<!-- gj-pc-icons:start -->` 与 `<!-- gj-pc-icons:end -->` 标记之间。
- 重复执行必须原位替换整个标记块，不得追加第二份；`--check` 在标记块缺失、依赖集合变化或内嵌数据过期时返回退出码 1。
- 运行时把自身 mask 图标转为 `currentColor` 内联 SVG；把伪元素 mask 转为按当前颜色生成的数据背景；把本地 `<img>` 和 CSS `background-image` 换为内嵌数据；把只承担 1px 描边/分割线语义的 inset shadow 换为等宽等色 border，并扣减同侧 padding 保持尺寸和内容位置。动态 DOM 通过 MutationObserver 节流重处理。
- 转换前后必须在同一视口、同一字体和同一交互状态逐像素对比。默认态、Hover、Selected、Disabled、弹层打开与动态重渲染均不得出现视觉或交互变化。
- 转换后实测 DOM：图标元素不再依赖 mask；Skill 本地图片不再引用文件路径；不再存在承担边框语义的 inset shadow；HTTP 与 `file://` 均无控制台资源错误。
- 该转换层只服务原型、验证页和 Figma 网页导入。给前端的真实生产代码是否采用内嵌实现，必须由用户明确确认后再写，不得默认扩散。

### Figma 组件自动映射验收

内嵌转换完成后执行 `node <skill目录>/scripts/figma-keys.cjs <页面.html>`，再以 `--check` 复核。固定顺序为资源归档 → embed-icons → figma-keys，最后两项各跑一次 `--check`。Avatar 等图片填充覆盖会记录当前 `src`，内嵌或替换图片后须重跑映射。

- 查 `figma-keys.cjs --coverage --json`：`unresolved=0`、`registryProblems=[]` 表示全部母版登记了处理策略；`automaticSets / automaticStandalone` 才是有整件实例绑定的数量。组合、内部部件和资源处理不能计作整件实例还原。
- 重复同名槽位检查 `data-figma-children`：每个子项有独立的源节点地址、真实 Key、文字/状态覆盖；不能只按图层名称覆盖第一个同名 Button、Tag 或 Radio。
- 数量超出母版范围、同侧标签数量超限等情况应转为 `data-figma-compose`，保留真实业务内容与子组件映射。组合根不能残留 `data-figma-key`。图表不得用母版示例的数值、路径或标签替换实际 SVG。
- `data-figma-parts` 是内部部件来源，不能另建重复实例；`image:@self` 是当前实例的真实图片填充，导入器必须使用当前页面资源，不能保留头像母版图片。
- 动态页面先导出已渲染的静态 DOM，并同步 input 当前 value、checked、selected、disabled；检查原始 HTML 不能证明运行时弹层已被覆盖。页面尺寸、自动布局与间距仍需浏览器布局快照和导入后实测；映射门禁通过不等于画板像素还原验收通过。
- 新增整件映射须验证真实文字/图片/子实例/节点命令，不能以“写了 Key”代替内容覆盖。`data-figma-nodes` 与嵌套 children.nodes 过期同样阻断；未覆盖 SVG、媒体、控件、文字或超容量须回退组合并说明原因。导入器尚未实现节点命令与浏览器几何采集时，不得宣称画板还原验收完成。
- 维护映射后运行 `node --test scripts/tests/figma-keys.test.cjs scripts/tests/figma-native.test.cjs`、`node scripts/build-coverage.mjs --check`。总看板的 `figmaMapping` 字段由同一份 schema 和映射器生成，不另维护一套 Key 清单。

### 本地 `file://` 交付的浏览器矩阵

- 只要交付说明包含“可直接双击 HTML”“离线打开”或“拷贝给同事”，就必须把 `file://` 视为独立运行环境；HTTP/localhost 验收不能替代本地文件验收。
- 至少使用一个 Chromium 内核浏览器（Chrome 或 Edge）直接打开 `file://` 页面。若本机具备 Safari/WebKit，再用 WebKit 内核复核。Safari 显示正常不能推断 Chrome 正常，反之亦然。
- 验收前运行 `node <skill目录>/scripts/embed-icons.cjs <html> --check`。内嵌块缺失或与页面当前依赖不一致即为阻断项；先不带 `--check` 更新，再重新检查。`prepare-file-delivery.mjs` 只处理外部 SVG mask URL，不能替代本门禁。
- 分别检查 Sidebar、Navbar、Search、Button、Pagination 等含 Icon 的组件，以及 hover / selected / disabled 等会改变 `currentColor` 的状态；同时检查普通图片、背景图、伪元素与 1px 描边。
- 字体、图片和脚本也需在断网条件下可用；任何依赖远程 CDN、绝对本机路径或开发服务器的资源都视为本地交付失败。

## 四类高频问题的判定标准与检查方式

### 1. 内容溢出

- 对每个不是刻意可滚动的叶子内容元素，断言 `scrollWidth <= clientWidth + 1` 且 `scrollHeight <= clientHeight + 1`（允许 1px 取整误差）。
- 刻意可滚动的容器（`overflow-x/y:auto|scroll`）必须有可感知的滚动线索（可见滚动条、渐隐遮罩、明确的横向滚动提示等），不能是"技术上能滚、视觉上看不出来"——`.ds-table` 在窄容器里因为没有可见滚动条被误判成"内容丢失"就是这一类问题，处理方式是让容器能在目标宽度下完整显示，而不是指望用户发现可以横向拖动。
- 同一父元素下的兄弟节点之间不应出现未预期的包围盒重叠；Modal、Drawer、Tooltip、Popover、Notification、Toast、Mask 等设计上就需要覆盖其它内容的浮层组件除外，这类组件按下方「交互态与浮层」单独验证。
- 任何用 `table-layout:fixed` 配合固定 `min-width` 的容器（例如共享的 `.ds-table`），必须核对其实际渲染容器在两个目标视口宽度下是否始终不小于该 `min-width`；如果容器可能更窄，要么去掉/降低 `min-width`，要么保证容器有足够宽度，不能留一个只在宽屏下成立的假设。

### 2. 尺寸不准确

- 页面内所有内联 SVG 图表/图形，若使用了显式 `preserveAspectRatio`，一律禁止 `"none"`；核对方式是量出容器实际渲染宽高比与 `viewBox` 宽高比是否一致，不一致时应看到留白（`meet`）而不是文字/图标被压扁或拉长。这类问题读代码看不出来，必须实际渲染截图或量取图内文字的实际宽高比才能发现。

- 每个可视化组件实例（Button、Input、Selector、Tag、DatePicker 触发器等）的实测高度必须与其引用的 `component.<name>.tokens` 中对应 size 档位的值逐位相等，不允许用"看着差不多"的近似值代替；不确定对应 Token 时先读 `references/tokens/components/<name>.tokens.json` 的 `stateMatrix`/尺寸字段，不得凭组件名称猜测。
- 同一视觉行、同一操作组或同一表单行内的交互控件，必须实测高度完全一致；发现混用 Small/Medium/Large 视为缺陷，除非该行为已被组件 contract 明确允许为例外（例如表格行内操作与外层筛选行本就是两个独立层级）。
- 圆角、内边距同理：用 `getComputedStyle` 实测 `border-radius`/`padding`，核对是否命中已注册的 Token 值；Token 本身是整数像素，出现非 Token 值即为缺陷。

### 3. Icon 颜色不一致

- 页面内每一处"图标 + 相邻文字"的组合（按钮、Text Button、Tag、Tab、Breadcrumb、Dropdown Item 等），必须实测图标的 `color`（mask 类图标读 `background-color`；内联 SVG 读 `fill`/`color`）与相邻文字节点的 `color` 计算值是否逐位相等（RGB 完全一致）。
- 不一致时先确认该图标是否已在对应组件 `rules.md`/`schema.json` 里被记录为"独立状态色"的例外（例如错误态感叹号图标、品牌色图标）；没有这类记录的不一致一律判定为缺陷——最常见的成因是图标资源自带固定 `fill`/`stroke`，没有按 `currentColor` 引用。

### 4. 间距不合理

- 抓取页面内所有相邻兄弟元素之间的实测间距（flex/grid 的 `gap` 计算值，退化情况读 margin 差值），核对是否命中 `4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48` 这条阶梯；任何阶梯外的值（例如 10px、14px、18px、22px 这类目测凑出来的数字）判定为需要修正。
- 同一层级重复出现的间距（同类卡片之间、同类表单项之间）必须在整页内保持同一个值；同层级出现两种不同间距且没有明确的设计依据，视为不一致。

## 交互态与浮层单独验证

- Modal、Drawer、Tooltip、Popover、Dropdown、Notification、Toast、Mask 等浮层组件，必须实际触发其打开状态后再做上述四类检查，不能只检查静态收起态；浮层的定位容器（`position:relative` 建立的包含块）必须实测确认浮层被限制在预期容器内，不能跑到页面外或盖住不相关区域——`preview/index.html` 通过 `appendChild` 重新注入共享样式表、把加载顺序排到页面局部覆盖规则之后，导致 `.anatomy-drawer` 的 `position:static` 覆盖失效、抽屉铺满整个 iframe，就是这一类问题的真实案例，根因排查同样是靠实测 `position` 计算值和包围盒几何关系确认的，不是靠读代码。
- 触发后必须实测过渡类属性是否生效（`transition-duration` 计算值不为 `0s`，除非该动效本就被设计为瞬时），不能只看动画代码是否存在——CSS 自定义属性缺失时相关声明会整条失效，代码存在不代表实际生效。

## 组件引用清晰度（补强 SKILL.md「页面生成组件门禁」为可执行步骤）

- 生成前列出页面计划使用的每个组件及其 `variant/size/state/icon/disabled/loading` 等属性，并逐条写明依据来自哪个文件（`schema.json`/`rules.md`/`<name>.tokens.json`），不得只凭组件名称直接开始写 CSS/HTML。
- 生成后提取页面 `<style>` 块内的全部选择器，排除页面壳/布局白名单（`.shell`/`.grid`/`.panel`/页面私有的区域容器类等），标记任何命中 `.gj-` 前缀的声明为可疑项，逐条核对是否越权覆盖了本应由共享组件负责的 `height`/`padding`/`border-radius`/`font`/`color`/`background`/`border`/`box-shadow` 或状态样式；命中即视为门禁失败，必须改为组合共享组件而不是页面私有覆盖。
- 扫描页面 DOM 中的原生表单控件（`<select>`/`<input type=checkbox>` 等裸控件）、`appearance:none`、非 `gj-*` 视觉类，逐个核对是否本应映射到已有组件；命中已有组件即视为验收失败，必须替换后才能交付。

## 模式页扩展经验教训

以下规则来自五类模式页的真实回归，适用于后续所有页面生成与扩展。它们不是某个页面的临时补丁，而是交付前必须通过的组合验收。

### 生成前：先确认语义、状态与依赖

1. **不以组件数量作为目标。** 每个新增组件都必须服务当前任务。为“覆盖更多组件”而添加无业务意义的字段、弹层、分割线或状态示例，会同时破坏信息层级和默认态。
2. **先分清触发器与内容面板。** Selector/Cascader/Dropdown/DatePicker/TimePicker 的 Trigger 属于页面流；Menu/Panel 属于浮层，只能在触发后出现。Cascader 面板直接常驻在表单里、Dropdown 默认展开，均为结构错误，不是排版问题。
3. **先确定组件语义再选择外观。** 不可逆操作使用 Modal 确认；Popover 只承载轻量补充或就地操作。Empty、Skeleton、Error、无权限属于互斥业务状态，不能为了展示而与正常数据同时出现。
4. **先读完整依赖链。** 使用共享组件时同时确认其 CSS 基座、运行时、依赖组件、Token、图标资源和初始化入口。只复制标记或只加载样式，不能证明组件已正确接入。

### 实现中：避免七类高频反模式

1. **页面私有重画。** 已有 `gj-*` 基座时又创建相似的 Button、Select、Table、Navbar、Calendar 或状态卡，最终会造成尺寸、图标、交互和响应式分叉。正确做法是组合共享基座，页面 CSS 只处理布局。
2. **新旧脚本叠加。** 在旧监听、旧初始化或旧生成 DOM 仍运行时增加“修复脚本”，会产生重复组件、重复事件和状态回写。修复前必须扫描并移除遗留实现，一个实例只保留一个初始化所有者。
3. **隐藏状态被 CSS 泄漏。** 带 `display:flex/grid` 的状态容器可能覆盖浏览器 `[hidden]` 行为。所有条件态和浮层都要实测关闭状态；必要时在共享基座提供明确的 `[hidden] { display:none; }` 规则，而不是在每个页面补丁。
4. **错误的默认态并存。** 正常数据、Loading、Empty、Error、批量操作栏、Modal/Popover 同时可见，说明状态机没有建立。首次渲染只允许一个主业务状态，其余通过真实交互或可控演示开关切换。
5. **装饰性分割与人工撑高。** 优先通过间距、背景层级和标题组织内容；Divider 只放在真实结构边界。禁止用固定高度、超大 `min-height`、空白 spacer 或多余分割线填满页面、对齐底边或复刻单张截图。
6. **近似资源与一次性数值。** 图标必须来自 catalog/manifest 并按组件状态使用 `currentColor`；颜色、渐变、间距、圆角、阴影和尺寸必须来自 Token。旧路径、文本符号、Unicode 箭头、近似图标和硬编码视觉值都要在交付前扫描。
7. **只适配一个宽度。** 固定列宽、触发器/浮层宽差、箭头与文字重叠、表单控件溢出，通常来自只看 1440px 截图。组合应允许内容收缩或按断点换列，同时保持组件自身 Token 尺寸和合理最小宽度；不得通过拉伸组件或增大项目间距来填满行。

### 交付前：失败即不交付

- **默认态检查：** 初始页面无意外展开的 Panel/Menu，无常驻 Loading/Empty/Error/确认层，无仅为覆盖而出现的内容。
- **唯一实现检查：** 每个组件能追溯到唯一共享基座与唯一运行时；DOM 不重复，监听不重复，旧脚本、旧状态类和缓存版本入口已清理。
- **交互闭环检查：** 实际操作打开、选择/回填、互斥状态、点击外部、`Escape`、键盘移动、关闭与焦点恢复；不得只检查静态截图。
- **响应式检查：** 至少实测 1440px、1280px 和对应模式的窄屏降级；无溢出、遮挡、异常大空白、组件拉伸或浮层脱离触发器。
- **视觉来源检查：** 同层组件尺寸一致，所有间距命中阶梯，图标资源与颜色正确，一级卡片无无依据描边，Divider 有明确结构理由，页面样式未覆盖组件内部视觉状态。
- **状态与语义检查：** Modal/Popover、Trigger/Panel、正常/加载/空/错/无权限状态使用正确且互斥；组件覆盖不能改变业务含义。

## 最小验证脚本

维护说明（2026-11-03）：间距检查对Search、Carousel指示器、紧凑Calendar和Timeline竖向单元仅接受与各自现有组件CSS Token精确匹配的值；页面自定义偏差仍报告。Carousel横向轨道的视口裁切、Image缩略图内唯一cover图片的裁切属于组件结构，不视为正文溢出。提交门禁对内联JavaScript使用Node语法解析且不执行，避免把正则、字符串或注释中的括号误判为语法错误；JSON数据脚本不按JavaScript解析。

`scripts/verify-page.mjs` 实现了上述内容溢出、包围盒重叠、间距阶梯、图标颜色一致性、同行尺寸一致性五类检查的可执行版本，输出结构化 JSON 报告。用法：

```bash
node scripts/verify-page.mjs <html文件路径> [--width=1440,1280]
```

依赖 Playwright，已在仓库根目录 `package.json` 声明为 devDependency，首次使用前在仓库根目录执行一次 `npm install` 即可（本机没有权限联网安装时，可以在有权限的分析环境里跑，例如 Claude 的沙箱环境）。脚本只覆盖可编码判定的部分（溢出、重叠、间距阶梯、图标/文字颜色、同行高度一致性），尺寸是否命中具体组件 Token、浮层是否被正确触发等仍需按上文流程人工核对或按需扩展脚本。

本仓库额外配置了本地提交门禁（`scripts/git-hooks/`，`npm run install-hooks` 安装），会在提交涉及预览页/模式页或共享样式改动时自动调用本脚本：`overflow`/`spacing-off-ladder`/`svg-non-uniform-scale`/`row-control-height-mismatch`/`icon-text-color-mismatch` 这几类当前代码逻辑下没有已知合理误报的发现会阻断提交；`sibling-overlap`/`scrollable-needs-affordance-check`/`icon-text-color-diff-needs-check` 这几类历史上确认过合理场景（Badge 叠在头像上、sticky 操作列压住被滚动列、图标使用独立语义色等）只提示、不阻断，仍需人工核对。

## 验证记录留痕

- 一次性生成任务：验证发现的问题和处理结果写进交付说明，不必落盘到 `references/`。
- 计入正式页面模式或组件共享基座的产出：结论写入对应组件的 `audit.md`（新增一条带日期的验证记录），涉及页面模式整体的写入 `page-patterns.md` 对应模式段落或另起记录；不得只在对话里说明、不落盘。
