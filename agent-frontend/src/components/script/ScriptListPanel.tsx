import { History, Pencil, Play, Plus, Square, Terminal, Trash2 } from 'lucide-react';
import type { ScriptItem } from '../../types/serverScript';
import { Button } from '../common/Button';
import { formatRunDuration, formatRunStatus, scriptExtensionBadge } from './scriptPresentation';
import styles from './ServerScriptPage.module.css';

interface ScriptListPanelProps {
  scripts: ScriptItem[];
  search: string;
  onRunScript: (script: ScriptItem) => void;
  onStopRun: (runId: string) => void;
  onInspectScript: (script: ScriptItem) => void;
  onCreateScript: () => void;
  onEditScript: (script: ScriptItem) => void;
  onDeleteScript: (script: ScriptItem) => void;
}

/** 极简无边框平铺脚本列表（视觉与 TaskPage 保持完全一致）。 */
export function ScriptListPanel({
  scripts,
  search,
  onRunScript,
  onStopRun,
  onInspectScript,
  onCreateScript,
  onEditScript,
  onDeleteScript,
}: ScriptListPanelProps) {
  if (scripts.length === 0) {
    return (
      <section className={styles.empty}>
        <Terminal size={26} strokeWidth={1.6} aria-hidden="true" />
        <h2>{search ? '没有找到匹配的脚本' : '尚未配置可执行脚本'}</h2>
        <p>
          登记服务器上的 <code>.bat</code>、<code>.ps1</code> 或 <code>.sh</code> 脚本路径后，可在此直接运行，也能在对话中让 Agent 帮你查找并实时输出日志。
        </p>
        {!search && (
          <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={onCreateScript}>
            配置第一个脚本
          </Button>
        )}
      </section>
    );
  }

  return (
    <div className={styles.list} role="list" aria-label="已配置脚本列表">
      {scripts.map((script) => {
        const runningId = script.runningRunId;
        const lastStatus = script.lastRun ? formatRunStatus(script.lastRun.status) : null;
        return (
          <article key={script.id} className={styles.row} role="listitem">
            <div className={styles.rowTop}>
              <div className={styles.rowHeading}>
                <h2>{script.name}</h2>
                <span className={styles.extTag}>{scriptExtensionBadge(script.scriptPath)}</span>
                {script.allowDirectAgentExecution && (
                  <span className={styles.trustTag}>Agent 免审批</span>
                )}
              </div>

              <div className={styles.statusIndicator}>
                {runningId ? (
                  <span className={styles.statusRunning}>
                    <span className={styles.pulseDot} />
                    运行中
                  </span>
                ) : lastStatus ? (
                  <span className={styles.statusText}>
                    {lastStatus.label}
                    {script.lastRun?.durationMs != null
                      ? ` · ${formatRunDuration(script.lastRun.durationMs)}`
                      : ''}
                  </span>
                ) : (
                  <span className={styles.statusMuted}>未执行</span>
                )}
              </div>
            </div>

            {script.description && <p className={styles.rowDesc}>{script.description}</p>}

            <div className={styles.rowMeta}>
              <code className={styles.rowPath} title={script.scriptPath}>
                {script.scriptPath}
              </code>
              {script.workingDir && (
                <span className={styles.rowWorkDir} title={script.workingDir}>
                  目录：{script.workingDir}
                </span>
              )}
            </div>

            <div className={styles.rowActions} role="group" aria-label={`${script.name}的操作`}>
              {runningId ? (
                <Button
                  size="sm"
                  variant="danger"
                  icon={<Square size={12} />}
                  onClick={() => onStopRun(runningId)}
                >
                  停止
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  icon={<Play size={12} />}
                  onClick={() => onRunScript(script)}
                >
                  运行
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                icon={<History size={13} />}
                onClick={() => onInspectScript(script)}
              >
                {runningId ? '实时日志' : '日志'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<Pencil size={13} />}
                onClick={() => onEditScript(script)}
              >
                编辑
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 size={13} />}
                disabled={Boolean(runningId)}
                onClick={() => onDeleteScript(script)}
              >
                删除
              </Button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
