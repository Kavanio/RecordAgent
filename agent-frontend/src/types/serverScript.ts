/** 部署端服务器操作系统类型。 */
export type ServerOsType = 'windows' | 'macos' | 'linux';

/** 脚本执行解释器偏好。 */
export type ScriptShellType = 'auto' | 'cmd' | 'powershell' | 'sh';

/** 脚本控制台输出编码。 */
export type ScriptCharset = 'auto' | 'UTF-8' | 'GBK';

/** 脚本运行生命周期状态。 */
export type ScriptRunStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'TIMED_OUT';

/** 脚本触发来源。 */
export type ScriptTriggerSource = 'MANUAL' | 'AGENT';

/** 当前连接的后端所在宿主机真实环境信息。 */
export interface HostInfo {
  hostOs: ServerOsType;
  osName: string;
  osArch: string;
  hostName: string;
  defaultShell: string;
  workingDir: string;
}

/** 部署端服务器档案。 */
export interface ServerProfile {
  id: string;
  name: string;
  osType: ServerOsType;
  description: string;
  defaultWorkDir: string;
  scriptCount: number;
  matchesCurrentHost: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 新建或更新部署端服务器输入。 */
export interface UpsertServerInput {
  name: string;
  osType: ServerOsType;
  description?: string;
  defaultWorkDir?: string;
}

/** 单次脚本运行记录摘要。 */
export interface ScriptRunSummary {
  runId: string;
  scriptId: string;
  scriptName: string;
  serverId: string;
  serverName: string;
  scriptPath: string;
  workingDir: string;
  triggerSource: ScriptTriggerSource;
  sessionId: string | null;
  status: ScriptRunStatus;
  exitCode: number | null;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  lineCount: number;
  logTruncated: boolean;
  failureReason: string | null;
}

/** 可执行脚本配置项。 */
export interface ScriptItem {
  id: string;
  serverId: string;
  serverName: string;
  serverOsType: ServerOsType;
  name: string;
  description: string;
  scriptPath: string;
  workingDir: string;
  shellType: ScriptShellType;
  charset: ScriptCharset;
  timeoutSeconds: number;
  allowDirectAgentExecution: boolean;
  runningRunId: string | null;
  lastRun: ScriptRunSummary | null;
  createdAt: string;
  updatedAt: string;
}

/** 新建或更新可执行脚本输入。 */
export interface UpsertScriptInput {
  serverId: string;
  name: string;
  description?: string;
  scriptPath: string;
  workingDir?: string;
  shellType?: ScriptShellType;
  charset?: ScriptCharset;
  timeoutSeconds?: number;
  allowDirectAgentExecution?: boolean;
}

/** 包含完整控制台输出的脚本运行详情。 */
export interface ScriptRunDetail {
  summary: ScriptRunSummary;
  output: string;
}

/** 脚本工作台首屏完整快照。 */
export interface ServerScriptWorkspaceSnapshot {
  host: HostInfo;
  activeServerId: string;
  servers: ServerProfile[];
  scripts: ScriptItem[];
  recentRuns: ScriptRunSummary[];
}

/** 脚本运行 SSE 流式事件载荷。 */
export interface ScriptStreamEvent {
  type: 'snapshot' | 'log' | 'status';
  summary: ScriptRunSummary;
  chunk: string;
}
