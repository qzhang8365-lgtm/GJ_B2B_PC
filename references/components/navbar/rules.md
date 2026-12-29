# Navbar 顶部导航栏

> 从 `references/design-system-rules.md` 拆分（2026-09-08）。跨组件的颜色/字体/布局/圆角等基础规范见该文件“基础规范”章节。

#### 用途与结构

- Navbar 位于页面顶部，承载全局搜索、消息通知、用户入口、登录或退出等跨页面通用能力。
- 平台型产品可以在 Navbar 中部使用横向 Menu 作为页面主导航，但不能与完整 Sidebar 重复承载同一信息层级。
- Navbar 的功能区从左至右按需包含：Logo、公告、横向菜单、弹性留白、搜索、通知图标、用户入口、退出按钮。
- 功能均为按需启用，不要求同时出现；优先保持信息密度和主要操作的清晰度。

#### Navbar 属性枚举

- `style`：`White / Background`，根据页面层级选择；Background 可降低顶部视觉权重。
- `Menu`：`false / true`。
- `Avatar`、`Bulletin`、`IconGroup`、`LogButton`、`SearchBox`：布尔属性，按产品需要组合。
- Figma 默认值：`style=White`、`Menu=false`、`Avatar=true`、`Bulletin=false`、`IconGroup=true`、`LogButton=false`、`SearchBox=true`。业务实例可以按需覆盖，但不得把覆盖值误写为组件默认值。
- Logo 为可选；顶部已显示系统或平台 Logo 时，Sidebar 不重复展示同一 Logo。

#### 尺寸与布局

- Navbar 默认高度 60px，上下内边距 12px，左右内边距 16px。
- 功能组横向间距 20px，图标按钮间距 12px。
- Search Box：必须复用 Medium 档 `gj-search`，高度 32px、圆角 6px，并从图标库引入 `icf_system_search.svg`；Navbar 内布局宽度参考 200px，不得再自绘 `.search-box` 或省略搜索图标。宽度不足时由 Navbar 布局收起搜索，而不是改搜索框尺寸档。
- Avatar：32×32px，圆形。
- 操作图标 20px；Menu Item 图标 16px。
- 各功能分区应平均和弹性分配可用空间，不把所有内容紧凑堆在中间。

#### Menu Item

- 状态：`default / active`；可选 `collapseIcon=true / false`。
- 高度 36px，横向内边距 12px，圆角 8px。
- 默认箭头向下；打开下级菜单时切换为展开方向。
- Active 表达当前横向导航项，使用 `Background/Hover_2` 轻量背景；文字保持 `Text/Primary`，字重由 Regular 400 提升为 Semibold 600。不得改成蓝色文字。
- 带下级入口的 Menu Item 通过箭头打开 Menu Dropdown；点击其他 Menu 或用户区域时，已打开浮层关闭。

#### Menu Dropdown

- Figma 独立组件参考宽度 320px，圆角 12px、内边距 16px、标题与列表间距 8px；使用 `shadow-center`（阴影具体数值仍需人工核对 Effect Style）。
- Dropdown Item 高度 40px，横向内边距 8px，圆角 8px。
- 可带标题或不带标题；是否显示标题由菜单内容结构决定。
- Dropdown Item 默认无 Hover 背景，只有鼠标移动到具体项时显示 `Background/Hover_2`；同一列表中 Hover 状态互斥。
- 下拉浮层不预先让第一项保持 Hover，也不把 Hover 当作 Selected。
- 点击菜单项、点击浮层外部或切换到其他浮层时应关闭；是否保留选中态由目标页面导航规则决定。

#### 组合与响应式

> 以下为本地生成与适配策略，不是 Figma variant 属性；不得反向写成组件默认值。

- 同一产品内 Navbar 高度、对齐和核心入口位置保持稳定，不随普通页面切换改变。
- Navbar 是否使用普通、Sticky 或 Fixed 定位由具体页面与产品框架决定；同一产品内选定后保持一致。
- 搜索、消息、用户入口是较高优先级能力；公告、Logo、退出按钮和横向菜单按场景添加。
- 宽度不足时建议依次收起公告、搜索和横向菜单；通知与用户入口保持可访问。
- 公告内容或用户名称过长时应限制单行宽度并省略，不得挤压通知和用户操作区。
- 横向 Menu 建议不超过 6 项，6 项是数量上限而非任何宽度下的显示保证。
- 实际可见菜单数由扣除 Logo、搜索、通知和用户区后的剩余宽度决定；优先压缩或收起公告、将搜索降级为图标入口，再处理菜单溢出。
- 只有少量低优先级菜单溢出时，可收入“更多”Dropdown；若多项长期溢出、信息层级复杂或菜单总数超过 6 项，应改用 Sidebar。
- 主导航菜单不使用横向滚动，也不通过过度压缩间距或截断到无法识别来强行容纳。

