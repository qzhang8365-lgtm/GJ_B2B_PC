# PC Skill 维护

本页的命令和代码路径相对 Skill 根目录。在源码工作区维护原文件，安装包中的合并文档由打包器生成。纯说明修改检查内容、链接及涉及的依赖。仅改业务实例时不据此修改共享规范。

## 增量验收

- **日常组件库维护**使用本端[随包基线和增量入口](../../scripts/ui-acceptance/README.md)，暂停扩展检查维度。在当前 Skill 根目录运行 `node scripts/ui-acceptance/incremental.cjs --summary <受影响的组件ID或端内文件路径...>`，按影响范围复测页面、宿主和原有状态。可先加 `--list` 查看范围。已知输入稳定时加 `--stable` 复用有效的个人实测，存疑时用 `--force`。纯说明修改只检查文档与链接。历史对照不计作本次实测，待核不计通过，不自动替换基线。新生成页面、双页走查及交付仍走[入口](../../SKILL.md)的交付和验收流程。

## 规范、组件与共享层

在源仓库先改规范、复测并构建，按变更清单核对独立安装和插件内副本的版本与内容。不要用安装版覆盖源目录。

- Slot 改造仅限同时具有现成共享代码基座和真实 Figma 容器母版的已有组件。先核对两端对应关系；只有映射标记类、页面私有样式或普通布局 Frame 均不算现成组件。不得把页面中的筛选/表单/详情布局擅自提升为新组件，也不得为此新增基座或预览页。已有真实 Slot 的组件只核验，不重复重构；缺少基座/母版的项列为本次不适用。新增容器须由用户另行明确要求。

- 用户提出组件修改意见或规则调整时，必须先落到该组件规范层：`references/components/<name>/rules.md`、`schema.json`（必要时 `mapping.json` / `audit.md` / 组件 Token），再改共享 `gj-*` 基座。禁止只改模式页、预览页或页面私有 CSS。页面模式只记录组合，不保存可复用组件规则。
- 登记或更新组件的 Figma Key 时，按 `references/figma-key-delivery.md`「登记一个组件」维护 `schema.json` 的 `variantSets`（含 `htmlBinding`），Key 一律从 Figma 实读并反向核对；不适合整件替换的母版须维护有证据的 `htmlMapping`，不能为了数量直接套默认 Key。重复槽位按各变体回读 `instanceSlots`，整件内部按各变体回读 `nativeTargets`，不得从默认变体猜其它变体的地址。主映射器与 `scripts/figma-native.cjs` 依赖一起维护；新增整件路径须有内容覆盖的正向测试与超容量/未覆盖内容回退测试。维护后运行 `figma-keys.cjs --coverage --json`、映射测试及 `build-coverage.mjs`；新增母版缺处理策略时应阻断门禁。Figma 组件库改动后需重新发布。Figma 变量增删改后，同步更新 `references/tokens/figma-variable-keys.json`，规则见同一文档「Figma 变量 Key」。

- 规范站外壳：仅维护规范网页时读取 `references/tokens/docs-site.tokens.json`；其中 `--docs-*` 禁止用于业务产品页面。

- 待确认项总览：读取 `references/audit-tracker.md`。各组件与 Token/Styles/Icon 的 `audit.md` 保存证据详情，跟踪表是开放项、优先级和状态的唯一汇总入口；处理或关闭审计问题时必须同步两处。禁止整份 Read 该文件；按组件代号或问题 ID（如 `AVT-`、`TBL-`）定点检索命中的行及其上下文，只加载命中条目。
- 组件覆盖度：从 `references/library-index.json#aiWorkflow.core.coverage` 读取可机读看板。它是每次补组件前的检查入口；组件产物变更后运行 `scripts.coverageBuild`，不手工修改其组件行。查询时按目标组件名过滤 `components` 数组中的对应条目（如用 `jq`/脚本检索），不得整份 Read `coverage.json`。

## 构建与检查

