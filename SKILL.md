---
name: gj-b2b-pc-design-system
description: 使用国金 PC 端 B 端设计系统的设计 Token、组件规则、图标资源与页面模式，生成、检查或说明 B 端页面及高保真原型。适用于页面结构设计、组件选择、设计还原和设计交付；不假定或虚构具体前端组件库 API。
---

# 国金 PC 端 B 端设计系统

## 精简安装包的本地使用

若存在 `preview/pages.js`，直接打开 `preview/index.html` 进行离线预览，使用导航切换页面。组件清单中的 `preview/…/index.html` 是逻辑路径。增量验收继续使用原页面路径或组件 ID，按单页及实际资源判定影响范围。可用 `node scripts/lib/references.cjs preview/button/index.html` 读取原页面。图片与辅助图标按原路径生成，需要单独文件时用 `node scripts/lib/general-icons.cjs --extract <原路径> <新文件路径>` 按需提取。业务页面使用原有资源归档和内嵌流程，不复制预览合集。开发测试用例在源码工作区运行。

## 读取组件资料

先按下文的组件索引定位组件。安装包中如有 `references/guide-index.json`，本文件及规范里提到的 rules.md、mapping.json、schema.json、audit.md 等是逻辑路径。直接打开 `references/components/<id>/guide.md`，按原路径标题查找对应段落，保持任务规定的阅读顺序和范围。PC 组件 Token 的原路径 `references/tokens/components/<id>.tokens.json` 在同一份组件文档中。全局 Token 入口不变。

支持 Node 的环境可用 `node scripts/lib/references.cjs references/components/button/mapping.json` 单独读取原文，把参数换成索引中的任一原路径即可。无 Node 时直接按标题读 Markdown，不需要解包或加载全部组件。引用出处沿用原路径。遇到缺失或校验异常时报告具体路径。维护规范时在源码目录编辑原文件，合并文档由打包脚本生成。

## 目标

依据本地设计系统生成或检查 PC 端 B 端界面。优先复用现有设计 Token、组件和图标；不创造未经确认的视觉规则，也不把示意代码描述成真实组件库 API。

## 权威边界

- Figma 是视觉值、组件属性、状态和变量的设计真值。
- `references/` 保存已确认的本地规则和结构化数据；`assets/` 保存生成结果可直接引用或复制的资源。
- `preview/` 是人工浏览与交互验收站，不是生产组件源码。
- 真实组件实现、事件接口、无障碍能力和发布版本由前端组件库确定。
- 信息缺失或不同来源冲突时，标记为“待确认”，不得自行补造设计真值。

## 第 0 步：升级自检（可选，能跑则跑，绝不阻断）

**有 bash 环境**时，进入工作流前先跑一次：

```bash
bash scripts/check-update.sh
```

- 输出含「已更新到」→ 告知用户已升级到 V{版本}，并**重新读取本 SKILL.md** 再继续（旧内容已失效）。
- 其它输出（如「发现新版本…未自动升级」）→ 一句话转告用户，然后继续。
- 无输出 → 已是最新、12 小时内已查过或网络不通，静默继续，不打断用户。

**无 bash / 无网 / 内网访问不到 GitHub / widget 沙盒等环境 → 直接跳过本步，不影响使用**。自检永不阻断、失败一律放行、退出码恒为 0，不是流程前置条件。

机制：本地版本 = 根目录 `package.json` 的 `version`；版本源 = GitHub Releases 的 latest（与规范站「下载 Skill」按钮同源）。落后则下载对应 zip、校验包内版本号一致后整目录替换，旧版备份到 `~/.cache/gj-b2b-pc-design-skill/`，并保留用户已安装的 `node_modules`。带 `.git` 的目录（维护方开发仓库）不会被覆盖。

## 颜色变量与导入检查

- 文字、背景、边框、图标按语义引用已登记的颜色 Token。优先单独写 color、background-color、border-color、fill、stroke。边框有单边差异时保留对应方向。自定义别名应能沿 var() 追溯到来源，不能按相同色值猜 Key。无母版绑定的间距和尺寸保留实测值。
- 渐变逐个保留色标来源，阴影保留颜色引用，伪元素单独检查。涉及混色、透明度或多个来源时保留表达式，不能把结果强绑到其中一个变量。自定义业务色单列说明。
- embed-icons.cjs 为内嵌样式和行内样式中可识别的边框、轮廓简写补齐独立颜色声明。--check 检查这些声明。外链样式和动态生成样式在源文件处理。交付时分别核查 CSS 来源、插件提取的各属性 token、Figma 实际绑定。组件 Key 命中或截图一致不能替代变量验收。插件未识别的来源列为待联调。
- 可用 `node scripts/audit-colors.cjs 文件.json` 复核插件 extractPage 的单页结果或移动端图层快照。前者按 RGBA 记录列出缺少 Token 的路径，含备用图层和重复项。后者检查已声明的颜色来源是否有 Key，并列出待确认表达式。结果只用于复核，不能当成实际 Figma 绑定数。

## 文字样式 Key 与静态导入验收

- 选定本端已登记的完整文字样式时，在实际文字承载元素标记 `data-gj-text-style="<规范样式原名>"`；交付运行 `embed-icons.cjs` 会从本端统一 Token JSON 补充 `data-figma-text-style-key`。不得根据相同字号/字重、页面宽度或另一端样式猜 Key。已经明确标注的 Key 冲突由 `--check` 拒绝；未标注的文字不自动绑定。
- TEXT Style Key 与独立字体变量 Key 是不同机制。样式 Key 命中不保证插件识别、库已发布、实际绑定或视觉一致。检查实际字号/行高/字重和字体来源；数字字体与源样式冲突时保留批准的网页样式，标记待核实。非 375 的移动端画幅要确认 Figma 实际目标尺寸与 rem 换算；不得因绑定而回退到 375 尺寸。
- 静态导入的渐变优先逐个保留真实色标 `var()`，单边边框只在其他边视觉不受影响时补通用 `border-color`。伪元素的 Token 若插件丢失，仅对明确确认的装饰性静态状态可使用 `scripts/lib/color-source.cjs` 的 `prepareStaticColorPlan(page, plan, {baselineScreenshot})`：指定 selector/pseudo/count/Token 声明，严格对比同条件截图，失败撤销；正式序列化输出须重新加载复验。不要修改网页站点、交互源、图标/内容/触控伪元素。无来源的业务尺寸/圆角或混色结果保留实测值。
- 验收分别报告声明来源、IR Key、Figma 实际绑定及视觉差异；明确区分有意固定值、无 Key、未提取、数值/字体冲突、未发布/无权限和未验证状态。不得将 IR 提取通过称为 Figma 绑定通过。


## 属性级显式变量 Key 交付协议

