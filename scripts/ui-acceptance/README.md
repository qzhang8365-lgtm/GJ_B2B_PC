# PC 与移动端共用 UI 验收引擎

两端独立安装，使用相同的验收引擎。每端用自己的 Playwright、组件目录、共享 CSS、Token 和原有页面检查。共用代码负责采集、配对、判定、历史和报告。以下命令在对应 Skill 根目录运行，项目文件相对启动目录解析。沿用各端现有 Playwright 和 Chromium 安装。

## 在单独安装的一端开始

在本端 Skill 根目录用 `npm ci --include=dev` 准备锁定的 Playwright 依赖，用 `npx playwright install chromium` 准备 Chromium。每端都含以下三层，无需下载另一个 Skill 或开发仓库。

| 层 | 存放内容 | 升级时的处理 |
| --- | --- | --- |
| 共用引擎 | scripts/ui-acceptance 和本端适配器 | 随安装包替换。规则、运行环境或输入发生变化会触发重测 |
| 官方基线 | scripts/ui-baseline.json 内的来源版本、运行 ID、场景状态、组件宿主、相对依赖路径及内容指纹 | 使用随包提供的已核准对照。保留待核，个人运行不自动改写 |
| 个人记录 | 用户缓存目录内的报告、截图、快照与历史索引 | 独立于安装目录。只能复用通过且证据有效的本机稳定样本 |

```sh
# 检查本端随包清单、依赖指纹和目录完整性，不启动浏览器
node scripts/ui-acceptance/incremental.cjs --check
# 列出组件及其已知宿主，或只测改动的预览页
node scripts/ui-acceptance/incremental.cjs --list tag
node scripts/ui-acceptance/incremental.cjs preview/table/index.html
# 确认输入稳定后允许复用，强制重新测量并刷新该稳定样本可再加 --force
node scripts/ui-acceptance/incremental.cjs --stable tag
```

日常修改传入本端组件 ID 或相对文件路径，可同时传多个。依据实测依赖、页面目录、组件及其宿主合并选区，不读取 Git。新增调用方和未触发分支要显式补充。共享文件影响不清时传文件路径，可能覆盖整端。无匹配直接报错。--check 会列出依赖指纹差异、目录缺口和新增或缺失状态，存在差异返回 2。基线版本仅用于追溯，升级本身不代表验收内容变化。校验清单不能替代实际浏览器验收。

选中的内置场景以 repair 运行，保留既有 quick 的宽度、滚动设置、状态及触发证据。默认实测。稳定模式首次仍会实测，后续按条件复用。增量结果在缓存根下的 incremental/<端>/<运行 ID>/，查看 report.html 与 baseline-comparison.json。before 来自官方基线，now 来自本次执行，mode 区分实测与个人复用。未运行项不计本次通过。原通过项转待核、同为待核但问题变化时要查看明细。基线摘要不包含维护者的截图、机器路径、原始业务报告或个人缓存。PC 的 Avatar 字母排版和 Chart 动态绘制继续单独跟踪。

## 按场景查结果

正式判定、退出码、截图及完整报告始终由原流程生成。增强入口默认打印计数和目录。需要定位异常时给 `--task` 或 `--plan` 命令加 `--summary`。日常增量验收用 `node scripts/ui-acceptance/incremental.cjs --summary tag`，省去逐条打印一致的通过场景。去掉该选项恢复原输出。不要为切换显示方式重测。

```sh
node scripts/ui-acceptance/report.cjs <运行目录>
node scripts/ui-acceptance/report.cjs <运行目录> --case 0,2
```

离线查询只读已保存的报告，退出码只说明读取是否成功。用 `exceptions[].case` 定位原报告中从 0 开始的场景序号。按需读取对应场景的完整问题、数据和截图路径，路径相对运行目录。静态失败看 `report.json` 的 checks，缺测看 gaps 及增量对照的 missing、catalogGaps。按实际任务复核所有待核、未验证、未完成、变化或待复测项。摘要中的计数、宽度、区域与状态只描述已申报范围，不能据此推断交叉组合已全部覆盖。提交报告仍按本端的模板与手工检查要求。

## 一次选择任务，一次采集

| 任务 | 使用范围 |
| --- | --- |
| consult | 只答规范问题，无需执行命令，显式选择也不启动浏览器 |
| quick | 快速看指定页面和宽度，默认态，跳过主动遍历滚动区 |
| repair | 保留原计划、页面 ID、状态和画幅，补受影响的父子和相邻区域。原任务有滚动时保留 scroll。仅改局部时可用 scope，结论只覆盖选区，原有页面检查仍检查所在文档 |
| delivery | 正式自检，滚动加载，按端默认宽度与任务必测状态运行，追加业务断点 |
| review | 同画幅双页走查，另需原型。与 delivery 共用采集，增加还原对照 |
| release | 维护者显式选择才执行本端目录扫描和既有静态及专项脚本。不会发布、打包、更新版本或认可新基线。还需核验适用状态、历史缺口与已有发布清单 |

