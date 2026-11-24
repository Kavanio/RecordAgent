import type {
  ScriptItem,
  ScriptRunDetail,
  ScriptRunSummary,
  ScriptStreamEvent,
  ServerProfile,
  ServerScriptWorkspaceSnapshot,
  UpsertScriptInput,
  UpsertServerInput,
} from '../types/serverScript';
import { apiFetch, getApiBaseUrl, type ApiResponse } from './api';

async function unwrap<T>(response: Response, fallbackError: string): Promise<T> {
  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    payload = null;
  }
  if (!response.ok || !payload || payload.code !== 200) {
    throw new Error(payload?.message || `${fallbackError}（HTTP ${response.status}）`);
  }
  return payload.data;
}

/** 读取部署脚本工作台完整快照（宿主机环境、服务器列表、脚本列表与最近运行记录）。 */
export async function fetchServerScriptWorkspace(): Promise<ServerScriptWorkspaceSnapshot> {
  const response = await apiFetch(`${getApiBaseUrl()}/agent/server-scripts/workspace`);
  return unwrap<ServerScriptWorkspaceSnapshot>(response, '读取部署脚本工作台失败');
}

/** 新增部署端服务器档案。 */
export async function createServerProfile(input: UpsertServerInput): Promise<ServerProfile> {
  const response = await apiFetch(`${getApiBaseUrl()}/agent/server-scripts/servers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return unwrap<ServerProfile>(response, '新增部署服务器失败');
}

/** 更新部署端服务器档案。 */
export async function updateServerProfile(serverId: string, input: UpsertServerInput): Promise<ServerProfile> {
  const response = await apiFetch(
    `${getApiBaseUrl()}/agent/server-scripts/servers/${encodeURIComponent(serverId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return unwrap<ServerProfile>(response, '更新部署服务器失败');
}

/** 删除部署端服务器档案。 */
export async function deleteServerProfile(serverId: string): Promise<void> {
  const response = await apiFetch(
    `${getApiBaseUrl()}/agent/server-scripts/servers/${encodeURIComponent(serverId)}`,
    { method: 'DELETE' },
  );
  await unwrap<null>(response, '删除部署服务器失败');
}

/** 切换当前选中的部署端服务器。 */
export async function selectActiveServerProfile(serverId: string): Promise<string> {
  const response = await apiFetch(`${getApiBaseUrl()}/agent/server-scripts/active-server`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serverId }),
  });
  return unwrap<string>(response, '切换部署服务器失败');
}

/** 新增可执行脚本配置。 */
export async function createServerScript(input: UpsertScriptInput): Promise<ScriptItem> {
  const response = await apiFetch(`${getApiBaseUrl()}/agent/server-scripts/scripts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return unwrap<ScriptItem>(response, '新增脚本配置失败');
}

/** 更新可执行脚本配置。 */
export async function updateServerScript(scriptId: string, input: UpsertScriptInput): Promise<ScriptItem> {
  const response = await apiFetch(
    `${getApiBaseUrl()}/agent/server-scripts/scripts/${encodeURIComponent(scriptId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  return unwrap<ScriptItem>(response, '更新脚本配置失败');
}

/** 删除可执行脚本配置。 */
export async function deleteServerScript(scriptId: string): Promise<void> {
  const response = await apiFetch(
    `${getApiBaseUrl()}/agent/server-scripts/scripts/${encodeURIComponent(scriptId)}`,
    { method: 'DELETE' },
  );
  await unwrap<null>(response, '删除脚本配置失败');
}

/** 手动触发运行指定脚本。 */
export async function triggerServerScriptRun(scriptId: string): Promise<ScriptRunSummary> {
  const response = await apiFetch(
    `${getApiBaseUrl()}/agent/server-scripts/scripts/${encodeURIComponent(scriptId)}/run`,
    { method: 'POST' },
  );
  return unwrap<ScriptRunSummary>(response, '启动脚本失败');
}

/** 查询历史运行记录列表。 */
export async function fetchServerScriptRuns(params?: {
  serverId?: string;
  scriptId?: string;
}): Promise<ScriptRunSummary[]> {
  const url = new URL(`${getApiBaseUrl()}/agent/server-scripts/runs`);
  if (params?.serverId) url.searchParams.set('serverId', params.serverId);
  if (params?.scriptId) url.searchParams.set('scriptId', params.scriptId);
  const response = await apiFetch(url.toString());
  return unwrap<ScriptRunSummary[]>(response, '读取运行记录失败');
}

/** 查询单次脚本运行详情与完整输出日志。 */
export async function fetchServerScriptRunDetail(runId: string): Promise<ScriptRunDetail> {
  const response = await apiFetch(
    `${getApiBaseUrl()}/agent/server-scripts/runs/${encodeURIComponent(runId)}`,
  );
  return unwrap<ScriptRunDetail>(response, '读取运行日志失败');
}

/** 停止正在运行的脚本实例。 */
export async function cancelServerScriptRun(runId: string): Promise<{
  runId: string;
  accepted: boolean;
  status: string;
}> {
  const response = await apiFetch(
    `${getApiBaseUrl()}/agent/server-scripts/runs/${encodeURIComponent(runId)}/cancel`,
    { method: 'POST' },
  );
  return unwrap(response, '停止脚本失败');
}

/**
 * 订阅单次脚本运行的实时 SSE 日志流（携带统一 Bearer 鉴权，支持 AbortSignal 取消）。
 */
export async function streamServerScriptRun(
  runId: string,
  onEvent: (event: ScriptStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await apiFetch(
    `${getApiBaseUrl()}/agent/server-scripts/runs/${encodeURIComponent(runId)}/stream`,
    {
      headers: { Accept: 'text/event-stream' },
      signal,
    },
  );
  if (!response.ok) {
    throw new Error(`订阅脚本实时日志失败（HTTP ${response.status}）`);
  }
  if (!response.body) {
    const detail = await fetchServerScriptRunDetail(runId);
    onEvent({ type: 'snapshot', summary: detail.summary, chunk: detail.output });
    onEvent({ type: 'status', summary: detail.summary, chunk: '' });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/);
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    try {
      const parsed = JSON.parse(dataLines.join('\n')) as ScriptStreamEvent;
      if (parsed && parsed.type && parsed.summary) {
        onEvent(parsed);
      }
    } catch {
      // 忽略心跳或非 JSON 注释帧
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf('\n\n');
      let crlfBoundary = buffer.indexOf('\r\n\r\n');
      while (boundary !== -1 || crlfBoundary !== -1) {
        const useCrlf = crlfBoundary !== -1 && (boundary === -1 || crlfBoundary < boundary);
        const idx = useCrlf ? crlfBoundary : boundary;
        const sepLen = useCrlf ? 4 : 2;
        const frame = buffer.slice(0, idx);
        buffer = buffer.slice(idx + sepLen);
        dispatchFrame(frame);
        boundary = buffer.indexOf('\n\n');
        crlfBoundary = buffer.indexOf('\r\n\r\n');
      }
    }
    if (buffer.trim()) {
      dispatchFrame(buffer);
    }
  } finally {
    reader.releaseLock();
  }
}
