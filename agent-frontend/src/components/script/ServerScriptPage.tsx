import { useState } from 'react';
import { History, Plus, Search, Server, Settings2, Terminal } from 'lucide-react';
import type { ScriptItem } from '../../types/serverScript';
import { Button } from '../common/Button';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { LoadingTree } from '../common/LoadingTree';
import { TopBar } from '../common/TopBar';
import { TopBarAction } from '../common/TopBarAction';
import { ScriptConsolePanel } from './ScriptConsolePanel';
import { ScriptFormModal } from './ScriptFormModal';
import { ScriptListPanel } from './ScriptListPanel';
import { ServerManageModal } from './ServerManageModal';
import { formatServerOs } from './scriptPresentation';
import { useServerScriptWorkspace } from './useServerScriptWorkspace';
import styles from './ServerScriptPage.module.css';

interface ServerScriptPageProps {
  onOpenSettings: () => void;
  onAnalyzeWithAgent?: (prompt: string) => void;
}

/** 极简居中单栏部署脚本工作台：纯白画布 + 服务器分段切换 + 无边框列表 + 按需右侧浅色日志抽屉。 */
export function ServerScriptPage({ onOpenSettings, onAnalyzeWithAgent }: ServerScriptPageProps) {
  const {
    workspace,
    loading,
    loadError,
    search,
    setSearch,
    activeServer,
    visibleScripts,
    selectedScript,
    setSelectedScriptId,
    activeRun,
    consoleOutput,
    loadingLog,
    filteredRuns,
    stoppingRunId,
    loadWorkspace,
    attachRunStream,
    inspectRun,
    selectServer,
    runScript,
    stopRun,
    saveScript,
    removeScript,
    serverActions,
  } = useServerScriptWorkspace();

  const [consoleOpen, setConsoleOpen] = useState(false);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [scriptModal, setScriptModal] = useState<{ open: boolean; script?: ScriptItem | null }>({
    open: false,
  });
  const [deleteTarget, setDeleteTarget] = useState<ScriptItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const runningRun = workspace?.recentRuns.find((r) => r.status === 'RUNNING') ?? null;

  const handleRunAndOpenConsole = async (script: ScriptItem) => {
    setConsoleOpen(true);
    await runScript(script);
  };

  const handleInspectScript = (script: ScriptItem) => {
    setSelectedScriptId(script.id);
    setConsoleOpen(true);
    if (script.runningRunId) {
      attachRunStream(script.runningRunId);
    } else if (script.lastRun) {
      void inspectRun(script.lastRun);
    }
  };

  const handleOpenHistoryDrawer = () => {
    setConsoleOpen(true);
    if (runningRun) {
      attachRunStream(runningRun.runId);
    } else if (!activeRun && workspace?.recentRuns[0]) {
      void inspectRun(workspace.recentRuns[0]);
    }
  };

  const handleConfirmDeleteScript = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await removeScript(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className={styles.page}>
      <TopBar
        icon={<Terminal size={19} />}
        title="脚本"
        subtitle={workspace ? `当前后端 · ${formatServerOs(workspace.host.hostOs)}` : '部署服务器与可执行脚本'}
        actions={
          <div className={styles.headerActions}>
            <TopBarAction variant="ghost" icon={<History size={15} />} onClick={handleOpenHistoryDrawer}>
              运行日志
            </TopBarAction>
            <TopBarAction variant="ghost" icon={<Server size={15} />} onClick={() => setServerModalOpen(true)}>
              服务器
            </TopBarAction>
            <TopBarAction
              variant="ghost"
              iconOnly
              aria-label="后端连接设置"
              icon={<Settings2 size={17} />}
              onClick={onOpenSettings}
            >
              <span className={styles.visuallyHidden}>后端连接设置</span>
            </TopBarAction>
            <TopBarAction
              variant="primary"
              icon={<Plus size={15} />}
              disabled={!workspace}
              onClick={() => setScriptModal({ open: true, script: null })}
            >
              配置脚本
            </TopBarAction>
          </div>
        }
      />

      <div className={styles.workspace}>
        <div className={styles.content}>
          <div className={styles.contentInner}>
            {loading ? (
              <section className={styles.empty}>
                <LoadingTree label="正在读取部署脚本…" />
              </section>
            ) : loadError || !workspace ? (
              <section className={styles.empty}>
                <p role="status">{loadError || '暂时无法连接部署脚本服务，请检查后端连接后重试。'}</p>
                <Button size="sm" variant="outline" onClick={() => void loadWorkspace()}>
                  重试加载
                </Button>
              </section>
            ) : (
              <>
                <div className={styles.toolbar}>
                  <div className={styles.tabs} role="tablist" aria-label="选择部署端服务器">
                    {workspace.servers.map((server) => (
                      <button
                        key={server.id}
                        type="button"
                        role="tab"
                        aria-selected={activeServer?.id === server.id}
                        className={activeServer?.id === server.id ? styles.activeTab : ''}
                        onClick={() => void selectServer(server.id)}
                      >
                        {server.name}
                      </button>
                    ))}
                  </div>

                  <div className={styles.toolbarActions}>
                    <span className={styles.hostBadge} title={workspace.host.osName}>
                      {activeServer?.matchesCurrentHost
                        ? `${formatServerOs(workspace.host.hostOs)} · 已匹配`
                        : `后端 ${formatServerOs(workspace.host.hostOs)}`}
                    </span>
                    <label className={styles.search}>
                      <Search size={15} aria-hidden="true" />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label="搜索可执行脚本"
                        placeholder="搜索脚本"
                      />
                    </label>
                  </div>
                </div>

                {activeServer && !activeServer.matchesCurrentHost && (
                  <div className={styles.noticeRow} role="status">
                    <span>
                      当前选择的是 {formatServerOs(activeServer.osType)} 服务器配置，但已连接的后端运行在{' '}
                      {formatServerOs(workspace.host.hostOs)}。如需执行 Windows .bat 脚本，请先连接对应后端。
                    </span>
                    <Button size="sm" variant="ghost" onClick={onOpenSettings}>
                      切换后端
                    </Button>
                  </div>
                )}

                {runningRun && !consoleOpen && (
                  <div className={styles.liveBar} role="status">
                    <span className={styles.liveBarInfo}>
                      <span className={styles.pulseDot} />
                      正在运行「{runningRun.scriptName}」…
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setConsoleOpen(true);
                        attachRunStream(runningRun.runId);
                      }}
                    >
                      查看实时日志
                    </Button>
                  </div>
                )}

                <ScriptListPanel
                  scripts={visibleScripts}
                  search={search}
                  onRunScript={(script) => void handleRunAndOpenConsole(script)}
                  onStopRun={(runId) => void stopRun(runId)}
                  onInspectScript={handleInspectScript}
                  onCreateScript={() => setScriptModal({ open: true, script: null })}
                  onEditScript={(script) => setScriptModal({ open: true, script })}
                  onDeleteScript={setDeleteTarget}
                />
              </>
            )}
          </div>
        </div>
      </div>

      <ScriptConsolePanel
        open={consoleOpen}
        selectedScript={selectedScript}
        activeRun={activeRun}
        consoleOutput={consoleOutput}
        loadingLog={loadingLog}
        runs={filteredRuns}
        stoppingRunId={stoppingRunId}
        onClose={() => setConsoleOpen(false)}
        onRunScript={(script) => void handleRunAndOpenConsole(script)}
        onStopRun={(runId) => void stopRun(runId)}
        onSelectRun={(run) => void inspectRun(run)}
        onAnalyzeRun={
          onAnalyzeWithAgent
            ? (run, hasError) => {
                setConsoleOpen(false);
                const prompt = hasError
                  ? `请读取脚本「${run.scriptName}」的运行日志（runId: ${run.runId}），基于报错日志定位报错位置、分析原因并给出修改建议。`
                  : `请读取脚本「${run.scriptName}」的运行日志（runId: ${run.runId}），帮我检查本次运行输出是否有异常或可优化项。`;
                onAnalyzeWithAgent(prompt);
              }
            : undefined
        }
        onRefresh={() => {
          void loadWorkspace(true);
          if (activeRun) void inspectRun(activeRun);
        }}
      />

      {workspace && serverModalOpen && (
        <ServerManageModal
          open
          host={workspace.host}
          servers={workspace.servers}
          activeServerId={workspace.activeServerId}
          onClose={() => setServerModalOpen(false)}
          onCreate={serverActions.create}
          onUpdate={serverActions.update}
          onDelete={serverActions.remove}
          onSelectActive={selectServer}
        />
      )}

      {workspace && scriptModal.open && (
        <ScriptFormModal
          key={scriptModal.script?.id || 'create'}
          open
          servers={workspace.servers}
          defaultServerId={activeServer?.id || workspace.activeServerId}
          editingScript={scriptModal.script}
          onClose={() => setScriptModal({ open: false })}
          onSubmit={async (input) => {
            await saveScript(scriptModal.script, input);
            setScriptModal({ open: false });
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除脚本配置？"
        tone="danger"
        description={
          deleteTarget
            ? `将从系统配置中移除「${deleteTarget.name}」，不会删除服务器磁盘上的原脚本文件（${deleteTarget.scriptPath}）。`
            : ''
        }
        confirmText="确认删除"
        busy={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDeleteScript()}
      />
    </main>
  );
}
