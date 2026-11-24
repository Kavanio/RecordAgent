import { useState } from 'react';
import { AlertTriangle, Plus, Server, Settings2, Terminal } from 'lucide-react';
import type { ScriptItem } from '../../types/serverScript';
import { Button } from '../common/Button';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { LoadingTree } from '../common/LoadingTree';
import { Select } from '../common/Select';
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
}

export function ServerScriptPage({ onOpenSettings }: ServerScriptPageProps) {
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

  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [scriptModal, setScriptModal] = useState<{ open: boolean; script?: ScriptItem | null }>({
    open: false,
  });
  const [deleteTarget, setDeleteTarget] = useState<ScriptItem | null>(null);
  const [deleting, setDeleting] = useState(false);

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
        title="部署脚本"
        subtitle={
          workspace
            ? `后端主机：${formatServerOs(workspace.host.hostOs)} (${workspace.host.hostName})`
            : '管理部署端服务器与可执行脚本'
        }
        actions={
          <div className={styles.topActions}>
            {workspace && workspace.servers.length > 0 && (
              <Select
                aria-label="选择部署端服务器"
                options={workspace.servers.map((s) => ({
                  label: `${s.name} · ${formatServerOs(s.osType)}`,
                  value: s.id,
                }))}
                value={activeServer?.id || ''}
                fieldSize="sm"
                onChange={(e) => void selectServer(e.target.value)}
              />
            )}
            <TopBarAction variant="outline" icon={<Server size={14} />} onClick={() => setServerModalOpen(true)}>
              服务器配置
            </TopBarAction>
            <TopBarAction
              variant="ghost"
              iconOnly
              aria-label="后端连接设置"
              icon={<Settings2 size={17} />}
              onClick={onOpenSettings}
            >
              <span className={styles.srOnly}>后端连接设置</span>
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

      <div className={styles.body}>
        {loading ? (
          <div className={styles.centerState}>
            <LoadingTree size="medium" label="正在读取部署端服务器与脚本…" />
          </div>
        ) : loadError || !workspace ? (
          <div className={styles.centerState}>
            <p className={styles.errorText}>{loadError || '无法连接部署脚本服务'}</p>
            <Button variant="outline" onClick={() => void loadWorkspace()}>
              重试加载
            </Button>
          </div>
        ) : (
          <div className={styles.contentWrap}>
            {activeServer && !activeServer.matchesCurrentHost && (
              <div className={styles.mismatchBanner} role="status">
                <AlertTriangle size={15} className={styles.warnIcon} aria-hidden="true" />
                <span>
                  所选部署服务器为 <strong>{formatServerOs(activeServer.osType)}</strong>，而当前连接的后端实际运行在{' '}
                  <strong>{formatServerOs(workspace.host.hostOs)}</strong>。若要直接执行 Windows .bat 脚本，请确认已在「后端连接」中连接到该 Windows 服务器。
                </span>
                <Button size="sm" variant="outline" onClick={onOpenSettings}>
                  后端连接
                </Button>
              </div>
            )}

            <div className={styles.splitGrid}>
              <ScriptListPanel
                scripts={visibleScripts}
                selectedScriptId={selectedScript?.id ?? null}
                search={search}
                onSearchChange={setSearch}
                onSelectScript={(script) => {
                  setSelectedScriptId(script.id);
                  if (script.runningRunId && activeRun?.runId !== script.runningRunId) {
                    attachRunStream(script.runningRunId);
                  } else if (script.lastRun && activeRun?.scriptId !== script.id) {
                    void inspectRun(script.lastRun);
                  }
                }}
                onRunScript={(script) => void runScript(script)}
                onStopRun={(runId) => void stopRun(runId)}
                onCreateScript={() => setScriptModal({ open: true, script: null })}
                onEditScript={(script) => setScriptModal({ open: true, script })}
                onDeleteScript={setDeleteTarget}
              />

              <ScriptConsolePanel
                selectedScript={selectedScript}
                activeRun={activeRun}
                consoleOutput={consoleOutput}
                loadingLog={loadingLog}
                runs={filteredRuns}
                stoppingRunId={stoppingRunId}
                onRunScript={(script) => void runScript(script)}
                onStopRun={(runId) => void stopRun(runId)}
                onSelectRun={(run) => void inspectRun(run)}
                onRefresh={() => {
                  void loadWorkspace(true);
                  if (activeRun) void inspectRun(activeRun);
                }}
              />
            </div>
          </div>
        )}
      </div>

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