#### Figma Menu_group 菜单项 Slot

- 只在已有 `Menu_group` 四个数量变体内使用同一真实 `Items` Slot。原 3（Default）/4/5/6 项示例、Key、变体轴及菜单项原 ID 保留；Logo、搜索、右侧操作和整条导航结构不改。属性与逐变体 Slot 地址以 `schema.json` 为权威入口。
- Slot 横向 HUG、纵向 HUG、gap=0、padding=0；Menu_item 继续按文案/图标自适应宽度，不等宽拉伸。新增项不自动 FILL。保留 default/active、图标覆盖、collapseicon 与原组件 Token。
- 实例可在完整 Navbar 内进入嵌套 Menu_group 的 Items Slot 增删条目，不要求拆开顶栏或解除实例。自定义 Slot 内容在四种 count 变体切换后保留；`resetSlot()` 清除该 Slot 的自定义内容，恢复当前变体默认项。
- 生成映射中 3/4/5/6 项仍选对应原变体，其它数量使用原 Default 变体加真实 Slot；count 表示历史默认预设，不再是容量上限。`countMap.default` 仅供已明确配置默认回退的本组件使用，不能将未知轴值静默合法化。
- `kind=slot / source.selector=@self` 指当前 `gj-navbar-menu` 根内部 HTML。导入器清空默认项，再按 DOM 顺序放入各自带 Key 的 Menu_item；菜单组外壳不能被重复放入 Slot。
- 完整 Navbar 内的 Menu_group 映射显式启用 `forwardSlotContent`，将嵌套 Slot 的扫描区域传到父级，防止完整顶栏吞掉内部条目的独立 Key、文案和状态。未启用的其它组件不改变原处理方式。
- 空 Slot 只是编辑结构，不能替代业务导航空态；Figma 空插槽的占位宽度不得作为网页布局真值。条目数可变不代表无限横向空间，仍须遵守既有 Navbar 可用宽度和页面规则，不缩小控件、挤走搜索/操作或另建布局。两侧弹性留白按原自动布局自然调整。
- 真实网页的点击、浮层开合、响应式及跨文件/HTML 导入还原仍需各自验收；本次源文件 Slot 改造不改变现有基座、运行时和规范页，也不代表已发布组件库。

#### 父层属性与 Slot 的兼容限制（右侧操作组、Menu_dropdown）

- 原右侧操作组依赖 Navbar 父层 searchbox/icongroup/Avatar/logbutton 布尔属性，当前保留原 Frame 8 与现有映射，不登记 Actions Slot。2026-12-11 实测：直接转换使默认隐藏的退出按钮丢失 visible 引用；Figma 拒绝给 Slot 子层重绑组件属性，已完整撤回。不得保留同名失效开关冒充兼容。
- 独立 Menu_dropdown 保留标题外壳和原 Frame 25 的四行、Title、Menu1–Menu4 与 Icon 属性。当前不登记 Rows Slot；超出原安全容量仍保留真实组合，不截断。
- Menu_dropdown 刚转 Slot、尚未编辑时，默认图像和原属性均可正常，不能据此通过验收。实测首次新增行后，原四行也变成 Slot 自由内容副本，失去父层 Menu1–Menu4/ Icon 引用：面板数值改变但文字和图标不更新。resetSlot 只会暂时恢复默认行及其引用，下一次自由编辑仍会失效。
- 若业务必须保留这些父层属性，不得直接用 Slot 替换对应容器。是否迁移属性 API 属于后续设计决策，本次没有迁移、删除或伪装旧属性，也没有新增子组件来规避限制。
- 此限制针对引用父层属性的内容。已验收的 Menu_group、Audio List 等主要组合自带属性的子组件实例，不据此回退或重构。Slot 验收必须覆盖默认、首次增删后的旧属性更新、重置及真实既有实例，不能只检查默认截图或属性面板值。

## 独立扩展 Slot（2026-12-24）

Menu_dropdown 开启「显示下拉扩展」后在「下拉菜单扩展区」追加自定义行。Title、Menu1–4 和 Icon 仍控制原内容。Navbar 开启「显示右侧扩展」后在「右侧扩展区」追加操作，四种 style × Menu 共用内容。原有布尔开关只控制原图层，Menu_group 的 Items 保持独立。 开关默认关闭。移除最后一项后关闭相应开关，避免空槽占位。仅登记 Figma 源地址，HTML 仍执行原绑定与组合回退。
