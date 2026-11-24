import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cancelServerScriptRun,
  createServerProfile,
  createServerScript,
  deleteServerProfile,
  deleteServerScript,
  fetchServerScriptRunDetail,
  fetchServerScriptWorkspace,
  selectActiveServerProfile,
  streamServerScriptRun,
  triggerServerScriptRun,
  updateServerProfile,
  updateServerScript,
} from '../../services/serverScriptApi';
import type {
  ScriptItem,
  ScriptRunSummary,
  ServerScriptWorkspaceSnapshot,
  UpsertScriptInput,
  UpsertServerInput,
} from '../../types/serverScript';
import { useMessage } from '../common/Message';

export function useServerScriptWorkspace() {
  const { showMessage } = useMessage();
  const [workspace, setWorkspace] = useState<ServerScriptWorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<ScriptRunSummary | null>(null);
  const [consoleOutput, setConsoleOutput] = useState('');
  const [loadingLog, setLoadingLog] = useState(false);
  const [stoppingRunId, setStoppingRunId] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const loadWorkspace = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const data = await fetchServerScriptWorkspace();
      setWorkspace(data);
      return data;
    } catch (error) {
      const msg = error instanceof Error ? error.message : '读取部署脚本列表失败';
      if (!silent) setLoadError(msg);
      else showMessage('error', msg);
      return null;
    } finally {
      if (!silent) setLoading(false);
    }
  }, [showMessage]);

  const stopStream = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
  }, []);

  const attachRunStream = useCallback((runId: string) => {
    stopStream();
    const controller = new AbortController();
    streamAbortRef.current = controller;
    setLoadingLog(true);
    void streamServerScriptRun(
      runId,
      (event) => {
        setLoadingLog(false);
        setActiveRun(event.summary);
        if (event.type === 'snapshot') {
          setConsoleOutput(event.chunk || '');
        } else if (event.type === 'log') {
          setConsoleOutput((prev) => prev + (event.chunk || ''));
        } else if (event.type === 'status' && event.summary.status !== 'RUNNING') {
          void loadWorkspace(true);
        }
      },
      controller.signal,
    ).catch((err) => {
      if (controller.signal.aborted) return;
      setLoadingLog(false);
      showMessage('error', err instanceof Error ? err.message : '日志流连接中断');
    });
  }, [loadWorkspace, showMessage, stopStream]);

  const inspectRun = useCallback(async (run: ScriptRunSummary) => {
    setSelectedScriptId(run.scriptId);
    setActiveRun(run);
    if (run.status === 'RUNNING') {
      attachRunStream(run.runId);
      return;
    }
    stopStream();
    setLoadingLog(true);
    try {
      const detail = await fetchServerScriptRunDetail(run.runId);
      setActiveRun(detail.summary);
      setConsoleOutput(detail.output || '');
    } catch (error) {
      showMessage('error', error instanceof Error ? error.message : '读取历史日志失败');
    } finally {
      setLoadingLog(false);
    }
  }, [attachRunStream, showMessage, stopStream]);

  useEffect(() => {
    void loadWorkspace().then((data) => {
      if (!data) return;
      const serverScripts = data.scripts.filter((s) => s.serverId === data.activeServerId);
      const firstScript = serverScripts[0] ?? data.scripts[0] ?? null;
      if (firstScript) setSelectedScriptId(firstScript.id);
      const running = data.recentRuns.find((r) => r.status === 'RUNNING');
      const initialRun = running ?? firstScript?.lastRun ?? data.recentRuns[0] ?? null;
      if (initialRun) void inspectRun(initialRun);
    });
    return () => stopStream();
  }, [inspectRun, loadWorkspace, stopStream]);

  const activeServer = useMemo(
    () => workspace?.servers.find((s) => s.id === workspace.activeServerId) ?? workspace?.servers[0] ?? null,
    [workspace],
  );

  const visibleScripts = useMemo(() => {
    if (!workspace) return [];
    const keyword = search.trim().toLowerCase();
    return workspace.scripts
      .filter((s) => !activeServer || s.serverId === activeServer.id)
      .filter((s) => {
        if (!keyword) return true;
        return (
          s.name.toLowerCase().includes(keyword) ||
          s.scriptPath.toLowerCase().includes(keyword) ||
          s.description.toLowerCase().includes(keyword)
        );
      });
  }, [activeServer, search, workspace]);

  const selectedScript = useMemo(
    () => visibleScripts.find((s) => s.id === selectedScriptId) ?? visibleScripts[0] ?? null,
    [selectedScriptId, visibleScripts],
  );

  const filteredRuns = useMemo(() => {
    if (!workspace) return [];
    if (selectedScript) return workspace.recentRuns.filter((r) => r.scriptId === selectedScript.id);
    return activeServer
      ? workspace.recentRuns.filter((r) => r.serverId === activeServer.id)
      : workspace.recentRuns;
  }, [activeServer, selectedScript, workspace]);

  const selectServer = async (serverId: string) => {
    try {
      await selectActiveServerProfile(serverId);
      const refreshed = await loadWorkspace(true);
      const first = refreshed?.scripts.find((s) => s.serverId === serverId) ?? null;
      setSelectedScriptId(first?.id ?? null);
      if (first?.lastRun) void inspectRun(first.lastRun);
      else {
        stopStream();
        setActiveRun(null);
        setConsoleOutput('');
      }
    } catch (error) {
      showMessage('error', error instanceof Error ? error.message : '切换服务器失败');
    }
  };

  const runScript = async (script: ScriptItem) => {
    setSelectedScriptId(script.id);
    try {
      const started = await triggerServerScriptRun(script.id);
      setConsoleOutput('');
      setActiveRun(started);
      void loadWorkspace(true);
      attachRunStream(started.runId);
      showMessage('info', `开始运行脚本「${script.name}」`);
    } catch (error) {
      showMessage('error', error instanceof Error ? error.message : '启动脚本失败');
    }
  };

  const stopRun = async (runId: string) => {
    setStoppingRunId(runId);
    try {
      await cancelServerScriptRun(runId);
      showMessage('info', '已发送停止指令');
      await loadWorkspace(true);
    } catch (error) {
      showMessage('error', error instanceof Error ? error.message : '停止脚本失败');
    } finally {
      setStoppingRunId(null);
    }
  };

  const saveScript = async (editing: ScriptItem | null | undefined, input: UpsertScriptInput) => {
    try {
      const saved = editing
        ? await updateServerScript(editing.id, input)
        : await createServerScript(input);
      showMessage('success', editing ? '脚本配置已更新' : '脚本已添加');
      await loadWorkspace(true);
      setSelectedScriptId(saved.id);
    } catch (error) {
      showMessage('error', error instanceof Error ? error.message : '保存脚本失败');
      throw error;
    }
  };

  const removeScript = async (target: ScriptItem) => {
    try {
      await deleteServerScript(target.id);
      showMessage('success', `已删除脚本「${target.name}」`);
      await loadWorkspace(true);
    } catch (error) {
      showMessage('error', error instanceof Error ? error.message : '删除脚本失败');
      throw error;
    }
  };

  const serverActions = {
    create: async (input: UpsertServerInput) => {
      await createServerProfile(input);
      showMessage('success', '已添加部署服务器');
      await loadWorkspace(true);
    },
    update: async (id: string, input: UpsertServerInput) => {
      await updateServerProfile(id, input);
      showMessage('success', '部署服务器已更新');
      await loadWorkspace(true);
    },
    remove: async (id: string) => {
      await deleteServerProfile(id);
      showMessage('success', '部署服务器已删除');
      await loadWorkspace(true);
    },
  };

  return {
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
  };
}