```sh
# PC，与原命令共用溢出、重叠、间距和图标检查
node scripts/verify-page.mjs ./page.html --task delivery
node scripts/verify-page.mjs ./test.html --reference ./design.html --task review --widths 1440,1280

# 移动端，保留容器、组件契约和本地选择器检查
node scripts/verify-page.cjs ./page.html --task delivery --container h5 --generated
node scripts/verify-page.cjs ./test.html --reference ./design.html --task review --widths 375,420,320,768

# 两端通用的等价入口，每次任选一个入口
node scripts/accept-ui.cjs --catalog
node scripts/accept-ui.cjs --library --task quick --only tag
node scripts/accept-ui.cjs --plan plan.json --stable
node scripts/accept-ui.cjs --plan plan.json --task repair --stable
node scripts/accept-ui.cjs --plan plan.json --force
```

旧命令不带 --task、--reference、--plan、--catalog、--library 时保留原输出。增强模式直接调用原检查函数，无需再执行同范围的旧命令。保留各端生成验收文档里的结构、交互和专项门禁。移动端 --generated 仅用于新生成的本地 H5。PC 默认 file，移动端默认本地 HTTP，按实际入口使用 --http 或 --file。外部应用用测试环境 URL，未经授权不执行写入操作。

## 一份双页计划示例

将选择器、页面及必测状态换成实际值。单页去掉 reference 并改为 delivery。复验沿用计划，只覆盖 task。批量时用 pages 数组，每项写独立 id、test 和可选 reference，其他选项从顶层继承。

```json
{
  "project": "report",
  "id": "detail",
  "task": "review",
  "test": "./test.html",
  "reference": "./design.html",
  "scroll": true,
  "map": {
    "card": {"test": "#panel", "reference": "#card"},
    "tab": "[data-testid='summary']"
  },
  "expected": {"card": {"paddingLeft": "12px"}},
  "states": [
    {"name": "hover", "steps": [{"op": "hover", "selector": "[data-testid='summary']"}], "proof": "[data-testid='summary']:hover"},
    {"name": "unselected", "steps": [{"op": "click", "selector": "#other-tab"}], "proof": "[data-testid='summary'][aria-selected='false']"}
  ],
  "requiredStates": ["hover", "unselected"],
  "mask": [".customer-name"]
}
```

- 先列出任务适用的状态。默认态自动加入。每个额外状态独立打开页面，可用 hover、focus、scroll、click 和 press（方向键、Tab、Escape）。两页步骤不同时在状态里分别写 test 和 reference 数组、testProof 和 referenceProof。proof 必须能唯一证明目标状态并在采集时可见。缺少步骤且不能证明状态、定位失败或画幅不一致都保留未验证。未申报状态不计覆盖，也不会自动点击所有控件。
- 全页扫描可见 DOM，包含未登记区域。先按 map、data-ui-id、data-testid、id，再按层级和角色匹配。不同结构用显式映射，范围可用 testScope / referenceScope，独立内嵌画幅可用 testFrame / referenceFrame。浮层位于选区外时另列或扩为全页。业务文案和同构列表数量本身不判缺陷，布局溢出仍检查。自动配对有歧义要核实。
- 规范值来自端侧规则、组件 CSS 参照渲染和已接入的 Token。expected 对指定对象明确补充或覆盖约束，仅填任务确认值，采用浏览器计算值格式。样式命中不证明变体和语义 Token 来源正确。对动态高度、覆盖样式与预览外壳逐条复核。
- 记录 CSS px、字号字重、数字设置、字体栈、顶层及可访问同源内嵌文本的实际用字、伪元素、边框内外边距和对齐线索。首行文字顶部只辅助定位基线问题。无法取得字形证据的内嵌文档、Canvas 内部绘制、封闭组件、虚拟长列表和未触发的交互需另核。单页缺少原型时不能下还原一致结论。

## 校准规则与证据边界

