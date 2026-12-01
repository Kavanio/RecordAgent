import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronDown,
  Copy,
  Maximize2,
  Minimize2,
  Terminal,
  X,
} from 'lucide-react';
import type { ToolExecution } from '../../types/chat';
import {
  extractBaseFileName,
  extractScriptCardMeta,
  parseScriptRunOutput,
} from './scriptLogParser';
import styles from './ScriptRunCard.module.css';

export interface ScriptRunCardProps {
  tool: ToolExecution;
  defaultOpen?: boolean;
}

/**
 * 对话内专属部署脚本执行卡：隐藏底层工具名与 UUID JSON，
 * 以极简浅色纸感终端、顶部智能进度细线与行级语义着色实时呈现脚本日志。
 */
export const ScriptRunCard: React.FC<ScriptRunCardProps> = ({ tool, defaultOpen = true }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [expandedTall, setExpandedTall] = useState(false);
  const [copied, setCopied] = useState(false);
  const [stickBottom, setStickBottom] = useState(true);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const isRunning = tool.status === 'running';
  const isFailed = tool.status === 'failed';
  const isCancelled = tool.status === 'cancelled';

  const argMeta = useMemo(() => extractScriptCardMeta(tool.command), [tool.command]);
  const parsed = useMemo(() => parseScriptRunOutput(tool.output), [tool.output]);

  const title = parsed.scriptNameFromHeader || argMeta.scriptName || '部署脚本';
  const fullPath = parsed.scriptPathFromHeader || '';
  const fileName = extractBaseFileName(fullPath);
  const lineCount = parsed.lines.length;

  useEffect(() => {
    if (isRunning && open && stickBottom && viewportRef.current) {
      viewportRef.current.scrollTop = viewportRef.current.scrollHeight;
    }
  }, [tool.output, isRunning, open, stickBottom]);

  const handleScroll = () => {
    const el = viewportRef.current;
    if (!el) return;
    setStickBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 28);
  };

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const raw = parsed.lines.map((l) => l.text).join('\n') || tool.output || '';
    if (!raw) return;
    void navigator.clipboard.writeText(raw);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const progressWidth = isRunning
    ? parsed.progressPercent != null
      ? Math.max(8, Math.min(96, parsed.progressPercent))
      : null
    : 100;

  return (
    <div
      className={`${styles.card} ${
        isRunning
          ? styles.cardRunning
          : isFailed
            ? styles.cardFailed
            : styles.cardDone
      }`}
    >
      <div className={styles.header} onClick={() => setOpen((v) => !v)}>
        <div className={styles.headerLeft}>
          <span
            className={`${styles.statusOrb} ${
              isRunning
                ? styles.orbRunning
                : isFailed
                  ? styles.orbFailed
                  : isCancelled
                    ? styles.orbCancelled
                    : styles.orbSuccess
            }`}
            aria-hidden="true"
          >
            {isRunning ? (
              <span className={styles.orbDot} />
            ) : isFailed || isCancelled ? (
              <X size={11} strokeWidth={2.5} />
            ) : (
              <Check size={11} strokeWidth={2.6} />
            )}
          </span>

          <span className={styles.title}>{title}</span>

          {fileName && (
            <span className={styles.fileChip} title={fullPath}>
              <Terminal size={11} aria-hidden="true" />
              <span>{fileName}</span>
            </span>
          )}
        </div>

        <div className={styles.headerRight}>
          {parsed.startedAtLabel && (
            <span className={styles.metaText}>{parsed.startedAtLabel}</span>
          )}

          <span
            className={`${styles.stateBadge} ${
              isRunning
                ? styles.badgeRunning
                : isFailed
                  ? styles.badgeFailed
                  : isCancelled
                    ? styles.badgeMuted
                    : styles.badgeSuccess
            }`}
          >
            {isRunning
              ? parsed.progressPercent != null
                ? `执行中 ${parsed.progressPercent}%`
                : '实时输出'
              : isFailed
                ? '失败'
                : isCancelled
                  ? '已停止'
                  : '已完成'}
          </span>

          <button
            type="button"
            className={styles.iconBtn}
            onClick={handleCopy}
            disabled={!tool.output}
            aria-label={copied ? '已复制脚本日志' : '复制脚本日志'}
            title={copied ? '已复制' : '复制日志'}
          >
            {copied ? <CheckCheck size={13} className={styles.copiedIcon} /> : <Copy size={13} />}
          </button>

          <button
            type="button"
            className={styles.iconBtn}
            aria-expanded={open}
            aria-label={open ? '收起脚本日志' : '展开脚本日志'}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((v) => !v);
            }}
          >
            <ChevronDown
              size={14}
              className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {isRunning && (
        <div className={styles.progressTrack} aria-hidden="true">
          <div
            className={
              progressWidth === null
                ? styles.progressIndeterminate
                : styles.progressDeterminate
            }
            style={progressWidth !== null ? { width: `${progressWidth}%` } : undefined}
          />
        </div>
      )}

      {!open && parsed.latestNonEmptyLine && (
        <button
          type="button"
          className={styles.collapsedPreview}
          onClick={() => setOpen(true)}
        >
          <span className={styles.previewLine}>{parsed.latestNonEmptyLine}</span>
          <span className={styles.previewCount}>{lineCount} 行</span>
        </button>
      )}

      {open && (
        <div className={styles.body}>
          <div
            ref={viewportRef}
            onScroll={handleScroll}
            className={`${styles.logViewport} ${expandedTall ? styles.logViewportExpanded : ''}`}
            role="log"
            aria-live={isRunning ? 'polite' : 'off'}
          >
            {lineCount === 0 ? (
              <div className={styles.emptyLog}>
                {isRunning ? '正在启动脚本并等待输出…' : '脚本已结束，未产生控制台输出。'}
              </div>
            ) : (
              <pre className={styles.logPre}>
                {parsed.lines.map((line, index) => {
                  const rowTone =
                    line.tone === 'step'
                      ? styles.rowStep
                      : line.tone === 'warn'
                        ? styles.rowWarn
                        : line.tone === 'error'
                          ? styles.rowError
                          : line.tone === 'success'
                            ? styles.rowSuccess
                            : styles.rowDefault;
                  const isLastRunning = isRunning && index === lineCount - 1;
                  return (
                    <div key={index} className={`${styles.logRow} ${rowTone}`}>
                      <span className={styles.lineNo}>{index + 1}</span>
                      <span className={styles.lineText}>
                        {line.text || ' '}
                        {isLastRunning && <span className={styles.cursor} aria-hidden="true" />}
                      </span>
                    </div>
                  );
                })}
              </pre>
            )}
          </div>

          {lineCount > 10 && (
            <div className={styles.footerBar}>
              <span className={styles.footerInfo}>
                {fullPath ? fullPath : `共 ${lineCount} 行输出`}
              </span>
              <button
                type="button"
                className={styles.expandBtn}
                onClick={() => setExpandedTall((v) => !v)}
              >
                {expandedTall ? (
                  <>
                    <Minimize2 size={11.5} aria-hidden="true" />
                    <span>收起高度</span>
                  </>
                ) : (
                  <>
                    <Maximize2 size={11.5} aria-hidden="true" />
                    <span>展开全部（{lineCount} 行）</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