- 生成使用已登记语义变量的 HTML 时，将实际使用的属性和真实 Token 名在目标元素写入 `data-gj-variable-tokens='{"background-color":"--ds-background-container","border-radius":"<本端真实圆角 Token>"}'`。双端 `embed-icons.cjs` 通过本端变量登记表补出 `data-figma-variables`，每个属性为 `{token,key,type}`，其中 key 是真实 Figma Variable Key，type 是 COLOR/FLOAT；CSS 仍负责视觉。组件母版、文字样式原有 Key 协议不变，已有原生实例内部变量绑定优先保留。
- 明示属性级来源，不以数值匹配推导变量。同一个颜色/数值可有多个语义 Key；按声明的本端语义选择，禁止跨端复用同名 Key。四边间距/边框、各角圆角、row-gap/column-gap 分别声明；渐变单层色标使用 `background-image.stop[0]` 等，装饰伪元素例如 `::after.background-color`。混色、非直接来源、复杂表达式、无登记业务值保持原 CSS 并记录待插件适配；不要制造 Key。如修改来源需同步更新/删除过期输出字段再生成。
- `node scripts/embed-icons.cjs <页面.html> --check` 校验生成的属性 Key。可用 `node scripts/lib/variable-key.cjs <页面.html> --render --width=375`（PC 换成实际画幅）在 Chromium 对照明示 Token 的 CSS 实测值；这不等同于证明真实 CSS 胜出声明关联或 Figma 建图绑定。未声明属性、未观测状态和不匹配字段不可计入通过。动态 DOM 应在冻结/导入前明确生成标记并复验，不把初始静态标记扩展为未经验证的动态状态。

