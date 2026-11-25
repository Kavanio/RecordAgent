# agent-frontend 工程契约

本文件是 `agent-frontend/` 的目录级工作契约，在根 `AGENTS.md` 之下生效，只补充前端局部规则，不削弱根契约的任何要求。修改本目录内任何文件前必须先读根 `AGENTS.md` 与本文件。

## 一、验证入口（唯一）

前端只有三个验证命令，其他一律不得新增具名分片脚本。

```bash
pnpm lint    # oxlint 静态检查
pnpm test    # node --test，自动发现 src 下所有 *.test.mjs
pnpm build   # tsc -b && vite build，类型检查与生产构建
```

- `pnpm test` 是**唯一**测试入口。历史遗留的 `test:tasks`、`test:models`、`test:finance`、`test:sidebar`、`test:loading` 已删除，禁止恢复；它们曾导致 32 个测试文件里 20 个从未被执行。
- 只跑单个文件时显式传路径：`pnpm test src/components/chat/ChatWorkspace.test.mjs`。
- 新增测试文件必须命名为 `*.test.mjs`，并放在被测源码同目录；放在别处会脱离自动发现。
- 任何改动提交前必须三个命令全绿；无法执行时必须说明原因与未验证范围。

## 二、测试写法

- 所有测试统一通过 `src/testing/harness.mjs` 引导，它负责 jsdom 环境、Vite 模块加载、React 挂载与 fetch 桩。
- **禁止**在测试里手写 `new JSDOM(...)`、`createServer(...)`、`createRoot(...)` 引导样板。存量尚未迁移的测试在被修改时必须顺带迁移，不得复制原样板继续新增。
- 被测源码一律用 `loadModule('/src/...')` 加载，走与生产一致的 Vite 模块图（别名 `@/`、无扩展名导入、TS/JSX 转换）。**禁止**用 `import './foo.ts'` 直接让 Node 解析源码——Node 的 ESM 解析器不认无扩展名导入，会误报模块缺失。
- 被测模块持有模块级可变状态（偏好缓存、单例注册表等）时，必须 `resetModules()` 后重新 `loadModule`，保证用例与执行顺序无关。
- 组件测试必须挂载真实组件并断言用户可见行为（文案、角色、`aria-*`、交互结果）。只测抽出来的纯函数不算覆盖该组件。
- 测试不得访问真实网络、真实用户数据或真实文件系统；请求一律经 `useFetchStub()` 与 `deferred()` 控制。
- `src/testing/` 目录不得改名为 `src/test/`：Node 会把 `test/` 目录下所有文件当作测试执行。

## 三、文件规模与职责

- 单个 `.ts` / `.tsx` 文件不得超过 **400 行**。超限必须按职责拆分：状态逻辑进 hook，纯计算进 `features/` 的纯函数模块，视图碎片进同目录子组件。
- 页面组件只做数据编排与布局；可复用视图进 `components/`；跨页面状态进 `context/`；HTTP/SSE/Tauri 适配进 `services/`；领域类型进 `types/`；领域纯逻辑进 `features/`。
- 禁止新增 `utils/`、`helpers/`、`common` 之类无明确领域的杂物目录。`components/common/` 只放与业务域解耦的基础组件，`components/ui/` 只放底层复合控件（树、高亮代码块、模型选择器），业务组件不得塞进 `ui/`。
- 已超限的存量文件（`App.tsx`、`ChatWorkspace.tsx`、`ModelSettingsPage.tsx`、`ChatTopBarInformation.tsx`、`Sidebar.tsx`、`ui/ai-model-select.tsx`）列为待拆分债务：改动这些文件时只允许继续减行，不得再增加行数。

## 四、样式与组件契约

- 组件样式使用与组件同目录同名的 CSS Modules；仅一次性动态数值可用内联样式。
- `components/ui/ai-model-select.tsx` 是仅存的 Tailwind 写法，不得再向其他组件扩散 Tailwind 类名。
- 新增、修改、重构、移动或废弃公共 UI 组件时，必须同步更新根目录 `UI COMPONENTS.md` 的表格条目；该文件是唯一权威清单。

