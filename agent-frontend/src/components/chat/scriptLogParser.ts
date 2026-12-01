export type ScriptLogTone = 'step' | 'success' | 'warn' | 'error' | 'default';

export interface ParsedScriptLogLine {
  text: string;
  tone: ScriptLogTone;
}

export interface ParsedScriptOutput {
  scriptNameFromHeader?: string;
  scriptPathFromHeader?: string;
  startedAtLabel?: string;
  lines: ParsedScriptLogLine[];
  progressPercent: number | null;
  latestNonEmptyLine: string;
}

const HEADER_PATTERN = /^\[([^\]]+)\]\s*开始执行脚本「([^」]+)」\s*\(([^)]+)\)\s*$/;
const STEP_RATIO_PATTERN = /\[(\d+)\s*\/\s*(\d+)\]/;
const PERCENT_PATTERN = /(\d{1,3})\s*%/;
const OUTPUT_SECTION_MARKER = '\n--- 输出日志 ---\n';
const DIAGNOSTIC_SECTION_MARKER = '\n--- 诊断引导 ---\n';

function formatIsoClock(rawIso: string): string {
  const parsed = new Date(rawIso);
  if (Number.isNaN(parsed.getTime())) return rawIso;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${pad(parsed.getHours())}:${pad(parsed.getMinutes())}:${pad(parsed.getSeconds())}`;
}

export function extractBaseFileName(path?: string): string {
  if (!path) return '';
  const normalized = path.replace(/\\/g, '/').trim();
  const idx = normalized.lastIndexOf('/');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function extractScriptCardMeta(rawCommand?: string): {
  scriptName?: string;
  scriptId?: string;
} {
  if (!rawCommand) return {};
  const trimmed = rawCommand.trim();
  if (!trimmed.startsWith('{')) return { scriptName: trimmed };
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const req = (parsed.request && typeof parsed.request === 'object'
      ? (parsed.request as Record<string, unknown>)
      : parsed);
    return {
      scriptName: typeof req.scriptName === 'string' && req.scriptName.trim()
        ? req.scriptName.trim()
        : undefined,
      scriptId: typeof req.scriptId === 'string' && req.scriptId.trim()
        ? req.scriptId.trim()
        : undefined,
    };
  } catch {
    return {};
  }
}

export function classifyScriptLogTone(line: string): ScriptLogTone {
  const trimmed = line.trim();
  if (!trimmed) return 'default';
  const lower = trimmed.toLowerCase();
  if (
    trimmed.startsWith('[FAILED]') ||
    trimmed.startsWith('[TIMED_OUT]') ||
    lower.includes('error') ||
    lower.includes('exception') ||
    lower.includes('failed') ||
    trimmed.includes('失败') ||
    trimmed.includes('错误')
  ) {
    return 'error';
  }
  if (lower.startsWith('warn') || lower.includes('warn:') || lower.includes('warning') || trimmed.includes('警告')) {
    return 'warn';
  }
  if (
    lower.includes('success') ||
    lower.includes('succeeded') ||
    trimmed.includes('成功') ||
    trimmed.includes('完成') ||
    /\b100%/.test(trimmed)
  ) {
    return 'success';
  }
  if (
    STEP_RATIO_PATTERN.test(trimmed) ||
    (trimmed.startsWith('===') && trimmed.endsWith('===')) ||
    /^step\s+\d+/i.test(trimmed)
  ) {
    return 'step';
  }
  return 'default';
}

/**
 * 解析脚本实时流输出：提炼后端首行元信息（开始时间/路径）、识别步骤与百分比进度、对每行做语义分级。
 */
export function parseScriptRunOutput(rawOutput?: string): ParsedScriptOutput {
  if (!rawOutput) {
    return { lines: [], progressPercent: null, latestNonEmptyLine: '' };
  }

  let normalized = rawOutput.replace(/\r\n/g, '\n');
  let scriptNameFromHeader: string | undefined;
  let scriptPathFromHeader: string | undefined;
  let startedAtLabel: string | undefined;

  // 剥离附加给模型的内部诊断引导段，避免污染面向用户的终端日志视图
  const diagIndex = normalized.indexOf(DIAGNOSTIC_SECTION_MARKER);
  if (diagIndex >= 0) {
    normalized = normalized.slice(0, diagIndex);
  }

  // 兼容历史会话重新加载时后端返回的格式化结果头（含 ToolResultBlock.error 追加的 "Error: " 前缀）
  const strippedErrorPrefix = normalized.startsWith('Error: 脚本名称:')
    ? normalized.slice('Error: '.length)
    : normalized;
  const outputMarkerIdx = strippedErrorPrefix.indexOf(OUTPUT_SECTION_MARKER);
  if (outputMarkerIdx >= 0 && strippedErrorPrefix.startsWith('脚本名称:')) {
    const metaBlock = strippedErrorPrefix.slice(0, outputMarkerIdx);
    for (const metaLine of metaBlock.split('\n')) {
      if (metaLine.startsWith('脚本名称:')) {
        scriptNameFromHeader = metaLine.slice('脚本名称:'.length).trim() || undefined;
      } else if (metaLine.startsWith('脚本路径:')) {
        scriptPathFromHeader = metaLine.slice('脚本路径:'.length).trim() || undefined;
      }
    }
    normalized = strippedErrorPrefix.slice(outputMarkerIdx + OUTPUT_SECTION_MARKER.length);
  }

  const rawLines = normalized.replace(/\n$/, '').split('\n');
  let startIndex = 0;

  if (rawLines.length > 0) {
    const match = HEADER_PATTERN.exec(rawLines[0].trim());
    if (match) {
      startedAtLabel = formatIsoClock(match[1]);
      scriptNameFromHeader = match[2].trim();
      scriptPathFromHeader = match[3].trim();
      startIndex = 1;
    }
  }

  const lines: ParsedScriptLogLine[] = [];
  let progressPercent: number | null = null;
  let latestNonEmptyLine = '';

  for (let i = startIndex; i < rawLines.length; i += 1) {
    const text = rawLines[i];
    const trimmed = text.trim();
    if (trimmed) {
      latestNonEmptyLine = trimmed;
      const ratioMatch = STEP_RATIO_PATTERN.exec(trimmed);
      if (ratioMatch) {
        const current = Number.parseInt(ratioMatch[1], 10);
        const total = Number.parseInt(ratioMatch[2], 10);
        if (total > 0 && current >= 0 && current <= total) {
          progressPercent = Math.round((current / total) * 100);
        }
      } else {
        const pctMatch = PERCENT_PATTERN.exec(trimmed);
        if (pctMatch) {
          const pct = Number.parseInt(pctMatch[1], 10);
          if (pct >= 0 && pct <= 100) {
            progressPercent = pct;
          }
        }
      }
    }
    lines.push({ text, tone: classifyScriptLogTone(text) });
  }

  return {
    scriptNameFromHeader,
    scriptPathFromHeader,
    startedAtLabel,
    lines,
    progressPercent,
    latestNonEmptyLine,
  };
}
