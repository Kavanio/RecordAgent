import { Pencil, Play, Plus, Search, ShieldCheck, Square, Terminal, Trash2 } from 'lucide-react';
import type { ScriptItem } from '../../types/serverScript';
import { Button } from '../common/Button';
import { formatRunStatus, scriptExtensionBadge } from './scriptPresentation';
import styles from './ServerScriptPage.module.css';

interface ScriptListPanelProps {
  scripts: ScriptItem[];
  selectedScriptId: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  onSelectScript: (script: ScriptItem) => void;
  onRunScript: (script: ScriptItem) => void;
  onStopRun: (runId: string) => void;
  onCreateScript: () => void;
  onEditScript: (script: ScriptItem) => void;
  onDeleteScript: (script: ScriptItem) => void;
}

export function ScriptListPanel({
  scripts,
  selectedScriptId,
  search,
  onSearchChange,
  onSelectScript,
  onRunScript,
  onStopRun,
  onCreateScript,
  onEditScript,
  onDeleteScript,
}: ScriptListPanelProps) {
  return (
    <section className={styles.leftColumn} aria-label="已配置脚本列表">
      <div className={styles.searchBar}>
        <Search size={15} className={styles.searchIcon} aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="搜索脚本名称、路径或用途…"
          aria-label="搜索可执行脚本"
          className={styles.searchInput}
        />
      </div>

      {scripts.length === 0 ? (
        <div className={styles.emptyCard}>
          <Terminal size={26} className={styles.emptyIcon} aria-hidden="true" />
          <h3>{search ? '没有匹配的脚本' : '暂未配置可执行脚本'}</h3>
          <p>
            配置服务器上的 <code>.bat</code>、<code>.ps1</code> 或 <code>.sh</code> 脚本路径后，可在此一键运行，也可在对话中直接让 Agent 帮你查找并执行。
          </p>
          {!search && (
            <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={onCreateScript}>
              添加第一个脚本
            </Button>
          )}
        </div>
      ) : (
        <div className={styles.scriptList}>
          {scripts.map((script) => {
            const isSelected = selectedScriptId === script.id;
            const runningId = script.runningRunId;
            const lastStatus = script.lastRun ? formatRunStatus(script.lastRun.status) : null;
            return (
              <article
                key={script.id}
                className={`${styles.scriptCard} ${isSelected ? styles.scriptCardActive : ''}`}
                onClick={() => onSelectScript(script)}
              >
                <div className={styles.cardTop}>
                  <div className={styles.cardTitleGroup}>
                    <span className={styles.extBadge}>{scriptExtensionBadge(script.scriptPath)}</span>
                    <h3 className={styles.scriptName}>{script.name}</h3>
                  </div>
                  {script.allowDirectAgentExecution && (
                    <span className={styles.trustPill} title="Agent 可在对话中免审批直接运行">
                      <ShieldCheck size={12} aria-hidden="true" /> Agent 免审批
                    </span>
                  )}
                </div>

                <code className={styles.scriptPath} title={script.scriptPath}>
                  {script.scriptPath}
                </code>

                {script.description && <p className={styles.scriptDesc}>{script.description}</p>}

                <div className={styles.cardFooter} onClick={(e) => e.stopPropagation()}>
                  <span className={styles.lastRunHint}>
                    {runningId ? '● 正在执行…' : lastStatus ? `上次：${lastStatus.label}` : '尚未执行'}
                  </span>

                  <div className={styles.cardActions}>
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
                    <button
                      type="button"
                      className={styles.smallIconBtn}
                      aria-label={`编辑 ${script.name}`}
                      onClick={() => onEditScript(script)}
                    >
                      <Pencil size={13.5} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.smallIconBtn} ${styles.smallDangerBtn}`}
                      aria-label={`删除 ${script.name}`}
                      disabled={Boolean(runningId)}
                      onClick={() => onDeleteScript(script)}
                    >
                      <Trash2 size={13.5} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
