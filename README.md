<div align="center">
  <img src="agent-frontend/src-tauri/icons/icon.png" width="88" alt="RecordAgent Icon" />
  <h1>RecordAgent</h1>
  <p>
    <strong>Local-first desktop AI agent workbench with batch human-in-the-loop (HITL) approval for risky tool calls.</strong><br />
    本地优先、高风险工具调用受控批量审批（HITL）的桌面 Agent 工作台
  </p>
  <p>
    <a href="#多端一键下载--direct-downloads"><strong>Download Installers / 一键下载</strong></a>
    ·
    <a href="#english-overview--quick-start">English Quick Start</a>
    ·
    <a href="#快速开始">中文快速开始</a>
    ·
    <a href="#界面与跨端实机预览">Screenshots / 界面预览</a>
    ·
    <a href="#架构与设计取舍">架构与安全边界</a>
    ·
    <a href="CHANGELOG.md">Changelog</a>
  </p>
  <p>
    <sub>React 19 · Tauri 2 · Spring Boot 3.4 · AgentScope Java 2.0 · SwiftUI · SQLite</sub>
  </p>
</div>

<p align="center">
  <img src="docs/assets/workbench-overview.png" width="960" alt="RecordAgent desktop workbench: permission mode, Jev tool router, multi-model switcher, and unified personal context" />
  <br />
  <sub>
    <strong>Desktop Workbench</strong> — Permission mode (<code>请求批准</code>), lazy capability router (<code>Jev</code>), multi-vendor model switcher, Feishu read-only history, and local daily context in one window.<br />
    桌面端主窗口：左侧整合工作区与飞书/桌面会话，中部汇聚今日待办、收支、资料与学习上下文，底部悬浮胶囊常驻「请求批准」权限模式、Jev 路由与多模型切换。
  </sub>
</p>

> **Status / 当前状态（`v0.7.2`，见 [`VERSION`](VERSION) 与 [`CHANGELOG.md`](CHANGELOG.md)）**：项目仍在快速迭代，适合本地日常自用、二次开发与 Agent 架构交流，**暂不宣称为完成的通用生产级平台**。  
> *Actively evolving personal workbench — built for local daily use, tinkering, and architectural exploration, not pitched as a finished enterprise agent platform.*

---

## 多端一键下载 / Direct Downloads

点击下方对应平台的安装包直链即可**直接下载最新正式版**（桌面端安装包均已内嵌 Spring Boot sidecar 与 `jlink` 最小 JRE，**无需本机安装 Java**）：

