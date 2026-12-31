---
name: gj-b2b-pc-design-system
description: 使用国金 PC 端 B 端设计系统的设计 Token、组件规则、图标资源与页面模式，生成、检查或说明 B 端页面及高保真原型。适用于页面结构设计、组件选择、设计还原和设计交付；不假定或虚构具体前端组件库 API。
---

# 国金 PC 端 B 端设计系统

## 工作流

按授权和交付物选路径，两端独立。设计值、变体、状态与变量以只读 Figma 为准，`references/` 保存已确认依据，`assets/` 供生成使用。示意类和预览页不能证明真实组件库 API、事件、无障碍能力或版本。缺失或冲突列出证据并标“待确认”，不猜测。

| 任务 | 读取和执行范围 | 结束条件 |
| --- | --- | --- |
| 咨询、查值、组件选型 | 只取命中的规则、组件、状态或图标 | 给依据和适用边界。不做页面流程或浏览器验收 |
| 存量修改、局部纠错 | 先读[存量页面改造专项规则](references/design-system-rules.md#存量页面改造专项规则)，保留业务数据与交互，在授权范围内排查并修复同类问题，含隐藏、动态和重复实例。明确限定单例或已核实差异时保留例外 | 复用原画幅和计划，用 `repair` 检查改动、关联状态和应不变项，完成[存量专项验收](references/generation-verification.md#存量页面专项验收) |
| 新建、参考还原、整页重构 | 明确角色、目标、结构、保留项和交付形式。改造已有页面时同时遵守存量规则。选页面模式 → 查组件 → 实现 → 验收 | 快速预览用 `quick`，正式交付用 `delivery` |
| 只读审查、双页走查 | 按检查范围取规则和实际页面。业务方接入另查[专项清单](references/business-integration-checklist.md)。有原型时用 `review --reference <原型页>` 同画幅对照 | 给问题、证据、影响及建议。未经授权不修改，单页不判还原一致 |
| 维护 Skill、组件库或规范站 | 直接进入[维护](#维护) | 按变更范围检查，发布另行处理 |

修复后交付原型或 HTML，将复测项纳入 `delivery`，执行适用的生成、转换和正式验收。局部测试仅覆盖选区。多任务按区域组合，同范围只查一次。

**升级自检**。联网安装版有 Bash 时可运行一次 `bash scripts/check-update.sh`，开发仓库、断网或失败直接继续。更新成功时告知版本并重读新入口和本次所需资料，不重复自检。其他提示简述，无输出静默继续。

## 按需读取

从 [library-index.json](references/library-index.json) 的 aiWorkflow 按需取路径，相对 references/。预览、运行时和派生产物不作设计真值。在 Skill 根用 `node scripts/lib/references.cjs` 加以下参数。

- **页面**。新建或重构用 `--page search-list,object-detail --phase plan` 合并实际模式，按需加 `--use 表单,表格`。核对模式十个必填字段，未知业务口径和文案标待确认。局部只查关联约束。分批读 build、source、delivery、verify。生成前核对适用要求，已读原文不重取，变化重查。组件及专项另查。
- **查询**。`--component button,input` 批查，`--get tokens/stateMatrix/Primary/disabled` 取字段，`--section "Button 层级与状态"` 取规则，`--where Level=Primary --where State=disabled` 筛变体。多解补条件，缺项回查或标待核。原值用 `--options`，全文用 `--full`，指纹复用等见 `--help`。
- **组件**。按 core.coverage 和清单 schemaRegistry 的 path 定位唯一 schema，路径相对 references/components/。先核对覆盖状态、needs、缺口和来源，再取相关属性、约束、映射及规则。疑点按组件或问题 ID 查 audit 与 core.auditTracker。禁止整读覆盖表或跟踪表。术语见 [GLOSSARY.md](GLOSSARY.md)。
- **原文**。同一命令可传多个原路径。无 Node 时按清单查源文件，合并包按原路径标题查 `references/components/<id>/guide.md`（含组件 Token）。异常标原路径。预览按原路径或组件 ID 验收，离线打开 `preview/index.html`。
- **基础规范**。从[设计规则](references/design-system-rules.md#全局硬规则)取涉及的颜色、字体、布局、滚动、反馈和例外。代码按[Token 契约](references/tokens/token-contract.md)查 `tokens.unified` 的目标条目和 CSS 变量。图标从 `aiWorkflow.icons` 进入对应清单，按名称和字体映射取资源，禁止猜风格、用 Emoji、临时字符或 CSS 手绘。独立单色填充图标、插槽、玻璃图标及打包资源按[图标规则](references/icons/USAGE.md#生成与交付)取对应小节。

## 组件实现与引用协议

### 实现前：建立组件契约

1. 按上方顺序查库。`rules-derived` 仍待 Figma 全量核实，`inventory-only` 只证明存在，实施前必须查 Figma。若声明 `implementationCoverage`，检查其 `gaps`。缺契约或状态时核实节点或标待确认。仅 inventory、contract、preview 和当前 Figma 节点均查无结果时才允许用语义 Token 补实现，记录“组件库未收录”、查询范围、全局复用类和待补事项。可复用扩展归共享层。
2. 优先级依次为业务稿已确认实例、组件 Token 与状态矩阵、schema 与 mapping、组件 rules、已验收预览。已工程化组件按 `componentTokenPattern` 查源文件及统一包对应 `component.<name>.tokens` 和 `stateMatrix`。Button、Text Button、Input、Table、Selector、Dropdown、Checkbox、Radio、Switch 必查源 Token。禁止从截图、经验值或页面 CSS 反推。
3. 实现前必须形成《本页用料清单》。整页逐项列组件及 variant、size、state、icon、disabled、loading 等属性、schema 命中状态、图标 key 和具体语义色阶。局部仅列改动及关联依赖。未命中标“⏳待补”和已查范围，补齐或明确未收录后再写代码。
4. 涉及[页面组合规则](references/workflows/component-use.md)中的导航与页签、选择菜单、表单、表格、资讯或音视频时，实施前逐组读取命中小节，含共享运行时和交互验收。

### 实现中：逐状态映射

为每个交互组件先列适用的默认、悬停、键盘焦点、按下、选中、半选、禁用、加载、错误、空和完成态。逐态核对背景、文字和图标、描边、阴影、透明度、光标、动效和继承。各变体独立覆盖，禁用态优先使用已发布定义，不叠加透明度。仅 Figma 与本地契约均无禁用定义时才在最外层用一次 `opacity: 50%` 并禁止交互。

尺寸取组件默认 size Token。同层级、同组、同行默认同档同高，内嵌契约、明确层级差异或已确认实例可例外，保持基线对齐。Button 图标用 `currentColor` 随文字同步变化。

### 页面生成组件门禁

- 复用共享 `gj-*` 基座、依赖和唯一运行时。每次修复先查页面、内联及历史脚本、样式、入口和缓存，移除或迁移旧初始化、监听、状态类及重复 DOM，复核每实例只初始化一次。原生控件只承载语义、提交或降级。禁止用 `.btn`、`.input`、`.form-item`、`.navbar` 等私有类重画。
- 页面只管外层布局、宽度、定位、间距。组件保留自身结构、状态和样式，额外装饰与分栏归业务父层。优先复用现有父层，独立职责才加真实 Frame。逐层验收[容器与实例](references/design-system-rules.md#业务容器与组件实例)的固定、随内容或填充策略、对齐、热区和 Key 归属。已确认实例例外需单独语义类并注明 Figma 节点。
- 默认态只显示真实业务所需内容，加载、空、错误、无权限、批量操作、确认层按条件互斥。触发器与默认隐藏的浮层分离，尊重 `hidden` 和关闭状态。危险操作二次确认用 Modal。不为覆盖数量增加字段、入口或常驻浮层，不用 Divider、巨大最小高度或空占位填版。
- 优先语义 Token，禁止硬编码替代。默认画幅 1440px，最低暂按 1280px。五种模式根容器宽 100%、最大 1244px、居中、四边 20px，内容最大 1204px，断点只调列数、堆叠、换行及局部滚动。间距按 4px 阶梯，同层一致。一级卡片默认无描边，例外按设计规则。
- 本机 UI 字体固定配对苹方与 SF Pro、微软雅黑与 Arial、思源黑体与 Source Sans Pro，禁止混搭。GJTypeDisplay 限 Metric、Gauge、Progress、Progress Ring 核心指标及 [font-policy](references/styles/font-policy.json) 已确认例外。特殊形状、Logo、图表和 SVG 保留比例，不用 `preserveAspectRatio="none"` 拉伸。

## HTML 生成与交付

写 HTML 前按[画幅、变量、文字和实例来源](references/figma-key-delivery.md#生成前的来源与画幅)准备标记。先查真实变体、插槽和覆盖地址，Key 归实际实例，容器按自身职责标来源。逐个保留业务文字和状态，不猜 Key 或图层。按 `outputAssets.styles.loadOrder` 引入共享样式和必要运行时。

1. 生成或覆盖业务页面按[资源归档](references/project-asset-delivery.md)只复制实际依赖到项目 `assets/`，使用项目内相对路径，在目标项目根目录运行 `node <Skill目录>/scripts/stage-project-assets.mjs <页面> --write`，再将 `--write` 换为 `--check` 核验独立性。
2. 原型、验证页和网页导入 HTML 按[交付协议](references/figma-key-delivery.md#生成页面时每次交付必做)冻结各动态目标态，依次运行 `node scripts/embed-icons.cjs <页面.html> --design-width=<实际宽度>`、`node scripts/figma-keys.cjs <页面.html>`，两者均以原参数加 `--check` 复核。按[整件适用边界](references/figma-key-delivery.md#整件绑定的适用边界)核对容量、重复槽位和源节点。优先整件，无法完整覆盖才记录组合原因和子件，内部部件不重复实例化。用 `--coverage --summary` 区分整件与策略覆盖，按需用 `--json` 查明细，错误不得忽略。真实生产代码启用转换须用户确认。
3. 双击、邮件或共享盘交付另按[本地文件要求](references/local-file-delivery.md)实测 Chromium 和 WebKit/Safari 的 `file://` 加载、显示及交互。

### 实现后：交互验收

按[生成验收](references/generation-verification.md)执行适用清单，包含模式页扩展经验和专项。运行 `node scripts/verify-page.mjs <被测页> --task <任务>`，多状态按[共用计划](scripts/ui-acceptance/README.md#一份双页计划示例)显式声明、触发并证明。同范围不重复，保留人工及专项核对。需定位异常时加 `--summary`，按[序号](scripts/ui-acceptance/README.md#按场景查结果)查详情。

逐项扫描非 `gj-*` 视觉类、原生交互控件、`appearance:none` 和页面状态覆盖，命中已有组件则退回整改。对照 Token、预览与业务页，冲突时停止沿用争议实现，按来源优先级核实。逐组件触发所有适用状态，禁止仅凭颜色传达状态。实际渲染检查溢出、尺寸、图标同色、间距、响应式、长内容、浮层和焦点返回，验证鼠标、键盘、禁用、ARIA、父子联动与组合状态。固定区占位、业务文案、变量和样式须分别核对，浏览器实测、插件提取、Figma 回读分列。未验证和待确认不得计为通过。

## 默认交付内容

整页给出目标、模式与层级、区域和用料清单、交互与边界状态、Token 与图标、前端映射结构或原型、验收结果和待确认项。未指定技术栈可用中立结构、HTML/CSS 原型或伪代码。只要代码、审查或局部组件时按请求聚焦输出。

## 维护

仅维护任务读[维护流程](references/workflows/maintenance.md)。从源码修正规则和共享层，按影响范围增量验收，保留原基线和待核项。业务页修改不自动更改 Skill。
