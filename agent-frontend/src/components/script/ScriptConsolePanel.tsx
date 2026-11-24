import { useEffect, useRef, useState } from 'react';
import { CheckCheck, Copy, History, Play, RotateCw, Square, Terminal } from 'lucide-react';
import type { ScriptItem, ScriptRunSummary } from '../../types/serverScript';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import {
  classifyLogLine,
  formatRunDuration,
  formatRunStatus,
  formatShortTime,
  formatTriggerSource,
} from './scriptPresentation';
import styles from './ScriptConsolePanel.module.css';

interface ScriptConsolePanelProps {
  selectedScript: ScriptItem | null;
  activeRun: ScriptRunSummary | null;
  consoleOutput: string;
  loadingLog: boolean;
  runs: ScriptRunSummary[];
  stoppingRunId: string | null;
  onRunScript: (script: ScriptItem) => void;
  onStopRun: (runId: string) => void;
  onSelectRun: (run: ScriptRunSummary) => void;
  onRefresh: () => void;
}

export function ScriptConsolePanel({
  selectedScript,
  activeRun,
  consoleOutput,
  loadingLog,
  runs,
  stoppingRunId,
  onRunScript,
  onStopRun,
  onSelectRun,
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
    if (!stickToBottom || !logViewportRef.current) return;
    logViewportRef.current.scrollTop = logViewportRef.current.scrollHeight;
  }, [consoleOutput, stickToBottom]);

  const handleScroll = () => {
    const el = logViewportRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setStickToBottom(distanceFromBottom < 36);
  };

  const handleCopy = () => {
    if (!consoleOutput) return;
    void navigator.clipboard.writeText(consoleOutput);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const statusMeta = activeRun ? formatRunStatus(activeRun.status) : null;
  const badgeVariant = !statusMeta
    ? 'default'
    : statusMeta.tone === 'success'
      ? 'success'
      : statusMeta.tone === 'running'
        ? 'primary'
        : statusMeta.tone === 'warning'
          ? 'warning'
          : 'default';

  const lines = consoleOutput ? consoleOutput.replace(/\n$/, '').split('\n') : [];

  return (
    <section className={styles.panel} aria-label="脚本运行输出与历史记录">
      <header className={styles.header}>
        <div className={styles.titleBlock}>
          <div className={styles.titleLine}>
            <Terminal size={16} className={styles.titleIcon} aria-hidden="true" />
            <h2 className={styles.title}>
              {activeRun?.scriptName || selectedScript?.name || '运行输出控制台'}
            </h2>
            {statusMeta && (
              <Badge variant={badgeVariant}>
                {isRunning ? `● ${statusMeta.label}` : statusMeta.label}
              </Badge>
            )}
            {activeRun?.exitCode != null && (
              <span
                className={`${styles.exitTag} ${activeRun.exitCode === 0 ? styles.exitOk : styles.exitFail}`}
              >
                exit {activeRun.exitCode}
              </span>
            )}
          </div>
          <p className={styles.metaLine} title={activeRun?.scriptPath || selectedScript?.scriptPath || ''}>
            {activeRun ? (
              <>
                <span>{formatTriggerSource(activeRun.triggerSource)}</span>
                <span>·</span>
                <span>开始于 {formatShortTime(activeRun.startedAt)}</span>
                <span>·</span>
                <span>耗时 {formatRunDuration(activeRun.durationMs)}</span>
                <span>·</span>
                <span className={styles.pathText}>{activeRun.scriptPath}</span>
              </>
            ) : selectedScript ? (
              <span className={styles.pathText}>{selectedScript.scriptPath}</span>
            ) : (
              '在左侧选择脚本并点击运行，即可实时查看完整控制台输出日志'
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          {isRunning && activeRun ? (
            <Button
              size="sm"
              variant="danger"
              icon={<Square size={13} />}
              disabled={stoppingRunId === activeRun.runId}
              onClick={() => onStopRun(activeRun.runId)}
            >
              {stoppingRunId === activeRun.runId ? '停止中…' : '停止运行'}
            </Button>
          ) : selectedScript ? (
            <Button
              size="sm"
              variant="primary"
              icon={<Play size={13} />}
              disabled={Boolean(selectedScript.runningRunId)}
              onClick={() => onRunScript(selectedScript)}
            >
              立即运行
            </Button>
          ) : null}

          <button
            type="button"
            className={styles.iconBtn}
            onClick={handleCopy}
            disabled={!consoleOutput}
            aria-label={copied ? '已复制运行日志' : '复制完整日志'}
            title={copied ? '已复制' : '复制完整日志'}
          >
            {copied ? <CheckCheck size={15} /> : <Copy size={15} />}
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={onRefresh}
            aria-label="刷新运行状态"
            title="刷新运行状态"
          >
            <RotateCw size={15} />
          </button>
        </div>
      </header>

      <div
        ref={logViewportRef}
        className={styles.consoleViewport}
        onScroll={handleScroll}
        role="log"
        aria-live={isRunning ? 'polite' : 'off'}
      >
        {loadingLog ? (
          <div className={styles.consolePlaceholder}>正在读取脚本运行输出日志…</div>
        ) : lines.length === 0 ? (
          <div className={styles.consolePlaceholder}>
            {isRunning
              ? '脚本已启动，正在等待控制台输出…'
              : activeRun
                ? '本次运行已结束，未产生标准输出。'
                : '暂无运行输出。点击脚本卡片上的「运行」，或在对话中让 Agent 执行脚本后在此查看完整日志。'}
          </div>
        ) : (
          <pre className={styles.logPre}>
            {lines.map((line, index) => {
              const tone = classifyLogLine(line);
              const lineClass =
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
                <div key={index} className={`${styles.logRow} ${lineClass}`}>
                  <span className={styles.lineNo}>{index + 1}</span>
                  <span className={styles.lineText}>{line || ' '}</span>
                </div>
              );
            })}
          </pre>
        )}
      </div>

      <footer className={styles.historySection}>
        <div className={styles.historyHeader}>
          <span className={styles.historyTitle}>
            <History size={13} aria-hidden="true" />
            {selectedScript ? `「${selectedScript.name}」最近运行记录` : '最近运行记录'}
          </span>
          <span className={styles.historyCount}>{runs.length} 条</span>
        </div>

        {runs.length === 0 ? (
          <div className={styles.historyEmpty}>尚无运行记录</div>
        ) : (
          <div className={styles.historyList}>
            {runs.slice(0, 12).map((run) => {
              const meta = formatRunStatus(run.status);
              const selected = activeRun?.runId === run.runId;
              return (
                <button
                  key={run.runId}
                  type="button"
                  className={`${styles.historyItem} ${selected ? styles.historyItemActive : ''}`}
                  onClick={() => onSelectRun(run)}
                >
                  <span
                    className={`${styles.statusDot} ${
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
                  <span className={styles.historyScriptName}>{run.scriptName}</span>
                  <span className={styles.historySource}>
                    {run.triggerSource === 'AGENT' ? 'Agent' : '手动'}
                  </span>
                  <span className={styles.historyTime}>{formatShortTime(run.startedAt)}</span>
                  <span className={styles.historyDuration}>{formatRunDuration(run.durationMs)}</span>
                </button>
              );
            })}
          </div>
        )}
      </footer>
    </section>
  );
}