| 平台 / Platform | 适用架构与环境 | 一键直链（点击即下载） | 说明 |
| --- | --- | --- | --- |
| **macOS (Apple Silicon)** | M1 / M2 / M3 / M4 (`arm64`) | [**RecordAgent-macos-arm64.dmg**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-macos-arm64.dmg) | 拖入 `Applications` 即可运行 |
| **macOS (Intel)** | Intel Mac (`x86_64`) | [**RecordAgent-macos-x64.dmg**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-macos-x64.dmg) | 拖入 `Applications` 即可运行 |
| **Windows (安装向导)** | Windows 10 / 11 64 位（推荐） | [**RecordAgent-windows-x64-setup.exe**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-windows-x64-setup.exe) | NSIS 一键安装程序，含原生后端启动器 |
| **Windows (MSI 包)** | Windows 10 / 11 64 位 | [**RecordAgent-windows-x64.msi**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-windows-x64.msi) | 标准 Windows Installer 安装包 |
| **Linux (Debian / Ubuntu)** | `x86_64` / `amd64` (`.deb`) | [**RecordAgent-linux-amd64.deb**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-linux-amd64.deb) | 安装至 `/opt/RecordAgent` 并注册桌面入口 |
| **Linux (AppImage)** | `x86_64` / `amd64` 通用发行版 | [**RecordAgent-linux-amd64.AppImage**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-linux-amd64.AppImage) | `chmod +x` 赋予执行权限后直接启动 |
| **独立服务端后端 JAR** | Windows / Linux 自托管服务端 | [**butvan-backend.jar**](https://minio.server.butvan.top/recordagent/backend/butvan-backend.jar) | 需 Java 21；Windows 配合 [`deployment/windows/`](agent-backend/deployment/windows/) 四个 BAT 一键启停更新 |
| **iOS 原生客户端** | iPhone（iOS 17+，SwiftUI） | [**Xcode 源码签名安装**](RecordAgent%20APP/IOS%20APP/RecordAgent/) | 直连桌面端或上述自托管后端（Bearer Token 鉴权） |

> 校验与历史版本：[**SHA256SUMS.txt**](https://github.com/Kavanio/RecordAgent/releases/latest/download/SHA256SUMS.txt) · [**全部历史版本（GitHub Releases）**](https://github.com/Kavanio/RecordAgent/releases)

---

## English Overview & Quick Start

**RecordAgent** is a single-user, local-first desktop AI agent workbench built with **React 19 + Tauri 2** on the desktop and **Spring Boot 3.4 + AgentScope Java 2.0** under the hood.

Instead of giving an LLM unrestricted shell access or dumping your entire workspace into every prompt, RecordAgent focuses on **permission-gated local execution**:

- **Batch HITL Approval for Risky Tool Calls**: Tools are classified into `ALLOW`, `ASK`, and `DENY` (customizable via `~/.butvan-agent/permissions.yaml`). File writes, shell commands, desktop automation, and state-mutating actions pause the run and surface as a **single atomic approval card** bound to the original `runId` — approve or reject per item or in bulk, recoverable across UI refreshes without replaying side effects.
- **Strict Schema & Context Budgeting**: Only lightweight meta-tools stay resident; capability-group schemas load lazily per turn. Personal profile and recalled memories are injected ephemerally right before each model call under a hard token budget (850 tokens default) without polluting session transcripts.
- **Local-First Storage & Embedded Runtime**: API keys (Gemini, OpenAI, Anthropic, DeepSeek, DashScope, Ollama, or custom OpenAI/Anthropic-compatible endpoints), SQLite data, and file assets stay locally under `~/.butvan-agent/`. Extending from this same permission boundary, the app includes controlled personal workspaces for **Calendar, Finance, Notes, Study tracking, Scheduled Tasks, and Server Scripts**.
- **Native SwiftUI iOS Companion**: Connect directly to your desktop or self-hosted backend via Bearer Token (`BUTVAN_API_TOKEN`) to continue conversations, inspect context/token usage, and invoke host-gated tools remotely without third-party cloud sync (see [Screenshots](#界面与跨端实机预览)).

### Get Started (English)

1. **Prebuilt Desktop Installer (Fastest — No Java Setup Required)**  
   Click to download directly for your OS: [**macOS Apple Silicon (.dmg)**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-macos-arm64.dmg) · [**macOS Intel (.dmg)**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-macos-x64.dmg) · [**Windows x64 (.exe)**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-windows-x64-setup.exe) / [**(.msi)**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-windows-x64.msi) · [**Linux amd64 (.deb)**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-linux-amd64.deb) / [**(.AppImage)**](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-linux-amd64.AppImage) (or browse all versions on **[GitHub Releases](https://github.com/Kavanio/RecordAgent/releases)**). Release bundles embed the Spring Boot sidecar and a `jlink` minimal JRE. Launch the app and configure your preferred model API key on the setup screen.

2. **Build Native Installer from Source** *(requires JDK 21 w/ `jlink`, Maven 3.9+, Node.js 22+, pnpm 10+, Rust)*
   ```bash
   git clone https://github.com/Kavanio/RecordAgent.git
   cd RecordAgent
   ./scripts/build-app.sh          # macOS tip: add --open to install into /Applications and launch
   ```

3. **Split Dev Mode (Frontend Hot Reload + Backend Debugging)**
   ```bash
   # Terminal 1: Start Spring Boot backend on http://localhost:8081
   mvn -f agent-backend/pom.xml -pl server-network -am spring-boot:run

   # Terminal 2: Start Tauri desktop shell
   pnpm --dir agent-frontend install --frozen-lockfile
   pnpm --dir agent-frontend tauri dev
   ```

---

## 快速开始

### 方式一：下载安装包直接运行（推荐普通体验）

点击一键下载最新正式版安装包（完整列表见上方[多端一键下载](#多端一键下载--direct-downloads)或 **[GitHub Releases](https://github.com/Kavanio/RecordAgent/releases)**）：

- **macOS**：[Apple Silicon (M1–M4) `.dmg`](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-macos-arm64.dmg) ｜ [Intel (x86_64) `.dmg`](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-macos-x64.dmg)
- **Windows (x64)**：[安装向导 `.exe`（推荐）](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-windows-x64-setup.exe) ｜ [MSI 安装包 `.msi`](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-windows-x64.msi)
- **Linux (x64)**：[Debian / Ubuntu `.deb`](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-linux-amd64.deb) ｜ [通用便携 `.AppImage`](https://github.com/Kavanio/RecordAgent/releases/latest/download/RecordAgent-linux-amd64.AppImage)

- 正式安装包已内嵌 Spring Boot sidecar 与 `jlink` 最小 JRE，**无需在本机安装 Java**。
- 首次启动会在初始化页引导填写模型供应商、模型名称与 API Key（支持 Gemini、OpenAI、Anthropic、DeepSeek、DashScope、Ollama 及自定义 API），配置仅写入本机 `~/.butvan-agent/config.json`。

### 方式二：从源码一键构建本机安装包

前置环境：[Temurin JDK 21](https://adoptium.net/temurin/releases/?version=21)（含 `jlink` 与 `jdeps`）、[Maven 3.9+](https://maven.apache.org/install.html)、[Node.js 22+](https://nodejs.org/en/download)、[pnpm 10+](https://pnpm.io/installation)、[Rust stable](https://www.rust-lang.org/tools/install) 及各平台 Tauri 原生依赖（见[打包与发布](#打包与发布)）。

```bash
git clone https://github.com/Kavanio/RecordAgent.git
cd RecordAgent
./scripts/build-app.sh          # macOS 可加 --open 直接替换 /Applications/RecordAgent.app 并启动
```

### 方式三：前后端分离开发模式（热更新与调试）

`tauri dev` 有意不打包、不自动拉起 sidecar，便于前后端独立调试与观察日志：

```bash
# 1. 安装前端依赖
pnpm --dir agent-frontend install --frozen-lockfile

# 2. 终端一：启动后端（默认监听 http://localhost:8081，也可在 IDE 运行 ButVanAgentApplication）
mvn -f agent-backend/pom.xml -pl server-network -am spring-boot:run

# 3. 终端二：启动 Tauri 桌面端（仅调试纯网页界面可执行 pnpm --dir agent-frontend dev）
pnpm --dir agent-frontend tauri dev
```

后端健康检查：`curl http://localhost:8081/api/health`。

---

## 目录

- [多端一键下载 / Direct Downloads](#多端一键下载--direct-downloads)
- [核心定位与安全边界](#核心定位与安全边界)
- [界面与跨端实机预览](#界面与跨端实机预览)
- [能力概览](#能力概览)
- [架构与设计取舍](#架构与设计取舍)
- [技术栈](#技术栈)
- [配置与数据](#配置与数据)
- [可选能力](#可选能力)
- [项目结构](#项目结构)
- [验证与测试](#验证与测试)
- [打包与发布](#打包与发布)
- [开发约定](#开发约定)
- [当前限制](#当前限制)
- [文档入口](#文档入口)

## 核心定位与安全边界

RecordAgent 的主线不是堆砌功能页面，而是把 **本地 Agent 执行的权限审批、工具暴露与上下文预算** 收口到明确边界内：

- **高风险工具调用必须受控（HITL）**：工具按 `ALLOW`、`ASK`、`DENY` 分级；写文件、执行命令、电脑操控与业务数据写入会暂停当前运行，聚合为**单张绑定原始 `runId` 的批量审批卡片**，支持逐项或批量决定，界面刷新后可从后端权威快照恢复，杜绝重放与半完成状态。
- **按需暴露 Schema，不盲塞上下文**：默认仅常驻轻量元工具，其余工具按能力组在本轮按需加载；个人画像与历史记忆仅在每次 Model Call 前按硬预算（默认 850 Token）临时注入，不写入 `AgentState` 或会话 transcript。
- **本地优先与单调度器保证**：API Key、SQLite 与附件留在本地 `~/.butvan-agent/`；安装包自带后端与最小 JRE，支持本机 sidecar 或受 `BUTVAN_API_TOKEN` 保护的自建远程单用户后端（远程可用时不启动本机 sidecar，确保自动任务只有一个调度器）。
- **个人工作区即受控上下文**：日历、财务、资料、学习、任务、服务器脚本不是孤立应用，而是挂载在同一套权限审批与稳定 ID 边界下的业务 Tool 与本地数据源。

仓库同时包含配套原生 SwiftUI 移动端（`RecordAgent APP/IOS APP/RecordAgent/`），通过服务器地址 + Bearer Token 直连同一套 `agent-backend/` 单用户后端；原独立多用户后端（`RecordAgent APP/IOS APP/backend/`）已暂停归档，不再作为依赖。

## 界面与跨端实机预览

### 1. 桌面工作台首屏（如顶部主图所示）

首屏把高频安全控制与个人日常状态收敛在同一视窗，避免在多套孤立工具间来回切换：

- **底部悬浮胶囊输入栏**：左侧一键切换当前会话的权限模式（如 `请求批准` 模式下，写文件、跑命令、桌面交互与业务写入均触发单卡批量人工审批）与 `Jev` 能力组路由开关；右侧支持多厂商模型（如图中 `qwen3.7-plus`）零感切换与本地语音输入。
- **顶部实时状态栏**：按模块独立拉取日期、今日待办完成度、收支状态与实时天气；任一外部数据源不可用（如图中收支未开启或外部接口超时）均局部独立降级，绝不阻塞聊天主流程。
- **左侧分层导航**：上方为日历、财务、资料、档案、记录、任务、状态等本地工作区入口；下方将绑定代码目录的「项目会话」、只读隔离的「飞书对话」历史与日常「客户端对话」清晰分开。
- **中部今日上下文看板**：新对话默认呈现今日待办、花销流水、资料积累与专注学习摘要，先看清今日全局状态，再决定交给 Agent 推进哪件事。

### 2. 原生 iOS 客户端直连协同

<table>
  <tr>
    <td width="290" align="center">
      <img src="docs/assets/ios-companion-remote.png" width="260" alt="RecordAgent native SwiftUI iOS app invoking host desktop screenshot over self-hosted backend" />
    </td>
    <td valign="top">
      <p><strong>同一单用户后端，跨端共享上下文与宿主能力（SwiftUI）</strong></p>
      <ul>
        <li><strong>直连无第三方云中转</strong>：iOS 端通过服务器地址 + <code>BUTVAN_API_TOKEN</code> 直连桌面端或自建远程 <code>agent-backend</code>，共用同一套 SQLite 业务数据与会话目录册。</li>
        <li><strong>受控调用宿主机工具</strong>：如图中在手机端发送「我要看一下当前我的电脑桌面」，后端经宿主机启用开关与权限边界核验后执行截屏，归档至本地档案库并通过稳定 <code>replyImages</code> 文件 ID 鉴权回传手机端预览。</li>
        <li><strong>透明的上下文水位与韧性降级</strong>：顶栏实时显示当前上下文窗口占用（<code>3.4k/128k · 3%</code>）与单轮精确 Token 账单（<code>10,001 tokens</code>）；当外部 <code>Jev</code> 预测服务暂不可用时，自动无感回退至本地工具路由并明确提示，不中断任务执行。</li>
        <li><strong>五大原生入口</strong>：底部常驻「首页、日历、对话、工作台、我的」，切换页面保留流式对话状态。</li>
      </ul>
    </td>
  </tr>
</table>

## 能力概览

### 工具安全与对话编排

- **多供应商与自定义协议**：支持 Gemini、OpenAI、DashScope、DeepSeek、Anthropic、Ollama，以及基于 `OpenAI Chat Completions` / `Anthropic Messages` 协议的多连接自定义 API。
- **分级权限与单卡批量审批**：从 `~/.butvan-agent/permissions.yaml` 读取自定义规则；同会话最多一个待决审批批次，原子提交全部决定并恢复原 `runId`。
- **流式时间线与可取消运行**：SSE 实时展示回答、Reasoning 思考过程、工具调用组、脚本实时终端卡片与子 Agent 进度；区分传输层断开与显式取消，中止后保留 partial assistant、工具状态与 Token 用量。
- **双层会话与渠道隔离**：普通会话与绑定本地目录的项目会话分离；桌面会话与飞书私聊渠道按目录册隔离，左侧栏提供只读飞书历史查看。
- **能力组延迟路由**：工具按工作区、规划、委派、Skill、联网、电脑操控、部署脚本、日历、财务、资料、学习等能力组按需暴露；可选开启 Jev 预测器辅助能力组路由（不越过本地权限判断）。

### 受控接入的本地工作区

| 模块 | 当前能力 | Agent 接入边界 |
| --- | --- | --- |
| 日历 | 待办、日程、花销、手记、周/月循环待办与桌面便签 | 受控业务 Tool + 今日轻量摘要 |
| 财务 | 账户、收支、划账、校准、生息补计与趋势排行 | 最小化汇总读取，任何财务 AI 分析均须逐次显式确认 |
| 资料 | 富文本编辑、分类 Tab、标签、附件、回收站、ZIP 备份恢复 | 稳定文件 ID 引用 + 字符与 RAG 预算控制 |
| 学习 | 开始、结束、补录、分类统计、年度热力图与小窗 | 业务 Tool + 后端 SSE 跨窗口权威同步 |
| 状态与复盘 | 个人画像提案确认、经历记忆管理、今日目标与生活复盘 | 独立用途授权、固定模型身份与修订号校验，禁止静默改写 |
| 任务与提醒 | 自定义提醒、日/周/月报、久坐护眼遮罩、SMTP 邮件与系统通知 | 后端调度为唯一事实来源，桌面端负责本机采样与提醒窗口 |
| 部署脚本与电脑操控 | 本机/部署端脚本流式运行与报错一键诊断、`agent-desktop` 桌面交互 | 受信任脚本白名单与写操作强制人工审批隔离 |
| Token 用量 | 轮次、非聊天系统调用、输入分类估算与年度统计 | JSONL 原始账本 + 可安全重建的 SQLite 统计读模型 |

聊天输入框内置本地 Slash Command：`/status`、`/today`、`/spending` 等确定性查询无需消耗模型 Token；`/daily-review`、`/finance-review` 等分析命令先确认数据范围，再将最小化上下文交给模型。

## 架构与设计取舍

```mermaid
flowchart LR
    U["用户输入"] --> F["React + Tauri 桌面端"]
    F -->|"REST / SSE"| N["Spring Boot 协议层"]
    N --> A["AgentScope 编排层"]
    A --> C["个人上下文预算组装"]
    A --> R["能力组按需路由"]
    C --> M["模型调用"]
    R --> S["Tool Schema 选择"]
    S --> M
    M -->|"需要工具"| P{"权限分级判断"}
    P -->|"ALLOW"| T["本地或业务 Tool"]
    P -->|"ASK"| H["单卡批量人工审批"]
    P -->|"DENY"| E["受控失败结果"]
    H --> T
    T --> A
    A -->|"SSE 事件流"| F
    N --> D[("SQLite / JSONL / 本地文件")]
```

三个核心工程约束：

1. **前端不持有业务事实**：所有 API、SSE 与错误映射集中在 `services/`，页面只负责状态编排。
2. **Agent 不直连底层表与磁盘路径**：业务 Tool 一律通过 `server-network` 的领域 Service 与稳定文件 ID 访问数据，`server-agents` 不反向依赖业务实现。
3. **临时上下文不污染长期记录**：画像与记忆仅在每次模型调用前临时拼装，不写入会话历史，避免重带整个工作区。

## 技术栈

| 层次 | 主要技术 | 作用 |
| --- | --- | --- |
| 桌面壳 | Tauri 2、Rust | 窗口与系统能力、sidecar 生命周期、动态端口注入、桌面偏好 |
| 前端 | React 19、TypeScript、Vite 8、CSS Modules | 零阴影自定义组件体系、SSE 状态流与工作区交互 |
| 编辑与展示 | Tiptap 3、React Markdown、Shiki、Mermaid | 资料富文本编辑、Markdown 渲染、代码高亮与图表 |
| 后端 | Java 21、Spring Boot 3.4 | REST/SSE、领域服务、文件资产、自动任务与 SQLite 持久化 |
| Agent | AgentScope Java 2.0 | 模型适配、Middleware、Tool 权限拦截与多 Agent 编排 |
| 数据 | SQLite（Flyway）、JSONL、本地文件 | 结构化业务数据、原始用量与会话账本、二进制资产对象 |
| 构建 | Maven、pnpm、Cargo、jlink | 前后端构建、最小 JRE 提取与跨平台原生安装包 |

## 配置与数据

为保持既有数据与配置平滑兼容，默认用户数据根目录固定为 `~/.butvan-agent/`：

```text
~/.butvan-agent/
├── config.json              # 模型、联网搜索、Jev、邮件、飞书、电脑操控等配置
├── permissions.yaml         # 自定义工具权限规则
├── desktop/                 # 桌面端长期偏好、提醒音频与远程后端连接配置
├── data/
│   ├── butvan.db            # 日历、财务、资料、学习、复盘等 SQLite 数据库
│   └── files/objects/       # 通用文件资产二进制对象
├── materials/               # 对话输入与助手回复归档图片（重装与重置默认保留）
├── server-scripts/          # 部署端服务器档案、脚本清单与运行日志
├── daily-context/           # 天气、节假日等外部数据缓存
├── projects/                # 导入项目与会话工作区
├── transcripts/             # 会话与轮次原始 JSONL 记录
├── agentscope/              # AgentScope 运行态工作区
├── sessions/                # AgentScope 会话状态
├── runs/                    # 未结束运行的临时恢复信息
├── usage/                   # 非聊天模型调用的用量账本
└── profile/                 # 个人画像、开关设置、提案与确认历史
```

关键数据口径：

- **凭据只存本机**：API Key、SMTP、飞书等密钥仅保存在本地配置文件或系统钥匙串，绝不写入仓库或日志。
- **重装不丢偏好与业务数据**：桌面偏好与业务数据同在 `~/.butvan-agent/`，升级替换应用或清理 `~/Library` 缓存目录不会丢失数据；完整备份只需在退出应用后复制该目录（资料模块另支持版本化 ZIP 导入导出）。
- **用量真实值与估算值分离**：供应商返回的 Usage 为实际总量；System、History、Tool Schema、Memory、RAG 等分类为带计数器版本的本地归因估算，两者不互相补齐。
- **画像拒绝静默写入**：画像辅助维护默认关闭；开启后仅低频生成带来源与置信度的待确认提案，必须经用户显式确认才写入。

## 可选能力

- **自定义模型 API**：在「设置 → 模型配置 → 添加模型」中选择「自定义 API」，支持 `OpenAI Chat Completions` 与 `Anthropic Messages` 协议及真实请求连通性测试，详见 [`docs/自定义模型API配置.md`](docs/自定义模型API配置.md)。
- **Tavily 联网搜索**：默认关闭，在 `~/.butvan-agent/config.json` 配置 `webSearch` 节点后按需启用。
- **飞书本人私聊渠道**：`server-feishu` 通过长连接接收白名单内唯一本人的私聊消息与图片，复用 `server-agents` 编排并以富文本卡片回复，支持排队、进度提醒、重启核对与人工补发，详见 [`agent-backend/server-feishu/README.md`](agent-backend/server-feishu/README.md)。
- **电脑操控（`agent-desktop`）**：默认关闭，在「设置 → 后端连接 → 电脑操控」开启并完成系统辅助功能授权后，只读观察自动放行，点击/输入/窗口控制强制走人工审批。
- **自动任务与全局提醒**：支持定时报告邮件（仅投递已验证绑定邮箱）与本机久坐休息遮罩提醒，详见 [`docs/任务模块产品需求与操作说明.md`](docs/任务模块产品需求与操作说明.md)。

## 项目结构

```text
RecordAgent/
├── agent-frontend/                  # React、Vite 与 Tauri 桌面端
│   ├── src/components/              # 公共组件与 chat/calendar/finance/record/study/task/script 等领域组件
│   ├── src/features/                # Slash Command、时间线解析、日历、资料等前端纯逻辑
│   ├── src/services/                # REST、SSE、桌面偏好与系统能力适配
│   ├── src/types/                   # 前端领域类型与 DTO
│   └── src-tauri/                   # Rust 壳层、sidecar 生命周期、托盘与原生通知
├── agent-backend/
│   ├── server-agents/               # AgentScope、模型工厂、Tool 路由、上下文预算与权限核心
│   ├── server-network/              # Controller、业务领域服务、SQLite、文件资产与自动任务
│   ├── server-feishu/               # 飞书长连接渠道适配
│   ├── deployment/windows/          # Windows 原生后端自包含 BAT 启动器与源码
│   └── scripts/                     # 后端 sidecar 组装与 MinIO JAR 发布脚本
├── RecordAgent APP/IOS APP/
│   ├── RecordAgent/                 # 原生 SwiftUI iOS 客户端（直连 agent-backend 单用户后端）
│   └── backend/                     # 已暂停归档的原独立多用户后端
├── scripts/                         # 桌面一键打包与版本同步脚本
├── docs/                            # 契约说明、操作指南与公开静态资源（docs/assets/）
├── AGENTS.md                        # 全仓强制工程契约（DOX）
├── UI COMPONENTS.md                 # 全量统一封装 UI 组件清单
└── VERSION                          # 桌面端唯一版本源
```

后端模块保持严格单向依赖（`server-agents` 不反向依赖网络层业务实现）：

```text
server-network ──> server-agents
       │
       └────────> server-feishu ──> server-agents
```

## 验证与测试

提交前至少运行与改动范围对应的检查，完整本地验证基线：

```bash
# 后端单元测试
mvn -f agent-backend/pom.xml test

# 前端静态检查、类型与生产构建、全量单测（唯一测试入口）
pnpm --dir agent-frontend lint
pnpm --dir agent-frontend build
pnpm --dir agent-frontend test

# Rust 壳层与启动器检查
cargo check --manifest-path agent-frontend/src-tauri/Cargo.toml
cargo check --manifest-path scripts/backend-launcher/Cargo.toml

# 后端部署与发布脚本单测
python3 -m unittest discover -s agent-backend/scripts -p "test_*.py"

# 桌面端版本同步检查
node scripts/sync-version.mjs --check
```

## 打包与发布

### 平台原生构建前置条件

- **macOS**：`xcode-select --install`，在对应架构（Apple Silicon / Intel）Mac 上使用同架构 JDK 与 Rust 构建。[Tauri macOS 前置条件](https://v2.tauri.app/start/prerequisites/#macos)
- **Windows**：Visual Studio C++ Build Tools（勾选“使用 C++ 的桌面开发”）、WebView2 Runtime、[Git for Windows](https://git-scm.com/download/win)，在原生 PowerShell 或 x64 Native Tools 终端中运行（勿在 WSL 中打包）。[Tauri Windows 前置条件](https://v2.tauri.app/start/prerequisites/#windows)
- **Linux（Debian/Ubuntu）**：
  ```bash
  sudo apt update
  sudo apt install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
  ```
  建议在 Ubuntu 22.04 或 Debian 12 构建以兼容主流 glibc。[Tauri Linux 前置条件](https://v2.tauri.app/start/prerequisites/#linux)

### 构建桌面安装包

```bash
./scripts/build-app.sh                  # 默认构建当前平台 Release 安装包
./scripts/build-app.sh --bundles deb    # Linux 仅构建指定格式
./scripts/build-app.sh --install        # macOS 构建并原地更新 /Applications/RecordAgent.app
./scripts/build-app.sh --open           # macOS 构建、安装并启动
```

产物位于 `agent-frontend/src-tauri/target/release/bundle/`（macOS `.dmg`/`.app`、Windows `.msi`/`.exe`、Linux `.deb`/`.AppImage`，其中 `.deb` 安装至 `/opt/RecordAgent`）。更多细节见 [`docs/桌面端本地打包与安装.md`](docs/桌面端本地打包与安装.md)。

### 后端 JAR 自动发布与 Windows 独立部署

当 `main` 分支的后端源码、Maven、发布脚本或工作流更新时，GitHub Actions 自动构建 Java 21 可执行 JAR 并串行上传至固定地址（对象元数据附带提交号与 SHA-256）；Windows 服务器只需复制 [`agent-backend/deployment/windows/`](agent-backend/deployment/windows/) 下的四个自包含 BAT 即可完成校验更新、启停与日志查看。详见 [`agent-backend/WINDOWS.md`](agent-backend/WINDOWS.md)（备用容器方案见 [`agent-backend/DOCKER.md`](agent-backend/DOCKER.md)）。

### 桌面端版本发布

1. 按分支规范完成功能分支 → `develop`（本地集成验证）→ `main` 的合并与测试。
2. 更新根目录 `VERSION`，同步前端与 Tauri 版本并整理 `CHANGELOG.md` 对应版本章节（如 `## v0.7.0`）：
   ```bash
   node scripts/sync-version.mjs
   node scripts/sync-version.mjs --check
   ```
3. 合入 `develop` 完成本地验证后，合并至 `main` 并推送到远程 `origin/main`。
4. 在已合入 `main` 的提交上创建带注释 tag 并推送，触发 GitHub Actions 自动构建四端安装包（macOS Apple Silicon / macOS Intel / Windows x64 / Linux x64）、校验内嵌 sidecar 健康状态，并自动将固定文件名产物（`RecordAgent-*`）与 `SHA256SUMS.txt` 挂载至 GitHub Release（亦可在 Actions 页面通过 `workflow_dispatch` 指定已合入 `main` 的 tag 手动重跑）：
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin vX.Y.Z
   ```

## 开发约定

- 修改任何文件前，从仓库根目录逐级阅读目标路径上的 `AGENTS.md`（DOX 强制工程契约）。
- 分支流向：`desktop/*` 或 `ios-app/*` → `develop`（本地集成测试）→ `main`（远程稳定默认分支）；禁止直接在 `main` 或 `develop` 提交业务代码。
- 后端 `Controller` 仅负责协议适配与 `@ApiLog` 边界，业务逻辑放入 `Service` 或领域组件；前端请求集中在 `services/`，公共 UI 变更同步维护 [`UI COMPONENTS.md`](UI%20COMPONENTS.md)。

完整规范以 [`AGENTS.md`](AGENTS.md) 为准。

## 当前限制

- 未配置商业代码签名证书时，macOS Gatekeeper 与 Windows SmartScreen 首次打开提示属于预期行为。
- 资料引用当前以正文文本与轻量元数据为主，复杂附件 OCR 与长 PDF 分段索引尚未纳入自动上下文。
- Agent 跨进程重启不承诺恢复未决工具审批，仅在新轮次安全收尾遗留状态，避免线程挂起冒充真实 checkpoint。
- 当前为单用户本地/私有自托管数据模型，不包含多租户账号隔离或公有云同步体系。

## 文档入口

- [`AGENTS.md`](AGENTS.md)：全仓工程契约、目录职责、分支与安全规范。
- [`PROJECT.md`](PROJECT.md) / [`PRODUCT.md`](PRODUCT.md)：项目规格与产品定位。
- [`CONTEXT.md`](CONTEXT.md)：日记录、学习时段、模型调用与 Token 用量统一术语口径。
- [`DESIGN.md`](DESIGN.md) / [`UI COMPONENTS.md`](UI%20COMPONENTS.md)：零阴影极简视觉规范与全量组件清单。
- [`CHANGELOG.md`](CHANGELOG.md)：版本变更记录。
- [`docs/桌面端本地打包与安装.md`](docs/桌面端本地打包与安装.md)：跨平台打包、签名校验与原地更新说明。
- [`docs/自定义模型API配置.md`](docs/自定义模型API配置.md)：OpenAI / Anthropic 协议自定义连接与验证契约。
- [`agent-backend/WINDOWS.md`](agent-backend/WINDOWS.md) / [`agent-backend/DOCKER.md`](agent-backend/DOCKER.md)：后端独立部署说明。

## License

当前仓库尚未声明开源许可证。在许可证补充之前，请不要默认代码可以被复制、修改或再分发；如需使用，请先联系项目维护者确认授权。
