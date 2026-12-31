# PC 页面组合规则

先按 [组件实现与引用协议](../../SKILL.md#组件实现与引用协议)查本端契约和状态。只读命中组件的小节，命中多组时合并依赖。下文路径相对 Skill 根目录。

## 导航与页签

- Sidebar 栏宽全量使用组件母版 Token：展开 `--ds-component-sidebar-column-width`（200px）、收起 `--ds-component-sidebar-column-collapsed`（56px）。禁止按视口改成 208/240/288 或收起 64/80。SideBar 页标注表 `layout.sider`（Figma `3987:994`）不是设计真值，不得写入 layout Token 或页面壳。
- 页面壳中的 Sidebar 必须加载唯一共享运行时 `assets/scripts/gj-sidebar.js`：折叠按钮真实切换 200/56 两态并同步可访问属性，禁止只展示无行为的折叠图标或在各页面复制事件脚本。五个页面模式的切换入口统一放在 Sidebar，当前页保持选中；收起后仍保留带完整名称提示的图标入口。

- 顶部导航必须组合共享 `gj-navbar` 基座及其 `gj-navbar-actions / gj-navbar-icon-group / gj-navbar-user` 子结构；横向菜单和浮层分别使用 `gj-navbar-menu-*` 与 `gj-navbar-dropdown-*`。禁止在规范页或模式页保留 `.navbar / .menu-item / .dropdown` 等私有复制实现。与完整 Sidebar 同时使用时，Navbar 默认关闭重复的 Logo 和横向 Menu，只保留按需启用的 Search、IconGroup、Avatar 等全局功能；这属于标准 Navbar 的属性组合，不得另画“简化顶部栏”。Navbar Search 必须组合共享 `gj-search-icon` 并引用图标库的 `icf_system_search.svg`，不得只留下输入框或用文本符号代替。

- Tabs 作为具有固定交互高度的组件时，必须区分“组件视觉/点击高度”和“页面布局占位高度”。当横向 Tabs 位于有内边距卡片的左上方、且上方没有标题或其他内容时，使用组件基座提供的卡片顶部布局变体（静态参考为 `gj-tabs-card-top`）压缩布局占位；不得直接缩小 Tab 项的高度、内边距或点击区域，也不得通过减少卡片上内边距补偿。

## 选择菜单

- 页面中的 Selector 必须引用共享 Selector Trigger，并由 Dropdown 规范提供展开面板；不得把浏览器原生 `<select>` 直接作为可见组件。原生控件可以保留为同步表单值或无脚本降级，但可见层必须覆盖组件库的尺寸、箭头资源、展开、选中、聚焦、禁用、关闭及键盘交互。
- Selector 的空值文案是 Trigger Placeholder，不是 Dropdown Option。空值 `<option>` 可以作为原生表单占位源，但生成可见菜单时必须过滤，且不得参与焦点移动、选中、勾选或选项计数；过滤后仍须使用原生索引映射同步真实值。
- 所有弹出式选择菜单必须直接组合全局 Dropdown 容器与 Dropdown Item（静态参考为 `gj-dropdown / gj-dropdown-item`）。Selector、Cascader、Tree Selector、Date/Time Picker 及其他选择类组件不得创建各自专用的菜单容器、选项尺寸或 Hover/Selected 状态；它们只负责触发器、数据模式和选择逻辑。
- 在表单或查询区中，Cascader 必须以 Selector Trigger 作为可见入口，展开面板必须默认隐藏并以浮层打开。禁止为增加组件覆盖而把 Cascader、Dropdown、Date/Time Panel 或其他弹层常驻在页面流中。选择后应回填触发器；点击外部和 `Escape` 必须关闭并恢复焦点。
- Dropdown 单选模式必须保证唯一 Selected，且只有唯一 Selected 可显示勾选图标；基础图标样式不得覆盖 `hidden`。Focus/Hover/Active descendant 只表示当前位置，禁止与 Selected 共用状态类、背景语义或选中图标。单选更新必须依次清除旧值、设置新值、同步触发器及表单值、发出 Change、关闭并恢复焦点。验收时分别检查鼠标选择、方向键/Home/End、Enter/Space、Esc、Tab、点击外部、外部值同步及重新打开后的焦点恢复。

## 表单

- 表单栅格必须使用 `minmax(0, 1fr)`，每个 Form Item 和控件容器必须允许收缩（`min-width: 0`）；Input、Selector、Textarea 等同列控件默认占满列宽，不得在初始化时把响应式宽度固化成像素值。同一行控件以控件顶部对齐，Help/Error 文本只能增加该字段自身高度，不得推移相邻控件。可用宽度不足时按已定义断点减少列数，禁止让组件溢出卡片。
- Input 的共享基座为 `gj-field` + `gj-input-wrap`，图标、动作和计数使用 `gj-input-icon / gj-input-action / gj-input-count`；Form 的共享基座为 `gj-form-item` 及其布局、Label、Content、Help、Addon、Actions 修饰类。Form 必须把共享 Input 作为依赖组合，不得在规范页、模式页或业务页用 `.input / .form-item / .btn` 等页面私有类重画同一组件。

- 表单底部按钮组不得自动生成独立白色卡片、背景色、阴影或 Sticky 操作栏。多卡片表单将透明按钮组放在最后一张填写卡片之后并右对齐；只有一张填写卡片时，将按钮组放入该卡片内部的右下方。按钮组与字段内容保持明确间距，按钮本身继续引用 Button 组件。

## 表格

- Table 操作列的表头文字、正文单元格及其文字/图标操作组必须统一居中对齐，不得贴左或贴右；文字操作必须使用 Small Text Button，并以 `--ds-component-button-group-gap-medium` 保持8px相邻间距，避免无可见内边距的中文操作文字粘连；16px图标操作使用12px间距，两类规则不得混用。操作列页面样式不得把按钮间距压缩为0。
- 页面中的表格必须优先组合共享 Table 组件，不得在页面 CSS 中重画表头背景、行高、单元格、固定列或排序/筛选图标。Table 默认使用 Medium；只有用户明确要求更紧凑或更疏松，或具体设计稿有依据时，才切换整张表格为 Small 或 Large。表头与所有数据单元格必须使用同一 Table 尺寸变体，禁止表头、普通行、固定列分别混用尺寸。排序与筛选必须调用 Table contract 指定的图标和状态，不得从图标库挑选近似图标代替。
- Table 外框和内部结构线必须分别引用 `Table/border` 与 `Table/divider`；当前 PC 模式两者都解析为 `Primitive/Neutral/N04`（`#EBEEF2`）。禁止在页面层用 `Border/secondary`、硬编码颜色或近似灰色替代。

## 资讯

- 资讯类内容（新闻、资讯、公告、研报列表与头条图片卡）必须组合业务组件 News 的共享基座：列表 `gj-news-list`（项间距 0，需分隔时加 `gj-news-list-divided`）/ `gj-news-item / gj-news-thumb / gj-news-content / gj-news-title / gj-news-summary / gj-news-meta`，大卡 `gj-news-card-grid / gj-news-card`；标题标签复用 `gj-tag`，封面角标复用 `gj-tag-corner`，元信息图标用 `gj-news-meta-icon-author / -date / -view`。筛选或搜索后的结果统计用 `gj-news-stats`（未筛选时不显示）；前置标签与封面角标默认二选一（业务明确为不同标签类型时例外）；无封面（研报、公告等）时不放 `<img>`，由基座显示 Figma 无图片占位封面，不得隐藏封面位或自行替换图片。不得在页面里另写资讯卡片、角标或摘要截断样式；规则见 `references/components/news/rules.md`；资讯 / 研报详情页的卡片结构与间距按同文件「资讯详情页模板」一节组织（页面规则，无组件基座）。

## 音频与视频

- 音频播放与录音列表：先读业务组件 `references/components/audio/schema.json` 和 `rules.md`；Mini/Full 复用 `.gj-audio-*` 基座并加载 `assets/scripts/gj-audio.js`，保留容器自适应、进度联动、静音恢复和ARIA状态。不得仅复制预览标记而漏接共享运行时。
- 业务组件的“文件齐全”不等于“所有子组件已实现”。若 schema 声明 `implementationCoverage`，必须检查其 `gaps`。Video播放列表与独立controller_slider均已有共享基座和运行时入口；独立滑块使用`[data-gj-video-progress]`并加载`gj-video.js`，不得只复制预览标记而漏接交互。不能用相似组件代替缺项并声称命中库。

- 视频内容必须组合业务组件 Video 的共享基座：列表卡 `gj-video-grid / gj-video-unit / gj-video-thumb`，播放器 `gj-video-player`（`data-gj-video`）+ `gj-video-controls / gj-video-btn / gj-video-volume / gj-video-progress`；不得在页面里重画控制按钮、进度条或封面标签。规则见 `references/components/video/rules.md`。
