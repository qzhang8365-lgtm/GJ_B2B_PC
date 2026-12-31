# 图标使用与维护

## 生成与交付

路径相对 Skill 根目录。先查 [index.json](index.json) 对应的 manifest，按登记分类、字体映射和实际资源选择。区分固定语义的独立填充图标与跟随父组件状态的图标插槽。

- Button 内的 Icon 必须使用 `currentColor` 与按钮文字保持同色，并随 default、hover、pressed、disabled、loading 等状态同步变化；不得保留 SVG 资源自身的固定填充色或描边色。HTTP/HTTPS 页面可优先使用外部 SVG CSS mask；`file://` 本地交付必须把 mask 源内嵌为 `data:` URL 或使用内联 SVG，禁止引用外部 SVG mask。前端 SVG 使用 `fill="currentColor"` 或 `stroke="currentColor"`。

### 单色填充图标生成规则

新生成 HTML 的独立单色通用填充图标默认使用下列空 span。先查本端 manifest 中的 fill 记录、组件 Key 和字体映射，按实际语义选颜色，沿用本页尺寸单位。加载本端 Token CSS。

```html
<span class="gj-fill-icon" data-gj-fill="icf_file_document-2-fill" data-gj-ink="--ds-text-blue" data-gj-size="20px" aria-hidden="true"></span>
```

运行 `scripts/embed-icons.cjs` 后检查生成的真实字形、内嵌字体调色板、color 变量及本端 Key，再按原流程验收。修改图标时从空 span 重新生成。不要在同一节点叠加 mask、SVG、伪元素字形或旧的内嵌转换类。图标按钮的可访问名称放在按钮上。动态页面冻结后再执行交付脚本。
仅用于固定语义的独立单色图标。状态跟随父级的按钮插槽、线性、多色、玻璃、业务特制图标和无对应字体的资源沿用原协议。调色板使用生成时的本端颜色值，切换主题需重新生成并核对。图标提取通过不代表 Figma 实际绑定通过。

### 安装包与单文件提取

- 安装包保留字体及普通图标 SVG 合集。`assets/icons/iconfont/icf_*.svg` 是可解析的逻辑路径，生成时仍按 manifest 写原名称及路径，运行 `scripts/embed-icons.cjs` 并用 `--check` 核对。不要因为安装目录没有单个 SVG 就换用其他图标。需要交给外部工具的独立文件可用 `node scripts/lib/general-icons.cjs --extract icf_system_search.svg ./search.svg` 导出到新路径。
- 安装包把系统与通用图标、文件图标、高清玻璃 PNG按类合并。仍按清单写原始相对路径，禁止在业务 HTML 中直接加载 packed-*.js。玻璃图标只取 `glass-manifest.json` 的 `png` 路径，保留透明留白，不使用旧版 PNG 或玻璃 SVG 代替。交付前执行上述内嵌及复查。外部工具需要单个文件时，按需提取，例如 `node scripts/lib/general-icons.cjs --extract assets/icons/glassicon/png/account.png ./account.png`，输出路径须为新文件。不要直接复制整套图标。

## 资源维护与来源

始终从 [唯一图标入口](index.json) 选择资源类型，再读取对应manifest。普通图标的名称、分类、风格和文件以manifest为准；字体class、Unicode、codepoint以对应line/fill命名空间映射为准，禁止按名称后缀或扁平码表推断。兼容别名只用于解析旧调用，不重复计数。

预览网格使用真实iconfont；详情使用同名SVG，复制与下载取最新SVG原文，PNG由详情图导出。当前382枚均有有效字体字形；新版loading已不需要旧版SVG降级。

System旧SVG目录仅为派生审计镜像，不能作为选图的另一个入口。保留delete-fill F080兼容资源，其 Figma 来源已确认为节点 `5396:3700`。ICO-006、ICO-007、ICO-008 均已关闭，证据见system-audit.md。

维护移动端时运行 `python3 scripts/sync-icon-resources.py`、`python3 scripts/build-preview-data.py`，再用 `--check` 检查产物；需要同步PC副本时给前一个脚本传 `--root <PC目录>`。已有原型的内嵌块由各端embed-icons脚本重新生成。资源更新须同步字体二进制URL、CSS、catalog、源码缓存与Icon页引用版本，避免只更新文件而网页命中旧缓存。不得改写既有码位、class或别名。

## PC 与移动端共用图标 Key

PC 与移动端的基础 SVG 共用 General Icons 的 Figma 母版。以移动端源仓库 General manifest 中的 `source.figmaFileKey`、`source.nodeId` 和 `icons[].figma` 为 Key 登记源。PC 源仓库按规范图标名同步这些字段，先核对线型或填充类型及 SVG，再核对两端 Key 一致。发布或安装时各端随包提供本端清单。

HTML 继续使用规范名和 SVG。回写独立图标、或将新原型明确指定的图标写入组件插槽时，通过共享 Key 获取图标实例。回写父组件的默认图标时沿用该母版的原有嵌套引用。保留已有 Figma 实例的覆盖时，以实例实际引用为准。

单个母版的节点和 Key 分别记录在 `icons[].figma.nodeId` 与 `icons[].figma.componentKey`。`figma.name` 记录不同于 SVG 规范名的 Figma 原名。`matchedBy` 保留名称清理、SVG 核对或相邻线性母版配对的依据。