## 五、本地数据边界

- 长期偏好统一走 `services/desktopPreferences.ts`，权威来源是 `~/.butvan-agent/desktop/`，WebView `localStorage` 只是同步缓存与浏览器开发兜底。禁止绕过该入口直接读写 `localStorage` 作为持久化。
- 后端地址一律经 `services/api.ts` 获取，禁止在组件内硬编码地址或端口。
- 经历记忆 UI 位于 `components/memory/`，从个人上下文设置进入；HTTP 集中于 `experienceMemoryService` 并继承 apiFetch 的 Agent 代次。用途授权和独立开关分开提交，未接入时关闭远端操作；来源详情按需读取，纠正明确标注仅本地。刷新恢复原管理任务，不自动发送删除核对；未知／失败不得显示完整远端删除成功，版本冲突提示刷新，失败重试复用同一请求内容的 requestId。清理文案统一经 `features/memory/cleanupPresentation.ts`：旧后端无 `cleanupProgress` 时保守回退；原文、直接事实、父任务和非空已知子清单全部有清理记录时，只显示“已完成已知内容清理，完整擦除未核实”，并明确是上次记录、召回仍暂停。此时按钮改为仅 GET 的“刷新清理进度”，不反复发送无新增证据的删除核对。

## 六、Agent 重置交互

- `components/reset/AgentResetBoundary` 在应用树挂载前读取后端屏障，处理中卸载旧树，代次变化后重新挂载，丢弃旧会话、审批与图片草稿；长期桌面偏好仍归原持久化模块。
- 状态查询失败时继续保护应用树，但保留手动重查及独立的原生后端连接设置入口；复用 `BackendConnectionSettings` 的保存与确认重启流程，不热切换当前后端。查询恢复不得中断正在编辑的连接草稿；浏览器环境提供开发后端排查指引。
- 重置请求集中在 `services/agentResetService.ts`；确认绑定预览时的实际后端，重复提交复用 requestId。状态带单调 revision，忽略迟到旧状态；个人 HTTP 写入通过统一 apiFetch 携带已确认的 Agent 代次。
- 设置页使用独立危险操作分组和确认文字；失败、等待旧写入者或正常重启时展示后端权威状态，不显示成功。仅本机 sidecar 提供原生正常重启按钮；开发或远程后端展示对应的手工正常重启说明。

### Hindsight 记忆库配置

- 个人上下文显示并配置 Bank ID；GET/PUT `/agent/memory/trial-connection` 增加 `bankId`。空串使用持久化空间对应的 `ra-<spaceId>`，缺省字段保留原配置，默认库 ID 原样保存须归一化为空串以保持旧指纹。自定义 ID 限 1—128 个英文字母、数字、下划线或连字符，保存于受保护连接文件并绑定接收方指纹；保存、召回、状态查询、删除统一使用同一目标。已有未 VERIFIED 的旧接收方目标时拒绝切换，不迁移或删除旧记忆，不解除暂停；连接检查不证明库存在或库权限已通过。前端遇到不返回 bankId 的旧后端只显示升级提示，禁止编辑库字段。

## 状态模块与生活复盘入口