- **组件约束优先**。保留原生标签、层级、不可见的状态控件、兄弟顺序和共享 CSS 使用的变体属性。只将组件白名单内的尺寸参数带入约束计算，不从页面复制整段样式。固定尺寸照常查差值，最小间距查下限，自适应区域按宽高关系或布局方式检查。容器单位及等比换算仅允许 1/64 CSS px 的浏览器布局舍入，固定值未放宽。双页原型差异另判。
- **区分宿主、业务与演示**。运行目录扫描时仅对登记预览适用样例规则。PC 的宿主取证单列在 hostedComponents，Chart 本地绘图和 Modal 内的 Mask 不能证明完整母版或状态覆盖。移动端 Tooltip 另加打开态并检查可见证据。预期坏图、图标码位和窄样片单独留痕，其他加载失败、未命中目标仍列未验证。预览控制区覆盖规则及真实业务区偏差分别显示。
- **按结论处理**。先看 HTML 的失败项归并，再展开场景查看截图和证据。报告中 fail 表示违反某条约束，review 表示仍需核实，unverified 表示缺证，info 表示已归因的诊断。JSON 保留定位、数值、原始样片或宿主信息，原生归因还可查看快照 native.checks 和 native.findings。页面有失败也要检查独立的未验证项。规则变更导致旧告警消失时不自动记为已修复。

## 增量与证据

默认实测。仅对依赖可枚举且数据稳定的本地页面加 --stable。用 dependencies 数组补充外部规则、夹具或字体文件，环境标记可写 environment。远程页、带 storageState 的登录态、外部动态资源、上次失败或待复核、证据缺失或损坏时重新采集。操作系统字体、外部数据或未登记的依赖可能变化时加 --force。正式强制实测项始终重跑。

按端、项目、页面、输入侧、角色、画幅、状态和选区隔离。Skill 内置资源按相对路径与内容识别，外部项目保留自身路径。检查引擎、运行环境、操作、文件依赖和证据摘要。仅 expected 改动可用原测量重判，组件或共享样式变更保守地重测关联页面。当前粒度为页面侧 × 画幅 × 状态，尚未细分到单条 Token。复用保留原始 runId。每次追加独立报告，latest.json 仅供检索，保留来源目录才能查看旧截图。

个人缓存根默认是 `~/.cache/gj-b2b-ui-acceptance`。设置了绝对路径 XDG_CACHE_HOME 时使用其下的 gj-b2b-ui-acceptance，也可用环境变量 GJ_UI_CACHE_DIR 指定私有目录。普通报告位于 <缓存根>/<端>/<runId>/，原验收入口仍可用 --out 或 --shots 显式指定目录，跨版本保留时请选安装目录以外的路径。旧版安装目录中的 .ui-acceptance 不自动导入，旧规则或旧机器的通过项不会直接记作本机通过。缓存被清理后下次重新测量。

report.html 展示对比截图与标记，report.json 列出规范和还原两层、差值、证据路径、覆盖与各场景 changes。仅同一定位及属性被再次验证后才自动列为已修复，无法对应时列为待复测。P1 为自动判定差异，P2 为提示或待核，核心业务阻断需人工确认并升级。优先级不代替验收状态。

退出码 1 表示有失败，2 表示未完成或有目录缺口，运行异常也可返回非零。0 仍可能有 review，需逐项核对。统计区分测量次数与场景结果。命中组件不代表变体齐全。截图默认保存在本机，mask 只遮挡截图上的匹配元素。报告可能含路径、选择器和控制台信息，使用脱敏测试数据，不提交登录信息或证据目录。

## 复核判据

原生文本框有值或占位符时，优先取 Chromium 实际绘制的字形，必要时补查浏览器内部编辑节点。无文字的滑杆不参与字体判断。缺少字形证据不能证明字体正确。

预览页的结构说明、明确反例、专用热区和滚动容器按对应上下文核对。业务页面不继承展示样本的例外。窄画幅越界保留待核，必要时在更宽外窗复测。圆形碰撞需核对真实半径，滚动需验证内容可达与位置恢复。移动端普通勾选标签与表格勾选区分别按组件规则检查。模态声明与焦点行为分开验收。

重测时按页面、宽度、状态和原始问题定位核对。修复一个属性后，同场景的其他待核项仍保留。规则变更后用 --force 对照旧清单，避免通过忽略整个页面或组件消除告警。

## 维护

以下是双仓库维护操作，独立安装用户无需执行。独立引擎以 PC 工作区 scripts/ui-acceptance 为唯一维护源，移动端带同内容副本，可独立运行。端侧差异写入各自 scripts/accept-ui.cjs、scripts/lib/ui-constraints.cjs 与已有页面检查。同步只覆盖共用代码与文档，端侧 scripts/ui-baseline.json 分开管理。改动共用模块后从 PC 根目录运行以下命令，检查两端入口与增量结果。

```sh
mobile="../国金B端设计skill（移动端）"
node scripts/sync-ui-acceptance.cjs "$mobile"
node scripts/sync-ui-acceptance.cjs "$mobile" --check
node --test scripts/ui-acceptance/acceptance.test.cjs scripts/tests/acceptance-pc.test.cjs "$mobile/scripts/ui-acceptance/acceptance.test.cjs" "$mobile/scripts/tests/acceptance-mobile.test.cjs"
```