## 业务文字覆盖与导入验收（2026-12-30）
- 原生组件绑定必须同时交付**变体身份、业务内容、状态**。页面可见的业务文字不得仅靠 CSS 类名、组件 Key、母版默认文案或插件位置猜测。按钮、Tab、Tag、菜单、导航、输入占位、表格标题/单元格等同样适用。
- 有 TEXT 属性时按本端登记的准确属性名写入 `data-figma-overrides`；没有 TEXT 属性时使用经核实的文字图层名 `text:<图层名>`，同名或不唯一时使用源 `targetNodeId` 的 `data-figma-nodes`。组内每一项的 Key、状态和业务文案须按 DOM 顺序分别记录，禁止用整组默认文案、空覆盖对象或第一个同名节点代替。
- 遵循正式组件结构，将业务 label 与徽标、计数、图标、关闭按钮分开读写；迁移旧页面/Ant 等第三方 DOM 时须同时适配内容提取，不只是换类名。没有可验证的覆盖地址或完整变体时，保留业务 DOM/组合结构并标明原因，不编造 Key/属性/地址；旧版插件的自动文字匹配仅属兼容兜底，未回读不得计为内容覆盖通过。
- 最终静态页面和运行后各独立交互状态都需检查文案数量、顺序、完整字符串（含空值/计数）、变体及 Key。文案丢失、错位或回退为母版示例是阻断项；自动提取通过与真实 Figma 回读通过分开记录。详见 [生成验收](references/generation-verification.md#业务文字覆盖与导入验收2026-12-30)。


## 固定区域占位与 Figma 导入验收（2026-12-30）
- PC：顶部信息区、工具栏、导航和主体应在外层工作台的正常布局中按顺序排列；工作台固定画幅、内容区独立滚动时，无需给顶部信息区加 sticky。
- 在 HTML→Figma 静态交付中，默认采用真实流内父子/兄弟结构表达固定区与主体位置。旧版插件会把 `position:sticky` 提升为绝对定位，导致原本占位消失；若固定区在独立滚动主体之外、相对定位不改变页面行为，优先使用 `position:relative` 或正常流，禁止无目的使用 sticky/fixed。
- 确需吸顶、固定或浮层时，不得全局删除 position 或降低 z-index 掩盖问题。保留交互源码，按目标画幅冻结导入状态；对非覆盖型区域保留真实布局占位或将固定区与独立滚动区置于同一 Auto Layout 中，按实测高度和安全区只计算一次；真正的覆盖型弹层按其语义保留，避免重复占位。
- 导入前必须验证顶部/底部实际占位、主体起止坐标、滚动边界与提取结果的父子层级和 FILL/HUG/FIXED 策略。内容被非覆盖型固定区遮挡或重叠是交付阻断项；不得仅靠浏览器正常、Key 命中或样式校验通过判断通过。详见[固定区域导入验收](references/generation-verification.md#固定区域占位与-figma-导入验收2026-12-30)。


## HTML 设计画幅与 Figma 导入

- 生成原型、验证页、独立 HTML 和静态导入版时，在根标签写入 `<html lang="zh-CN" data-gj-platform="pc" data-gj-width="1440">`。宽度为实际设计画板的 CSS 像素正整数，示例值仅用于没有其他依据的页面。不要使用内容区最大宽度、截图物理像素或当前浏览器窗口宽度。
- 原样保留已有 viewport 和响应式布局。新建自适应页面使用 `width=device-width, initial-scale=1`。两个 data 属性仅供导入工具读取，禁止用它们设置 CSS 宽度或改变浏览器视口。
- 交付时运行 `node scripts/embed-icons.cjs 页面.html --design-width=1440`，将示例数字换成约定画幅，再用同一命令加 `--check` 核对。不同画幅分别处理。未传参时依次沿用根标签宽度、canvas-manifest 的 page.viewport.width、已有数字 viewport 宽度，最后回退 1440。静态导出后也须保留根标签标记。插件需支持读取 data-gj-width 才能按此宽度导入。

## 工作流

**存量页面改造必做**。收到页面改造、局部标注或纠错请求时，先按下方索引读取 `aiWorkflow.core.designSystemRules` 中的「存量页面改造专项规则」。用户指出一处问题，必须在当前项目授权范围内全局排查并修复同类问题，覆盖隐藏和动态实例。仅在用户明确限定修改范围或存在已核实的业务差异时保留例外。交付前执行 `aiWorkflow.core.generationVerification` 中的「存量页面专项验收」。

1. 明确页面目标、使用角色、核心任务和信息优先级。
2. 读取 `references/library-index.json`，只从 `aiWorkflow` 分支按需解析规则、页面模式、Token、组件和图标入口；不把 `humanPreviewSite`、`scripts.previewRuntimes` 或 `scripts.deliveryRuntimes` 当作设计真值。
3. 从 `aiWorkflow.core.pagePatterns` 选择最接近的页面骨架，并读取 `aiWorkflow.core.pagePatternMetadata` 中该模式的任务目标、布局骨架、必选/可选组件、状态、响应式、交互、数据口径和文案约束；再读取 `aiWorkflow.tokens.unified` 使用统一设计 Token。页面涉及已工程化组件时，按 `componentTokenPattern` 定位文件，并使用对应 `component.<name>.tokens` 和 `stateMatrix`，不得从文字规则临时猜测状态值。
4. 先从 `aiWorkflow.core.coverage` 查看目标组件的覆盖行，一次确认叙述规则、结构化契约、组件 Token 和预览页状态；再从 `aiWorkflow.components` 指向的组件子索引查询组件，由其 `schemaRegistry` 定位对应 `schema.json`，按需读取同目录资源。不在 `SKILL.md` 维护第二份组件路径或状态表。
5. 从 `aiWorkflow.icons` 指向的图标子索引先判断类型，再按其 catalog 打开对应 manifest 并解析资源路径。`library-index.json` 不重复图标清单。不得使用 Emoji、临时 Unicode 字符、CSS 手绘或清单外名称。
6. 检查层级、间距、状态、异常内容、响应式和组件组合关系。
7. 输出结果前按本文件的自检清单复核。原型、验证页或 Figma Capture design / 网页导入用 HTML 还必须运行 `scripts/embed-icons.cjs` 写入交付转换块，再以 `--check` 复核；不得用浏览器里“看起来正常”替代该门禁。
8. 完成内嵌转换后，同类 HTML 还必须运行 `scripts/figma-keys.cjs` 并以 `--check` 复核。优先执行 schema 已有的整件绑定，按真实源地址写 `data-figma-children` 与 `data-figma-nodes`，覆盖文字、图片、几何和连续数值；不能只因母版含示例内容就改登记为组合。仅在真实数据形状、结构或数量无法完整覆盖时写 `data-figma-compose`，并保留具体原因和内部子组件映射。内部部件登记在所属实例的 `data-figma-parts`，不得重复创建实例。用 `--coverage --json` 区分整件实例覆盖与全量处理策略覆盖，二者不能互相冒充；详见 `references/figma-key-delivery.md`。

## 按需读取

- 音频播放与录音列表：先读业务组件 `references/components/audio/schema.json` 和 `rules.md`；Mini/Full 复用 `.gj-audio-*` 基座并加载 `assets/scripts/gj-audio.js`，保留容器自适应、进度联动、静音恢复和ARIA状态。不得仅复制预览标记而漏接共享运行时。
- 业务组件的“文件齐全”不等于“所有子组件已实现”。若 schema 声明 `implementationCoverage`，必须检查其 `gaps`。Video播放列表与独立controller_slider均已有共享基座和运行时入口；独立滑块使用`[data-gj-video-progress]`并加载`gj-video.js`，不得只复制预览标记而漏接交互。不能用相似组件代替缺项并声称命中库。

- 颜色、字体、效果、栅格、断点、圆角等全局规范：读取 `references/design-system-rules.md` 中的相关章节。组件详细规则（用途、属性枚举、组合规则、边界）：读取 `references/components/<name>/rules.md`；design-system-rules.md 里的组件章节现在只是指向对应 rules.md 的重定向，不重复正文。
- 完整统一 Token：从 `references/library-index.json` 的 `aiWorkflow.tokens.unified` 定位，不另行猜测文件名。
- HTML/CSS 原型：按 `references/library-index.json` 的 `outputAssets.styles.loadOrder` 顺序加载工作流 CSS，页面基础组件必须优先使用其共享 `gj-*` 静态组件类。需要人工预览交互增强时，才按 `scripts.previewRuntimes` 登记加载脚本；这些脚本不是生产组件库源码。生成或覆盖业务页面时必须读取 `references/project-asset-delivery.md`：公共 Skill 目录只作为复制源，页面所需 CSS、运行时、Icon、字体和图片按依赖闭包复制到目标项目 `assets/`，最终页面不得继续引用公共 Skill 路径。原型、验证页及 Figma 网页导入用 HTML 在资源归档后必须运行 `node <skill目录>/scripts/embed-icons.cjs <页面.html>`，交付前再运行同命令并加 `--check`；转换会把页面实际依赖的 Icon、图片与兼容运行时写进 HTML，使 CSS mask、伪元素图标、本地图片和内阴影描边能被导入工具识别。若页面还需通过双击、邮件或共享盘以 `file://` 交付，继续读取 `references/local-file-delivery.md` 并完成 Chromium/WebKit 复核，不能把 HTTP 预览成功当作本地交付成功。
- 规范站外壳：仅维护规范网页时读取 `references/tokens/docs-site.tokens.json`；其中 `--docs-*` 禁止用于业务产品页面。
- 业务方接入验收：审计业务团队自己编写、消费本 skill 共享资产的页面（而非本仓库自己生成的规范页/组件预览页）时，读取 `references/business-integration-checklist.md`——里面收录的是已核实的真实翻车模式（如表单标签宽度写死导致溢出、程序化设置组件默认值未走共享事件机制导致视觉不同步），发现新的同类问题时应补充进这份清单，而不是只写进当次审计报告。
- 页面结构与组合：从 `aiWorkflow.core.pagePatterns` 读取文字规则，并从 `aiWorkflow.core.pagePatternMetadata` 读取所选模式的结构化元信息。生成前必须逐项解析十个字段，未知业务信息标记“待确认”，不得留空后自行补造；只在需要人工视觉验收时打开 `humanPreviewSite.entryPoints.pagePatterns` 及对应页面。页面模式不得重新并入组件工作台。
- 图标查找：始终从 `aiWorkflow.icons` 指向的唯一图标索引进入；具体 catalog、manifest、资源根目录和 System 源 SVG 审计关系均由图标子索引维护，`SKILL.md` 不再复制该清单。General 图标的分类与 line/fill 风格以 manifest 和字体映射为准，不根据名称是否包含 `line`、`fill`、`regular`、`filled` 推断。
- 安装包保留字体及普通图标 SVG 合集。`assets/icons/iconfont/icf_*.svg` 是可解析的逻辑路径，生成时仍按 manifest 写原名称及路径，运行 `scripts/embed-icons.cjs` 并用 `--check` 核对。不要因为安装目录没有单个 SVG 就换用其他图标。需要交给外部工具的独立文件可用 `node scripts/lib/general-icons.cjs --extract icf_system_search.svg ./search.svg` 导出到新路径。
- 安装包把系统与通用图标、文件图标、高清玻璃 PNG按类合并。仍按清单写原始相对路径，禁止在业务 HTML 中直接加载 packed-*.js。玻璃图标只取 `glass-manifest.json` 的 `png` 路径，保留透明留白，不使用旧版 PNG 或玻璃 SVG 代替。交付前执行上述内嵌及复查。外部工具需要单个文件时，按需提取，例如 `node scripts/lib/general-icons.cjs --extract assets/icons/glassicon/png/account.png ./account.png`，输出路径须为新文件。不要直接复制整套图标。
- 组件预览：在 `preview/` 查找对应组件页面，仅用于理解和验收。
- 术语与前缀速查：遇到不熟悉的 Token 前缀、状态取值枚举或文件缩写，先查 `GLOSSARY.md`，不在 `SKILL.md` 或各组件 `rules.md` 里重复解释；`GLOSSARY.md` 与正文冲突时以正文为准。
- 待确认项总览：读取 `references/audit-tracker.md`。各组件与 Token/Styles/Icon 的 `audit.md` 保存证据详情，跟踪表是开放项、优先级和状态的唯一汇总入口；处理或关闭审计问题时必须同步两处。禁止整份 Read 该文件；按组件代号或问题 ID（如 `AVT-`、`TBL-`）定点检索命中的行及其上下文，只加载命中条目。
- 组件覆盖度：从 `references/library-index.json#aiWorkflow.core.coverage` 读取可机读看板。它是每次补组件前的检查入口；组件产物变更后运行 `scripts.coverageBuild`，不手工修改其组件行。查询时按目标组件名过滤 `components` 数组中的对应条目（如用 `jq`/脚本检索），不得整份 Read `coverage.json`。
- 生成后一致性验证：从 `references/library-index.json#aiWorkflow.core.generationVerification` 读取 `generation-verification.md`。任何新生成或修改的页面模式、组件预览页或业务原型交付前，都必须按该文件的方法和检查清单核查内容溢出、尺寸准确性、Icon 颜色、间距四类高频问题，不得只凭读代码或肉眼看一次截图判断。

不要一次性读取全部参考文件。只加载当前页面和组件真正需要的部分。

## 组件实现与引用协议

本协议适用于 Button、Input、Selector、Checkbox、Radio、Switch、Tabs、Carousel、Pagination、Table、Dropdown、Cascader、Date/Time Picker、Upload、Modal、Popover、Drawer、Toast、Sidebar 等所有具有属性、状态或交互行为的组件。

### 实现前：建立组件契约

0. 先执行组件查询门禁，不得直接从页面截图开始写 CSS：
   - 先读取 `references/library-index.json` 的 `aiWorkflow.core.coverage`，检查目标组件的 `needs`；再从 `aiWorkflow.components` 进入组件子索引，查询组件类别；
   - 命中后按子索引的 `schemaRegistry.executionOrder[].path` 读取唯一 `schema.json`，再按需读取同目录 `rules.md`（用途、属性枚举、组合规则、边界）、`mapping.json`、`audit.md`、对应组件 Token；人工视觉验收时再根据 `humanPreviewSite.componentPagePattern` 打开预览页。不得再查询或新建扁平组件契约；
   - 高频组件 Button、Text Button、Input、Table、Selector、Dropdown、Checkbox、Radio、Switch 还必须读取 `references/tokens/components/<name>.tokens.json`；其 `stateMatrix` 是本地代码生成的状态值入口，不允许被页面 CSS 或经验值覆盖；
   - `schema.json` 的 `source.status=rules-derived` 表示门禁已有机器契约但 Figma 全量抽取仍待完成；`inventory-only` 只允许识别组件存在并阻止误推断，实施前必须读取 Figma，不得把空属性补成经验值；
   - 页面必须引用或组合全局组件基座中的实现，禁止在页面 CSS、页面脚本或业务组件内复制其结构、尺寸和状态；
   - 只有 inventory、contract、preview 与当前 Figma 组件节点均未查询到对应组件时，才允许基于语义 Token 新建实现，并明确记录“组件库未收录”及查询范围；新增的可复用实现进入全局组件基座，不留在单个页面中。
1. 产出《本页用料清单》，作为写 CSS/代码前的强制中间交付物：逐项列出当前页面实际使用的组件（含 `variant / size / state / icon / disabled / loading` 等属性）、需要引用的图标、以及需要点名到具体色阶的关键颜色；每一项标注库内确切引用——组件对应 `references/components/<name>/schema.json` 的组件名与命中状态，图标对应 `icons/index.json` 命中的图标 key，颜色对应命中的语义 Token 名。查不到确切引用的项标记「⏳待补」并注明已查询范围（inventory/contract/preview/Figma），不得以视觉近似代替枚举，也不得跳过未查到的项直接开始实现。清单里出现「⏳待补」，代表对应查库工作尚未完成，需先补齐查询或明确记录「组件库未收录」，才能进入下一步。
2. 按以下优先级读取依据，前者覆盖后者：
   - 当前业务设计稿中明确使用的 Figma 组件实例；
   - `references/tokens/components/` 中的组件 Token 与状态矩阵；
   - `references/components/` 中对应的 contract、schema 和 mapping；
   - `references/components/<name>/rules.md` 中对应组件规则；
   - `preview/<component>/` 中已经验收的视觉与交互表现。
3. 页面模式和业务样板优先选用已维护组件，并负责组件组合、顺序、间距和场景；不得覆盖所复用组件自身的尺寸、圆角、字体、颜色或状态定义。
4. 现有组件不能覆盖真实业务需求时，允许补充有明确语义的组合或扩展实现，并将可复用部分回收到共享组件层。某组件缺少结构化 contract 或状态值时，必须读取其 Figma 组件节点或标记“待确认”；不得从相似组件、组件名称或单张截图推测。
5. 一级背景卡片默认不使用描边，通过页面背景与 `Background/Container` 的明度差、间距和圆角建立层级，以减少页面束缚感。不得因为“卡片通常有边框”而自动添加 `Border/default`；只有同色背景无法分层、明确的可选择/交互状态，或具体设计稿明确要求时，才允许使用有语义的描边例外。二、三级模块卡片和组件容器仍按各自规则决定是否使用描边。

### 实现中：逐状态映射

- 先为每个交互组件形成状态矩阵，再写 CSS 或代码。至少核对适用的 Default、Hover、Focus-visible、Pressed、Selected/Checked、Indeterminate、Disabled、Loading、Error、Empty 和 Completed。
- 每个状态分别映射 background、text/icon、border、shadow、opacity、cursor 和 motion；未变化的属性也应确认是继承，而非遗漏。
- Disabled 必须先查询组件是否发布了对应 variant/state：已发布时完整使用其 background、text/icon、border、opacity 等定义，不得再叠加通用透明度；只有 Figma 与本地组件契约均未设置 Disabled 的情况下，才允许用“组件最外层 `opacity: 50%` + 禁止交互”作为统一兜底。组合组件只在最外层应用一次，禁止父子透明度叠乘。
- 尺寸必须引用对应 size Token。默认使用组件 contract 声明的默认尺寸；当前 PC 组件通常为 Medium，但不得用这一经验覆盖组件自己的默认值。
- Sidebar 栏宽全量使用组件母版 Token：展开 `--ds-component-sidebar-column-width`（200px）、收起 `--ds-component-sidebar-column-collapsed`（56px）。禁止按视口改成 208/240/288 或收起 64/80。SideBar 页标注表 `layout.sider`（Figma `3987:994`）不是设计真值，不得写入 layout Token 或页面壳。
- 页面壳中的 Sidebar 必须加载唯一共享运行时 `assets/scripts/gj-sidebar.js`：折叠按钮真实切换 200/56 两态并同步可访问属性，禁止只展示无行为的折叠图标或在各页面复制事件脚本。五个页面模式的切换入口统一放在 Sidebar，当前页保持选中；收起后仍保留带完整名称提示的图标入口。
- 同一视觉层级、同一操作组或同一表单行中的交互组件，默认必须使用同一尺寸档位，并保持可见控件高度一致。父级组合应先确定一次尺寸，再传递给其中的 Button、Input、Selector、DatePicker 等组件；不得为填补空间、容纳文字或局部排版方便而混用 Small、Medium、Large。只有组件 contract 明确规定的内嵌尺寸、明确的主次层级差异或具体设计稿实例可以例外，且例外不得造成同一行基线或高度失齐。
- 组件图标优先使用 `currentColor` 继承当前状态文字色；多色业务图标例外必须有明确设计依据。
- 组件基础类只实现一个明确层级或变体；Primary、Secondary、Tertiary 等修饰类必须覆盖各自完整状态，避免通用 `:hover` 或 `:active` 泄漏到其他变体。
- 页面 CSS 只负责布局、宽度、位置和组件之间的间距。禁止通过页面选择器修改 `gj-*` 组件内部的 height、padding、radius、font、color、background、border、shadow 或状态样式。
- 若必须实现设计稿中的实例级例外，使用单独且有语义的 override 类，注明 Figma 节点，并避免修改全局组件基座。
- Tabs 作为具有固定交互高度的组件时，必须区分“组件视觉/点击高度”和“页面布局占位高度”。当横向 Tabs 位于有内边距卡片的左上方、且上方没有标题或其他内容时，使用组件基座提供的卡片顶部布局变体（静态参考为 `gj-tabs-card-top`）压缩布局占位；不得直接缩小 Tab 项的高度、内边距或点击区域，也不得通过减少卡片上内边距补偿。
- 页面中的 Selector 必须引用共享 Selector Trigger，并由 Dropdown 规范提供展开面板；不得把浏览器原生 `<select>` 直接作为可见组件。原生控件可以保留为同步表单值或无脚本降级，但可见层必须覆盖组件库的尺寸、箭头资源、展开、选中、聚焦、禁用、关闭及键盘交互。
- Selector 的空值文案是 Trigger Placeholder，不是 Dropdown Option。空值 `<option>` 可以作为原生表单占位源，但生成可见菜单时必须过滤，且不得参与焦点移动、选中、勾选或选项计数；过滤后仍须使用原生索引映射同步真实值。
- 所有弹出式选择菜单必须直接组合全局 Dropdown 容器与 Dropdown Item（静态参考为 `gj-dropdown / gj-dropdown-item`）。Selector、Cascader、Tree Selector、Date/Time Picker 及其他选择类组件不得创建各自专用的菜单容器、选项尺寸或 Hover/Selected 状态；它们只负责触发器、数据模式和选择逻辑。
- 在表单或查询区中，Cascader 必须以 Selector Trigger 作为可见入口，展开面板必须默认隐藏并以浮层打开。禁止为增加组件覆盖而把 Cascader、Dropdown、Date/Time Panel 或其他弹层常驻在页面流中。选择后应回填触发器；点击外部和 `Escape` 必须关闭并恢复焦点。
- Dropdown 单选模式必须保证唯一 Selected，且只有唯一 Selected 可显示勾选图标；基础图标样式不得覆盖 `hidden`。Focus/Hover/Active descendant 只表示当前位置，禁止与 Selected 共用状态类、背景语义或选中图标。单选更新必须依次清除旧值、设置新值、同步触发器及表单值、发出 Change、关闭并恢复焦点。验收时分别检查鼠标选择、方向键/Home/End、Enter/Space、Esc、Tab、点击外部、外部值同步及重新打开后的焦点恢复。
- 每次更正组件实现前，必须先扫描该组件在页面脚本、共享运行时、内联脚本、旧样式文件和加载入口中的全部实现，识别重复初始化、遗留事件监听、旧状态类与缓存版本引用。修复时删除或迁移旧实现，只保留一个权威运行时；禁止在旧实现仍会执行时叠加第二套修复。完成后必须验证每个组件实例只初始化一次、DOM 只生成一套可见结构、旧脚本不再加载，并通过实际交互确认状态没有被旧 CSS 或旧监听器覆盖。
- 表单栅格必须使用 `minmax(0, 1fr)`，每个 Form Item 和控件容器必须允许收缩（`min-width: 0`）；Input、Selector、Textarea 等同列控件默认占满列宽，不得在初始化时把响应式宽度固化成像素值。同一行控件以控件顶部对齐，Help/Error 文本只能增加该字段自身高度，不得推移相邻控件。可用宽度不足时按已定义断点减少列数，禁止让组件溢出卡片。
- Input 的共享基座为 `gj-field` + `gj-input-wrap`，图标、动作和计数使用 `gj-input-icon / gj-input-action / gj-input-count`；Form 的共享基座为 `gj-form-item` 及其布局、Label、Content、Help、Addon、Actions 修饰类。Form 必须把共享 Input 作为依赖组合，不得在规范页、模式页或业务页用 `.input / .form-item / .btn` 等页面私有类重画同一组件。
- 顶部导航必须组合共享 `gj-navbar` 基座及其 `gj-navbar-actions / gj-navbar-icon-group / gj-navbar-user` 子结构；横向菜单和浮层分别使用 `gj-navbar-menu-*` 与 `gj-navbar-dropdown-*`。禁止在规范页或模式页保留 `.navbar / .menu-item / .dropdown` 等私有复制实现。与完整 Sidebar 同时使用时，Navbar 默认关闭重复的 Logo 和横向 Menu，只保留按需启用的 Search、IconGroup、Avatar 等全局功能；这属于标准 Navbar 的属性组合，不得另画“简化顶部栏”。Navbar Search 必须组合共享 `gj-search-icon` 并引用图标库的 `icf_system_search.svg`，不得只留下输入框或用文本符号代替。
- 表单底部按钮组不得自动生成独立白色卡片、背景色、阴影或 Sticky 操作栏。多卡片表单将透明按钮组放在最后一张填写卡片之后并右对齐；只有一张填写卡片时，将按钮组放入该卡片内部的右下方。按钮组与字段内容保持明确间距，按钮本身继续引用 Button 组件。
- Table 操作列的表头文字、正文单元格及其文字/图标操作组必须统一居中对齐，不得贴左或贴右；文字操作必须使用 Small Text Button，并以 `--ds-component-button-group-gap-medium` 保持8px相邻间距，避免无可见内边距的中文操作文字粘连；16px图标操作使用12px间距，两类规则不得混用。操作列页面样式不得把按钮间距压缩为0。
- 页面中的表格必须优先组合共享 Table 组件，不得在页面 CSS 中重画表头背景、行高、单元格、固定列或排序/筛选图标。Table 默认使用 Medium；只有用户明确要求更紧凑或更疏松，或具体设计稿有依据时，才切换整张表格为 Small 或 Large。表头与所有数据单元格必须使用同一 Table 尺寸变体，禁止表头、普通行、固定列分别混用尺寸。排序与筛选必须调用 Table contract 指定的图标和状态，不得从图标库挑选近似图标代替。
- Table 外框和内部结构线必须分别引用 `Table/border` 与 `Table/divider`；当前 PC 模式两者都解析为 `Primitive/Neutral/N04`（`#EBEEF2`）。禁止在页面层用 `Border/secondary`、硬编码颜色或近似灰色替代。
- 资讯类内容（新闻、资讯、公告、研报列表与头条图片卡）必须组合业务组件 News 的共享基座：列表 `gj-news-list`（项间距 0，需分隔时加 `gj-news-list-divided`）/ `gj-news-item / gj-news-thumb / gj-news-content / gj-news-title / gj-news-summary / gj-news-meta`，大卡 `gj-news-card-grid / gj-news-card`；标题标签复用 `gj-tag`，封面角标复用 `gj-tag-corner`，元信息图标用 `gj-news-meta-icon-author / -date / -view`。筛选或搜索后的结果统计用 `gj-news-stats`（未筛选时不显示）；前置标签与封面角标默认二选一（业务明确为不同标签类型时例外）；无封面（研报、公告等）时不放 `<img>`，由基座显示 Figma 无图片占位封面，不得隐藏封面位或自行替换图片。不得在页面里另写资讯卡片、角标或摘要截断样式；规则见 `references/components/news/rules.md`；资讯 / 研报详情页的卡片结构与间距按同文件「资讯详情页模板」一节组织（页面规则，无组件基座）。
- 视频内容必须组合业务组件 Video 的共享基座：列表卡 `gj-video-grid / gj-video-unit / gj-video-thumb`，播放器 `gj-video-player`（`data-gj-video`）+ `gj-video-controls / gj-video-btn / gj-video-volume / gj-video-progress`；不得在页面里重画控制按钮、进度条或封面标签。规则见 `references/components/video/rules.md`。
- 五个页面模式的根容器使用 `width:100%`、`max-width:1244px`、`margin-inline:auto` 和四边 20px 页面边距，形成最大 1204px 内容区。响应式断点只允许调整栅格列数、模块堆叠、筛选换行和局部滚动，不得改变页面边距或最大宽度。

### 页面生成组件门禁

- 页面 CSS 仅允许页面壳、栅格、区域顺序、组件宽度、定位和组件间距；凡是具有独立 Figma 组件集或出现在组件 inventory 中的元素，都不得用原生 CSS 重画。
- 禁止以“已经使用语义 Token”为由跳过组件库。Token 是组件内部实现依据，也是组件库确实缺失时的兜底，不是组件替代品。
- 原生 HTML 元素可以作为语义、表单提交或无脚本降级层，但可见视觉和交互必须由已查询到的全局组件承担。例如原生 Checkbox、Select、Button 不得仅靠页面 CSS 伪装成组件。
- 模式页扩展组件覆盖时，必须先验证业务语义和默认状态：危险或不可逆操作的二次确认使用 Modal，不得为覆盖 Popover 而替换；弹层、骨架、空状态只在对应业务状态中出现，不得与正常内容同时常驻。
- 组件覆盖数量不是页面质量目标。新增组件前先回答“它是否完成当前业务任务、是否处于正确状态、是否放在正确层级”；仅为展示组件而增加字段、浮层、分割线、状态卡片或重复入口，视为门禁失败。
- 触发器与浮层必须分离：Selector、Cascader、Dropdown、DatePicker、TimePicker 等只在页面流中保留触发器，Panel/Menu 由交互打开并默认隐藏。不得把下拉窗、级联面板或日期时间面板当作常驻内容，也不得用页面 CSS 覆盖 `[hidden]`、`aria-hidden` 或组件关闭状态。
- 页面接入组件时必须同时核对共享样式、权威运行时及其依赖；一个组件实例只能由一套运行时初始化。修复或替换前先删除旧初始化、旧监听、旧状态类和重复 DOM 生成逻辑，禁止在遗留实现上叠加补丁。
- 页面首次渲染只展示正常业务默认态。Loading、Empty、Error、无权限、批量操作栏、确认层等条件态必须互斥且按状态切换；不得为提高覆盖率与正常内容同时出现。
- 优先用留白和卡片层级组织信息。Divider 只表示真实结构边界，不能作为填空或装饰；固定高度、巨大 `min-height`、空白占位和为贴合单张截图设置的 spacer 均不得用来制造版式。
- 生成完成后，逐项扫描页面中的非 `gj-*` 视觉类、`appearance:none`、原生交互控件及页面级 Hover/Focus/Selected 样式，并再次对照 inventory。命中已有组件即视为验收失败，必须替换后才能交付。
- 允许 Token 兜底时，交付说明必须列出：未命中的组件名称、已查询的 inventory/contract/preview/Figma 范围、创建的全局复用类，以及仍待设计系统补录的事项。
- 生成完成后还必须按 `references/generation-verification.md` 的“模式页扩展经验教训”和验证清单，完成默认态、组件来源、单一运行时、内容溢出、尺寸准确性、Icon 与文字同色、间距阶梯、浮层开合与响应式检查（可用 `node scripts/verify-page.mjs` 辅助渲染实测，而不是只读代码或看一次静态截图）；全部通过才算门禁完成。

### 实现后：交互验收

- **日常组件库维护**使用本端[随包基线和增量入口](scripts/ui-acceptance/README.md)，暂停扩展检查维度。在当前 Skill 根目录运行 `node scripts/ui-acceptance/incremental.cjs <受影响的组件ID或端内文件路径...>`，按影响范围复测页面、宿主和原有状态。可先加 `--list` 查看范围。已知输入稳定时加 `--stable` 复用有效的个人实测，存疑时用 `--force`。纯说明修改只检查文档与链接。历史对照不计作本次实测，待核不计通过，不自动替换基线。新生成页面、双页走查及交付仍走下方原流程。

- **统一验收入口**。先按任务选择范围，咨询跳过浏览器，快速预览用 `quick`，修复用 `repair`，交付用 `delivery`，双页走查用 `review`。运行 `node scripts/verify-page.mjs <被测页> --task delivery`，双页改用 `--task review --reference <原型页>`。多状态及增量复验见 [共用验收说明](scripts/ui-acceptance/README.md)。增强入口已调用下列原有页面自动检查，同范围只跑一次，保留未覆盖的专项、交互及人工检查。待确认、未验证与通过分列。

- 对每个组件逐一触发并核对所有适用状态，不得只检查静态 Default 截图。
- 同时检查鼠标、键盘焦点、原生 disabled 行为和必要的 ARIA；交互控件不得只依靠颜色传达状态。
- 检查父子状态联动，例如 Checkbox 全选/反选/Indeterminate、Radio 互斥、Tabs 单一选中、分页边界禁用、表单错误与字段定位、弹层打开/关闭与焦点返回。
- 检查组合状态，例如图标与文字同步变色、Loading 阻止重复提交、Disabled 不触发 Hover/Pressed、选中项变化后批量操作同步启用或禁用。
- 验收时同时比较结构化 Token、组件预览和目标业务页面；三者冲突时停止扩散该实现，记录冲突并按权威优先级处理。

## 全局硬规则

- 公共 Skill 安装目录只允许在生成阶段读取，禁止成为业务页面运行时依赖。不得复制整个 Skill 或完整资源库；只把本页实际引用的文件及其 CSS/运行时静态依赖复制到目标项目根目录 `assets/`，并将 HTML/CSS/JS 改为项目内相对路径。不得使用指回公共 Skill 的绝对路径、`file://` URL 或符号链接。
- 原型、验证页或 Figma 网页导入用 HTML 生成后必须执行 `scripts/embed-icons.cjs`，并在交付前执行 `--check`。导入工具无法可靠读取 CSS mask、伪元素 mask、本地图片和作为 1px 描边使用的 inset box-shadow；兼容运行时只改变载体，不得改变任何视觉、布局或交互。此内嵌交付层默认不写入真实前端生产源码；是否对真实前端代码使用，必须先由用户确认。
- 原型、验证页或 Figma 网页导入用 HTML 交付前必须执行 `scripts/figma-keys.cjs` 并通过 `--check`；报错（Figma 无对应变体、多图标、清单外图标等）不得忽略，须修正或向用户说明该处无法还原为组件实例。
- 优先使用语义 Token；已有语义变量时不直接写 HEX、随意尺寸或近似阴影。
- UI 字体只调用用户本机字体，并固定成对使用：苹方 + SF Pro、微软雅黑 + Arial、思源黑体 + Source Sans Pro；同一页面不得任意混搭。Figma 字体仅作视觉参考。
- GJTypeDisplay 默认仅用于 Metric、Gauge、Progress、Progress Ring 的核心指标；精确Figma组件例外只按 `references/styles/font-policy.json` 的 `confirmedExceptions` 使用（当前为视频播放列表项左侧序号）。表格数据、普通图表标签、日期时间、分页、Badge 和正文仍使用UI字体，不能扩散例外。
- 默认设计基准宽度为 1440px；最低支持视口暂定 1280px，按已有 PC 断点适配。
- 页面结构和内容布局以 4px 倍数为基础，主要间距优先使用 `8 / 12 / 16 / 20 / 24 / 32 / 40 / 48`。
- 页面与组件优先复用现有模式；具体设计稿中的已确认实例可覆盖默认规则。
- 必须考虑 default、hover、focus、pressed、disabled、loading、empty、error 和无权限等与任务相关的状态。
- 不输出不存在的组件名、属性名、导入路径或包名。技术栈未指定时，输出设计中立的结构、HTML/CSS 原型或清晰伪代码，并标注前端映射点。
- Button 内的 Icon 必须使用 `currentColor` 与按钮文字保持同色，并随 default、hover、pressed、disabled、loading 等状态同步变化；不得保留 SVG 资源自身的固定填充色或描边色。HTTP/HTTPS 页面可优先使用外部 SVG CSS mask；`file://` 本地交付必须把 mask 源内嵌为 `data:` URL 或使用内联 SVG，禁止引用外部 SVG mask。前端 SVG 使用 `fill="currentColor"` 或 `stroke="currentColor"`。
- 特殊形状（盾牌、正多边形含六边形、圆形、Logo等）必须保留原始宽高比、角度及对称性，等比缩放适配目标框；禁止为统一尺寸或占幅分别拉伸X/Y。图标中的矩形也必须按目标参考的宽高比适配，不得为统一占幅强行方化。允许短边留白，通过容器留白和平移对齐；前后层、遮罩与裁切路径使用同一等比轮廓。
- 内联 SVG 图表/图形元素禁止使用 `preserveAspectRatio="none"` 等会让内部文字、图标等内容随容器宽高比非等比拉伸变形的缩放方式；`viewBox` 宽高比与实际渲染容器不一致时，使用默认或显式的 `xMidYMid meet`（允许留白），或让 `viewBox` 动态匹配容器实际像素尺寸，不得整体非等比拉伸。

## 默认交付内容

除非用户指定其他格式，交付应包含：

1. 页面目标和核心任务。
2. 所选页面模式与信息层级。
3. 页面区域及组件清单（复用实现前产出的《本页用料清单》，标注库内引用或「⏳待补」）。
4. 关键交互、反馈和边界状态。
5. 使用的语义 Token 和图标资源。
6. 可供前端映射的结构或原型；不虚构真实组件库 API。
7. 尚需产品、设计或前端确认的问题。

用户只要求代码、审查或局部组件时，应聚焦其请求，不强制输出完整文档。

## 自检

- 是否使用了最匹配的页面模式，而不是简单堆叠组件？
- 是否已读取所选模式的十项元信息，并把业务缺失的数据口径或文案要求明确标记为“待确认”？
- 是否优先使用现有语义 Token、组件和图标？
- 是否处理了与任务相关的加载、空、错误、禁用、无权限和长内容状态？
- 是否为页面内每个交互组件读取了对应 contract/Token，并逐项验证其状态矩阵？
- 页面级 CSS 是否只负责组合布局，没有覆盖 `gj-*` 组件的尺寸、圆角、字体、颜色、边框和交互态？
- 是否验证了全选/半选、互斥选择、边界禁用、焦点、弹层关闭等父子或组合交互？
- 首屏是否只显示正常业务默认态，所有 Panel/Menu、Loading、Empty、Error、批量操作栏与确认层都按条件互斥显示？
- 是否为每个组件只加载一套权威运行时，并清除了旧初始化、重复监听、重复 DOM 与覆盖隐藏状态的旧 CSS？
- 页面中的 Divider、固定高度和空白占位是否都有真实结构依据，而不是为了填满页面或贴合单张截图？
- 是否符合 PC 端宽度、层级、对齐、间距和滚动规则？
- 是否按 `references/generation-verification.md` 完成了内容溢出、尺寸、Icon 颜色、间距四类生成后验证，用渲染实测代替了单纯读代码或看一次截图？
- 页面内每一处 图标+文字 组合的颜色是否逐一核对一致，尤其是 Button 的 Icon 是否随 default/hover/pressed/disabled/loading 等状态与文字同步变色？
- 页面内相邻元素间距是否都落在 4px 倍数阶梯（4/8/12/16/20/24/32/40/48）上，同层级重复出现的间距是否保持一致？
- Sidebar 是否误用了标注表 `layout.sider` 或 208/240/288、收起 64/80，而不是母版 200/56？
- 是否把待确认事项与已确认规范明确区分？
- 是否避免虚构前端组件库、API、依赖和设计变量？
- 是否已按 `references/project-asset-delivery.md` 只归档本页依赖，并运行 `scripts/stage-project-assets.mjs --check`，确认页面换目录、换电脑或移除公共 Skill 后仍能加载全部样式、脚本、Icon、字体和图片？
- 原型、验证页或 Figma 网页导入用 HTML 是否已运行 `scripts/embed-icons.cjs`，并以 `--check` 验证内嵌块与当前页面依赖一致？
- 原型、验证页或 Figma 网页导入用 HTML 是否已运行 `scripts/figma-keys.cjs` 并通过 `--check`，可直接匹配的实例带有 `data-figma-key`，组合容器及动态 DOM 的检查边界已说明？
- 若交付方式包含直接双击 HTML，是否已用 Chromium 内核与 WebKit/Safari 直接打开 `file://` 页面验证 Icon、图片、描边、字体、样式和交互，并确认控制台无本地资源加载错误？

## 维护

- Slot 改造仅限同时具有现成共享代码基座和真实 Figma 容器母版的已有组件。先核对两端对应关系；只有映射标记类、页面私有样式或普通布局 Frame 均不算现成组件。不得把页面中的筛选/表单/详情布局擅自提升为新组件，也不得为此新增基座或预览页。已有真实 Slot 的组件只核验，不重复重构；缺少基座/母版的项列为本次不适用。新增容器须由用户另行明确要求。

- 用户提出组件修改意见或规则调整时，必须先落到该组件规范层：`references/components/<name>/rules.md`、`schema.json`（必要时 `mapping.json` / `audit.md` / 组件 Token），再改共享 `gj-*` 基座。禁止只改模式页、预览页或页面私有 CSS。页面模式只记录组合，不保存可复用组件规则。
- 登记或更新组件的 Figma Key 时，按 `references/figma-key-delivery.md`「登记一个组件」维护 `schema.json` 的 `variantSets`（含 `htmlBinding`），Key 一律从 Figma 实读并反向核对；不适合整件替换的母版须维护有证据的 `htmlMapping`，不能为了数量直接套默认 Key。重复槽位按各变体回读 `instanceSlots`，整件内部按各变体回读 `nativeTargets`，不得从默认变体猜其它变体的地址。主映射器与 `scripts/figma-native.cjs` 依赖一起维护；新增整件路径须有内容覆盖的正向测试与超容量/未覆盖内容回退测试。维护后运行 `figma-keys.cjs --coverage --json`、映射测试及 `build-coverage.mjs`；新增母版缺处理策略时应阻断门禁。Figma 组件库改动后需重新发布。Figma 变量增删改后，同步更新 `references/tokens/figma-variable-keys.json`，规则见同一文档「Figma 变量 Key」。
- 修改源 Token 后，运行 `node scripts/build-tokens.mjs` 重新生成统一 JSON 和 CSS。
- 运行 `node scripts/validate-tokens.mjs` 检查 Token、别名和 CSS 变量一致性。
- 不直接手工修改标记为派生产物的文件。
- `preview/*/index.html` 里对共享文件（`gj-b2b-tokens.css`/`gj-b2b-components.css`/`component-docs.css`/`data-table.css`/`font-runtime.js`）的引用一律不带 `?v=` 版本号，全站共用同一份浏览器缓存。不要在修某个组件时顺手给这几个共享文件的引用加专属版本号——历史上曾经这样做（如 `carousel-1`→`carousel-2`），导致同一份共享文件在 40+ 个页面下被切成了几十份互不相认的缓存，浏览器完全无法复用，实测切页会多出几百毫秒到一秒的等待。共享文件内容变更后如需要强制浏览器重新拉取，应统一在 Netlify 缓存策略（`_headers`）层面处理，不要靠改单个页面的引用字符串。
- 仓库配置了本地提交门禁（`scripts/git-hooks/`，`npm run install-hooks` 安装，等价于 `git config core.hooksPath scripts/git-hooks`）：提交前自动检查 JSON/CSS/HTML 结构完整性、`audit.md` 与 `audit-tracker.md` 是否同一提交同步更新、预览页/共享样式改动是否已按 `generation-verification.md` 完成渲染实测（`scripts/verify-page.mjs`），以及三项静态一致性检查——组件覆盖看板是否与实际文件同步（自动跑 `scripts/build-coverage.mjs --check`）、`references/components/` 下是否存在建好了但未在 `inventory.json` 登记的“孤儿组件目录”、组件 `rules.md` 里形如“8px（Radius/Radius-MD）”的标注是否与 `references/tokens/dimensions.json` 里的真实数值一致。命中明确违规会阻断提交；命中历史上已确认的合理例外类型（详见该脚本文件头注释）只提示、不阻断。紧急情况可用 `git commit --no-verify` 跳过，但应在提交信息中注明原因。
- 发版约定（升级自检依赖它）：① 改 `package.json` 的 `version`（唯一版本号来源，不另设 VERSION 文件）；② 用 `python3 scripts/skill-files.py --zip <新ZIP路径>` 生成含合并规范的安装包，无参数只列出包内路径，保留 scripts/ui-acceptance、scripts/ui-baseline.json 和 package-lock.json，排除个人缓存和开发记录。打包为 `gj-b2b-pc-design-skill-v{版本}.zip`，包内顶层目录含 `SKILL.md`、`package.json`、`scripts/check-update.sh`，不要带 `.git`、`node_modules`、`.update-check`；③ 在 GitHub 建 tag 为 `v{版本}` 的 Release、上传该 zip 并设为 Latest，且 zip 内 `package.json` 版本必须与 tag 一致，否则自检会拒绝覆盖；④ 同步更新规范站 `preview/overview`、`preview/guide` 里的下载链接。