- 主侧栏“状态”一级功能入口（`components/review/status/LifeStatusPage`），与日历、财务、资料、记录、任务并列，采用“关于我的仪表盘”布局（不再堆叠 `SettingsGroup/SettingsRow`），按「今天 / 认知 / 足迹」三分段展示（分段选择通过 `desktopPreferences` 持久化），顶部展示授权、陪伴、待审核画像建议与经历来源数量状态胶囊。模型设置侧栏“生活复盘”直接渲染 `components/review/LifeReviewSettings`，专注范围与模型配置、主动提醒信号及用途授权，并提供前往“状态”模块的快捷入口；生活复盘 HTTP 统一经 `services/lifeReviewApi`。保存设置不授予权限，有未保存变更时不得授权或生成。
- 统计复盘不再作为设置页签，改名为“报告邮件 AI 点评”，由 `components/review/ReportReviewSettings` 嵌入自动任务设置（`TaskSettings`）。它不自已定时：只有报告类任务开启邮件并成功生成后，才会轮到它在 `AutomationService` 里排队并向邮件追加正文。后端 `/agent/reviews` 接口与数据结构不变，不得因前端换位置而修改授权、冻结副本或清除语义。点评正文在任务执行历史（`TaskHistoryDrawer` 的“生成内容”）里看，不再单独提供统计复盘历史页。
- 个人目标维护位于“状态”模块「今天」分段的 `components/review/status/GoalBoard`，支持最多 3 个进行中目标的新增、编辑、归档与恢复；因为生活复盘的 `GOALS` 来源与主动候选都引用它，后端使用同一组 `/agent/reviews/goals` 接口，不得另建目标表或让模型静默写入。
- 版本卡片展示原始时区、归属日、覆盖截止点、来源与各渠道状态；打开历史只读，补充单独创建版本。飞书 UNKNOWN 仅显示人工核对说明，不提供自动或隐式重发。
- 作息是用户明确提供的有期限候选；未回复不生成负反馈。前端不按本机日期推断后端时区的复盘归属日。在「今天」通过 24 小时互动节律柱状图叠加忙碌时段显示，点选整点并确认后提交。

- 复盘设置首页（`LifeReviewSettings`）只承担两件事：一行设置摘要（来源、模型、回看、上限、呈现方式）配“配置复盘”，一行授权状态配“核对并授权”或“撤销授权”。禁止把启用开关、来源勾选、模型选择、时区、回看天数、每日上限、主动呈现或飞书投递平铺回首页。配置、授权确认、作息、目标与补充表单按需打开 `components/review/ReviewFormModal`，统一字号、字段边界及响应式宽度；取消配置恢复已保存快照，保存失败保留编辑内容，保存成功不自动重授权。

- 复盘历史、主动记录及建议的空状态统一使用 `components/review/ReviewEmptyState`，由组件提供卡片内留白和文字层级，不在 SettingsGroup 内直接放单行提示压缩卡片。

- 「足迹」分段左侧按归属日聚合复盘并点击在单层右侧抽屉（`ReviewDayDrawer`）切换版本及“复盘正文 / 参考记录 / 版本信息”视角，右侧合并问候、提醒与候选时间线支持类型筛选与行内反馈。「今天」中的单卡仍按需通过公共 Drawer 打开参考记录与版本信息，参考记录按来源分类并说明有限快照范围，版本摘要使用中文，内部编号及原始覆盖说明仅在默认收起的技术排查详情展示；时间按版本原时区解析并兼容 Java 区域后缀，无效日期使用中文兜底；失败明确显示未生成，发送入口仅向成功且有正文的版本开放。

- 今日复盘按归属日、版本倒序展示，今天尚无版本时明确标注最近一天的记录；历史卡片统一称“这一天的回顾”。“准备今天”复用当天已有版本，“更新今天的复盘”必须经确认后调用已有 prepare 接口创建新版本，保留旧副本并提示可能占用模型额度。邮箱最近一次检查结果使用后端 `mailStatus`，兼容旧后端缺少该字段。

## 部署脚本工作台

- 主侧栏“脚本”一级功能入口（`components/script/ServerScriptPage`）对齐 `TaskPage` 的纯白居中 920px 极简单栏与 `TopBar` / `TopBarAction` 规范，所有请求集中于 `services/serverScriptApi.ts`，支持部署端服务器胶囊分段切换、无边框平铺脚本列表（空态纯白留白不使用虚线框）、一键运行/停止，以及按需滑出的浅色等宽极简日志抽屉（复用公共 `Drawer` `minimal` 变体）通过 `ReadableStream` SSE 实时展示完整输出日志、历史运行回溯（兼容手动与 Agent 对话触发记录）与一键「分析报错 / AI 分析」跳转对话排查。
- 对话气泡中的 `ToolGroupBlock` 与 `ScriptRunCard` 在 `script_run` / `script_run_trusted` 运行与历史回放时以专属极简终端卡片呈现，实时自动展开滚动并剥离附加给模型的内部诊断引导段，其他工具维持原有默认折叠行为。
