import { useEffect, useRef, useState } from 'react';
import { CheckCheck, Copy, Play, RotateCw, Sparkles, Square } from 'lucide-react';
import type { ScriptItem, ScriptRunSummary } from '../../types/serverScript';
import { Button } from '../common/Button';
import { Drawer } from '../common/Drawer';
import {
  classifyLogLine,
  formatRunDuration,
  formatRunStatus,
  formatShortTime,
  formatTriggerSource,
} from './scriptPresentation';
import styles from './ScriptConsolePanel.module.css';

interface ScriptConsolePanelProps {
  open: boolean;
  selectedScript: ScriptItem | null;
  activeRun: ScriptRunSummary | null;
  consoleOutput: string;
  loadingLog: boolean;
  runs: ScriptRunSummary[];
  stoppingRunId: string | null;
  onClose: () => void;
  onRunScript: (script: ScriptItem) => void;
  onStopRun: (runId: string) => void;
  onSelectRun: (run: ScriptRunSummary) => void;
  onAnalyzeRun?: (run: ScriptRunSummary, hasErrorSignal: boolean) => void;
  onRefresh: () => void;
}

/** 极简右侧滑出日志抽屉：采用浅冷灰等宽终端与无框历史列表，避免常驻黑块割裂主画布。 */
export function ScriptConsolePanel({
  open,
  selectedScript,
  activeRun,
  consoleOutput,
  loadingLog,
  runs,
  stoppingRunId,
  onClose,
  onRunScript,
  onStopRun,
  onSelectRun,
  onAnalyzeRun,
  onRefresh,
}: ScriptConsolePanelProps) {
  const [copied, setCopied] = useState(false);
  const [stickToBottom, setStickToBottom] = useState(true);
  const logViewportRef = useRef<HTMLDivElement | null>(null);

  const isRunning = activeRun?.status === 'RUNNING';

  useEffect(() => {
    setStickToBottom(true);
  }, [activeRun?.runId]);

  useEffect(() => {
    if (!open || !stickToBottom || !logViewportRef.current) return;
    logViewportRef.current.scrollTop = logViewportRef.current.scrollHeight;
  }, [consoleOutput, open, stickToBottom]);

  const handleScroll = () => {
    const el = logViewportRef.current;
    if (!el) return;
    setStickToBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 36);
  };

  const handleCopy = () => {
    if (!consoleOutput) return;
    void navigator.clipboard.writeText(consoleOutput);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const statusMeta = activeRun ? formatRunStatus(activeRun.status) : null;
  const lines = consoleOutput ? consoleOutput.replace(/\n$/, '').split('\n') : [];
  const hasErrorSignal = Boolean(
    activeRun &&
      (activeRun.status === 'FAILED' ||
        activeRun.status === 'TIMED_OUT' ||
        lines.some((line) => classifyLogLine(line) === 'error')),
  );
  const canAnalyze = Boolean(activeRun && !isRunning && onAnalyzeRun && (hasErrorSignal || consoleOutput.trim()));
  const title = activeRun?.scriptName || selectedScript?.name || '运行日志';
  const description = activeRun?.scriptPath || selectedScript?.scriptPath || '查看脚本实时输出与历史运行记录';

  return (
    <Drawer
      open={open}
      title={title}
      description={description}
      width={680}
      variant="minimal"
      onClose={onClose}
    >
      <div className={styles.body}>
        <div className={styles.statusBar}>
          <div className={styles.statusMeta}>
            {statusMeta ? (
              <span
                className={`${styles.statusPill} ${
                  statusMeta.tone === 'running'
                    ? styles.pillRunning
                    : statusMeta.tone === 'success'
                      ? styles.pillSuccess
                      : statusMeta.tone === 'danger'
                        ? styles.pillDanger
                        : statusMeta.tone === 'warning'
                          ? styles.pillWarn
                          : styles.pillMuted
                }`}
              >
                <span className={styles.pillDot} />
                {statusMeta.label}
              </span>
            ) : (
              <span className={styles.mutedMeta}>尚未运行</span>
            )}
            {activeRun?.exitCode != null && (
              <span className={styles.exitCode}>exit {activeRun.exitCode}</span>
            )}
            {activeRun && (
              <>
                <span className={styles.mutedMeta}>{formatTriggerSource(activeRun.triggerSource)}</span>
                <span className={styles.mutedMeta}>{formatShortTime(activeRun.startedAt)}</span>
                <span className={styles.mutedMeta}>{formatRunDuration(activeRun.durationMs)}</span>
              </>
            )}
          </div>

          <div className={styles.actions}>
            {canAnalyze && activeRun && onAnalyzeRun && (
              <Button
                size="sm"
                variant="outline"
                icon={<Sparkles size={12} />}
                onClick={() => onAnalyzeRun(activeRun, hasErrorSignal)}
              >
                {hasErrorSignal ? '分析报错' : 'AI 分析'}
              </Button>
            )}
            {isRunning && activeRun ? (
              <Button
                size="sm"
                variant="danger"
                icon={<Square size={12} />}
                disabled={stoppingRunId === activeRun.runId}
                onClick={() => onStopRun(activeRun.runId)}
              >
                {stoppingRunId === activeRun.runId ? '停止中…' : '停止'}
              </Button>
            ) : selectedScript ? (
              <Button
                size="sm"
                variant="outline"
                icon={<Play size={12} />}
                disabled={Boolean(selectedScript.runningRunId)}
                onClick={() => onRunScript(selectedScript)}
              >
                重新运行
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              icon={copied ? <CheckCheck size={14} /> : <Copy size={14} />}
              disabled={!consoleOutput}
              onClick={handleCopy}
            >
              {copied ? '已复制' : '复制'}
            </Button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={onRefresh}
              aria-label="刷新运行状态"
              title="刷新"
            >
              <RotateCw size={14} />
            </button>
          </div>
        </div>

        <div
          ref={logViewportRef}
          className={styles.logSurface}
          onScroll={handleScroll}
          role="log"
          aria-live={isRunning ? 'polite' : 'off'}
        >
          {loadingLog ? (
            <div className={styles.placeholder}>正在读取运行输出…</div>
          ) : lines.length === 0 ? (
            <div className={styles.placeholder}>
              {isRunning
                ? '脚本已启动，正在等待输出…'
                : activeRun
                  ? '本次运行无控制台输出。'
                  : '点击运行脚本或从下方选择历史记录查看输出日志。'}
            </div>
          ) : (
            <pre className={styles.logPre}>
              {lines.map((line, index) => {
                const tone = classifyLogLine(line);
                const toneClass =
                  tone === 'error'
                    ? styles.lineError
                    : tone === 'warn'
                      ? styles.lineWarn
                      : tone === 'success'
                        ? styles.lineSuccess
                        : tone === 'meta'
                          ? styles.lineMeta
                          : styles.lineDefault;
                return (
                  <div key={index} className={`${styles.logRow} ${toneClass}`}>
                    <span className={styles.lineNo}>{index + 1}</span>
                    <span className={styles.lineText}>{line || ' '}</span>
                  </div>
                );
              })}
            </pre>
          )}
        </div>

        <section className={styles.historyBlock} aria-label="运行历史记录">
          <div className={styles.historyHead}>
            <span className={styles.historyLabel}>历史记录</span>
            <span className={styles.historyCount}>{runs.length} 条</span>
          </div>

          {runs.length === 0 ? (
            <p className={styles.historyEmpty}>暂无运行记录</p>
          ) : (
            <div className={styles.historyList}>
              {runs.slice(0, 16).map((run) => {
                const meta = formatRunStatus(run.status);
                const active = activeRun?.runId === run.runId;
                return (
                  <button
                    key={run.runId}
                    type="button"
                    className={`${styles.historyItem} ${active ? styles.historyItemActive : ''}`}
                    onClick={() => onSelectRun(run)}
                  >
                    <span
                      className={`${styles.dot} ${
                        meta.tone === 'success'
                          ? styles.dotSuccess
                          : meta.tone === 'danger'
                            ? styles.dotDanger
                            : meta.tone === 'running'
                              ? styles.dotRunning
                              : meta.tone === 'warning'
                                ? styles.dotWarn
                                : styles.dotMuted
                      }`}
                    />
                    <span className={styles.historyName}>{run.scriptName}</span>
                    <span className={styles.historyTag}>
                      {run.triggerSource === 'AGENT' ? 'Agent' : '手动'}
                    </span>
                    <span className={styles.historyTime}>{formatShortTime(run.startedAt)}</span>
                    <span className={styles.historyDuration}>{formatRunDuration(run.durationMs)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
}