- 修改源 Token 后，运行 `node scripts/build-tokens.mjs` 重新生成统一 JSON 和 CSS。
- 运行 `node scripts/validate-tokens.mjs` 检查 Token、别名和 CSS 变量一致性。
- 不直接手工修改标记为派生产物的文件。
- `preview/*/index.html` 里对共享文件（`gj-b2b-tokens.css`/`gj-b2b-components.css`/`component-docs.css`/`data-table.css`/`font-runtime.js`）的引用一律不带 `?v=` 版本号，全站共用同一份浏览器缓存。不要在修某个组件时顺手给这几个共享文件的引用加专属版本号——历史上曾经这样做（如 `carousel-1`→`carousel-2`），导致同一份共享文件在 40+ 个页面下被切成了几十份互不相认的缓存，浏览器完全无法复用，实测切页会多出几百毫秒到一秒的等待。共享文件内容变更后如需要强制浏览器重新拉取，应统一在 Netlify 缓存策略（`_headers`）层面处理，不要靠改单个页面的引用字符串。
- 仓库配置了本地提交门禁（`scripts/git-hooks/`，`npm run install-hooks` 安装，等价于 `git config core.hooksPath scripts/git-hooks`）：提交前自动检查 JSON/CSS/HTML 结构完整性、`audit.md` 与 `audit-tracker.md` 是否同一提交同步更新、预览页/共享样式改动是否已按 `generation-verification.md` 完成渲染实测（`scripts/verify-page.mjs`），以及三项静态一致性检查——组件覆盖看板是否与实际文件同步（自动跑 `scripts/build-coverage.mjs --check`）、`references/components/` 下是否存在建好了但未在 `inventory.json` 登记的“孤儿组件目录”、组件 `rules.md` 里形如“8px（Radius/Radius-MD）”的标注是否与 `references/tokens/dimensions.json` 里的真实数值一致。命中明确违规会阻断提交；命中历史上已确认的合理例外类型（详见该脚本文件头注释）只提示、不阻断。紧急情况可用 `git commit --no-verify` 跳过，但应在提交信息中注明原因。

## 版本与发布

机制：本地版本 = 根目录 `package.json` 的 `version`；版本源 = GitHub Releases 的 latest（与规范站「下载 Skill」按钮同源）。落后则下载对应 zip、校验包内版本号一致后整目录替换，旧版备份到 `~/.cache/gj-b2b-pc-design-skill/`，并保留用户已安装的 `node_modules`。带 `.git` 的目录（维护方开发仓库）不会被覆盖。

- 发版约定（升级自检依赖它）：① 改 `package.json` 的 `version`（唯一版本号来源，不另设 VERSION 文件）；② 用 `python3 scripts/skill-files.py --zip <新ZIP路径>` 生成含合并规范的安装包，无参数只列出包内路径，保留 scripts/ui-acceptance、scripts/ui-baseline.json 和 package-lock.json，排除个人缓存和开发记录。打包为 `gj-b2b-pc-design-skill-v{版本}.zip`，包内顶层目录含 `SKILL.md`、`package.json`、`scripts/check-update.sh`，不要带 `.git`、`node_modules`、`.update-check`；③ 在 GitHub 建 tag 为 `v{版本}` 的 Release、上传该 zip 并设为 Latest，且 zip 内 `package.json` 版本必须与 tag 一致，否则自检会拒绝覆盖；④ 同步更新规范站 `preview/overview`、`preview/guide` 里的下载链接。

## 离线预览

若存在 `preview/pages.js`，直接打开 `preview/index.html` 进行离线预览，使用导航切换页面。组件清单中的 `preview/…/index.html` 是逻辑路径。增量验收继续使用原页面路径或组件 ID，按单页及实际资源判定影响范围。可用 `node scripts/lib/references.cjs preview/button/index.html` 读取原页面。图片与辅助图标按原路径生成，需要单独文件时用 `node scripts/lib/general-icons.cjs --extract <原路径> <新文件路径>` 按需提取。业务页面使用原有资源归档和内嵌流程，不复制预览合集。开发测试用例在源码工作区运行。

## 组件查询回归

`node scripts/lib/references.cjs --help` 查看查询参数。源码与安装版共用读取器，派生结果只供定位。完整组件资料用 `--component button --full`，审计原文按逻辑路径另查。按单一变体选 Key 前核对命中数、组件集、属性、业务条件和待核项。零命中时不能用默认态替代。

变更读取器、清单或变体结构后运行 `node --test scripts/tests/component-query.test.cjs`。两端各自可离线运行。同步核对另一端同名查询脚本与用例，检查源码和精简包返回值一致。
