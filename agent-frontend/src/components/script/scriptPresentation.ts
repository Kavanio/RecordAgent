import type {
  ScriptRunStatus,
  ScriptTriggerSource,
  ServerOsType,
} from '../../types/serverScript';

export function formatServerOs(osType?: ServerOsType | string): string {
  switch (osType?.toLowerCase()) {
    case 'windows':
      return 'Windows';
    case 'macos':
      return 'macOS';
    case 'linux':
      return 'Linux';
    default:
      return osType || '未知系统';
  }
}

export function scriptExtensionBadge(scriptPath: string): string {
  const lower = scriptPath.trim().toLowerCase();
  const idx = lower.lastIndexOf('.');
  if (idx < 0) return 'SCRIPT';
  return lower.slice(idx);
}

export function formatRunStatus(status: ScriptRunStatus): {
  label: string;
  tone: 'running' | 'success' | 'danger' | 'warning' | 'muted';
} {
  switch (status) {
    case 'RUNNING':
      return { label: '运行中', tone: 'running' };
    case 'SUCCEEDED':
      return { label: '运行成功', tone: 'success' };
    case 'FAILED':
      return { label: '运行失败', tone: 'danger' };
    case 'TIMED_OUT':
      return { label: '执行超时', tone: 'warning' };
    case 'CANCELLED':
      return { label: '已停止', tone: 'muted' };
  }
}

export function formatTriggerSource(source: ScriptTriggerSource): string {
  return source === 'AGENT' ? 'Agent 对话触发' : '手动执行';
}

export function formatRunDuration(durationMs: number | null): string {
  if (durationMs == null || durationMs < 0) return '—';
  if (durationMs < 1000) return `${durationMs}ms`;
  const seconds = durationMs / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  return rem > 0 ? `${mins}分 ${rem}秒` : `${mins}分钟`;
}

export function formatShortTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function classifyLogLine(line: string): 'error' | 'warn' | 'success' | 'meta' | 'default' {
  const trimmed = line.trim();
  if (!trimmed) return 'default';
  if (trimmed.startsWith('[') && (trimmed.includes('开始执行脚本') || trimmed.includes('系统提示'))) {
    return 'meta';
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('error') ||
    lower.includes('exception') ||
    lower.includes('failed') ||
    trimmed.includes('失败') ||
    trimmed.includes('错误') ||
    trimmed.startsWith('[FAILED]') ||
    trimmed.startsWith('[TIMED_OUT]')
  ) {
    return 'error';
  }
  if (lower.includes('warn') || trimmed.includes('警告')) {
    return 'warn';
  }
  if (
    lower.includes('success') ||
    lower.includes('succeeded') ||
    trimmed.includes('成功') ||
    trimmed.includes('完成')
  ) {
    return 'success';
  }
  return 'default';
}
