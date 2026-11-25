package butvan.agent.network.script;

import butvan.agent.network.script.ServerScriptDtos.HostInfoDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptItemDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunCancelDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunDetailDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunSummaryDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptStreamEventDto;
import butvan.agent.network.script.ServerScriptDtos.ServerProfileDto;
import butvan.agent.network.script.ServerScriptDtos.UpsertScriptRequest;
import butvan.agent.network.script.ServerScriptDtos.UpsertServerRequest;
import butvan.agent.network.script.ServerScriptDtos.WorkspaceSnapshotDto;
import butvan.agent.network.script.ServerScriptModels.ScriptDefinitionRecord;
import butvan.agent.network.script.ServerScriptModels.ScriptRunRecord;
import butvan.agent.network.script.ServerScriptModels.ScriptRunStatus;
import butvan.agent.network.script.ServerScriptModels.ScriptTriggerSource;
import butvan.agent.network.script.ServerScriptModels.ServerProfileRecord;
import butvan.agent.network.script.ServerScriptModels.ServerScriptsConfigFile;
import butvan.agent.network.script.ServerScriptRunner.ExecutionOutcome;
import butvan.agent.network.script.ServerScriptRunner.RunningProcessHandle;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

/**
 * 部署端服务器与可执行脚本编排服务。
 *
 * <p>同时服务于桌面/Web「脚本」工作台与 Agent 对话工具：
 * 同一脚本并发执行互斥，运行输出实时落盘至日志文件并同步广播给工作台 SSE 与 Agent 流式工具回调。</p>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ServerScriptService {

    private static final int DEFAULT_TIMEOUT_SECONDS = 300;
    private static final int MIN_TIMEOUT_SECONDS = 5;
    private static final int MAX_TIMEOUT_SECONDS = 3600;
    private static final int AGENT_RESULT_MAX_CHARS = 12_000;
    private static final Set<String> VALID_OS_TYPES = Set.of("windows", "macos", "linux");
    private static final Set<String> VALID_SHELL_TYPES = Set.of("auto", "cmd", "powershell", "sh");
    private static final Set<String> VALID_CHARSETS = Set.of("auto", "UTF-8", "GBK");

    private final ServerScriptStore store;
    private final ServerScriptRunner runner;

    private final ConcurrentMap<String, ActiveScriptExecution> activeRuns = new ConcurrentHashMap<>();
    private final ConcurrentMap<String, String> activeRunByScriptId = new ConcurrentHashMap<>();

    /** Agent 工具同步调用返回结果。 */
    public record AgentScriptExecutionOutcome(
            boolean ok,
            ScriptRunSummaryDto summary,
            String formattedMessage
    ) {}

    /** Agent 工具只读查询历史运行日志结果。 */
    public record AgentScriptRunLogsResult(
            List<ScriptRunSummaryDto> runs,
            ScriptRunSummaryDto detailRun,
            String truncatedLog,
            boolean errorSignalDetected,
            String diagnosticHint
    ) {}

    /** 读取工作台首屏完整快照（当前主机、服务器档案、脚本列表与最近运行历史）。 */
    public WorkspaceSnapshotDto getWorkspaceSnapshot() {
        HostInfoDto host = runner.currentHostInfo();
        ServerScriptsConfigFile config = store.loadOrInitConfig(host.hostOs());
        List<ScriptRunRecord> runs = store.loadRuns();

        Map<String, Integer> scriptCountByServer = new HashMap<>();
        for (ScriptDefinitionRecord script : config.scripts()) {
            scriptCountByServer.merge(script.serverId(), 1, Integer::sum);
        }

        Map<String, ServerProfileRecord> serverById = new HashMap<>();
        List<ServerProfileDto> serverDtos = new ArrayList<>(config.servers().size());
        for (ServerProfileRecord server : config.servers()) {
            serverById.put(server.id(), server);
            serverDtos.add(toServerDto(server, scriptCountByServer.getOrDefault(server.id(), 0), host.hostOs()));
        }

        Map<String, ScriptRunRecord> lastRunByScript = new HashMap<>();
        for (ScriptRunRecord run : runs) {
            lastRunByScript.putIfAbsent(run.scriptId(), refreshLiveRecord(run));
        }

        List<ScriptItemDto> scriptDtos = config.scripts().stream()
                .map(script -> toScriptDto(
                        script,
                        serverById.get(script.serverId()),
                        activeRunByScriptId.get(script.id()),
                        lastRunByScript.get(script.id())
                ))
                .toList();

        List<ScriptRunSummaryDto> recentRunDtos = runs.stream()
                .limit(30)
                .map(this::refreshLiveRecord)
                .map(ServerScriptService::toRunSummaryDto)
                .toList();

        return new WorkspaceSnapshotDto(
                host,
                config.activeServerId(),
                serverDtos,
                scriptDtos,
                recentRunDtos
        );
    }

    /** 新增部署端服务器档案并自动切换为当前激活服务器。 */
    public synchronized ServerProfileDto createServer(UpsertServerRequest request) {
        if (request == null) throw new IllegalArgumentException("服务器配置参数不能为空");
        String name = requireBoundedText(request.name(), "服务器名称", 80);
        String hostOs = runner.hostOs();
        String osType = normalizeOsType(request.osType(), hostOs);
        String description = sanitizeOptionalText(request.description(), 240);
        String defaultWorkDir = sanitizeOptionalPath(request.defaultWorkDir(), "默认工作目录");

        ServerScriptsConfigFile config = store.loadOrInitConfig(hostOs);
        String now = Instant.now().toString();
        ServerProfileRecord created = new ServerProfileRecord(
                UUID.randomUUID().toString(),
                name,
                osType,
                description,
                defaultWorkDir,
                now,
                now
        );
        List<ServerProfileRecord> servers = new ArrayList<>(config.servers());
        servers.add(created);
        store.saveConfig(new ServerScriptsConfigFile(created.id(), servers, config.scripts()));
        return toServerDto(created, 0, hostOs);
    }

    /** 更新部署端服务器档案。 */
    public synchronized ServerProfileDto updateServer(String serverId, UpsertServerRequest request) {
        if (request == null) throw new IllegalArgumentException("服务器配置参数不能为空");
        String hostOs = runner.hostOs();
        ServerScriptsConfigFile config = store.loadOrInitConfig(hostOs);
        List<ServerProfileRecord> servers = new ArrayList<>(config.servers());
        int idx = findServerIndex(servers, serverId);
        if (idx < 0) throw new IllegalArgumentException("未找到指定的部署服务器");

        ServerProfileRecord existing = servers.get(idx);
        String name = requireBoundedText(request.name(), "服务器名称", 80);
        String osType = normalizeOsType(request.osType(), existing.osType());
        String description = sanitizeOptionalText(request.description(), 240);
        String defaultWorkDir = sanitizeOptionalPath(request.defaultWorkDir(), "默认工作目录");

        ServerProfileRecord updated = new ServerProfileRecord(
                existing.id(),
                name,
                osType,
                description,
                defaultWorkDir,
                existing.createdAt(),
                Instant.now().toString()
        );
        servers.set(idx, updated);
        store.saveConfig(new ServerScriptsConfigFile(config.activeServerId(), servers, config.scripts()));
        int scriptCount = (int) config.scripts().stream().filter(s -> s.serverId().equals(serverId)).count();
        return toServerDto(updated, scriptCount, hostOs);
    }

    /** 删除部署端服务器（至少保留一台服务器；其下有脚本正在运行时拒绝删除）。 */
    public synchronized void deleteServer(String serverId) {
        String hostOs = runner.hostOs();
        ServerScriptsConfigFile config = store.loadOrInitConfig(hostOs);
        if (config.servers().size() <= 1) {
            throw new IllegalArgumentException("至少需要保留一台部署服务器配置");
        }
        if (findServerIndex(config.servers(), serverId) < 0) {
            throw new IllegalArgumentException("未找到指定的部署服务器");
        }
        boolean hasRunning = config.scripts().stream()
                .anyMatch(s -> s.serverId().equals(serverId) && activeRunByScriptId.containsKey(s.id()));
        if (hasRunning) {
            throw new IllegalArgumentException("该服务器下仍有脚本正在运行，请先停止运行后再删除");
        }

        List<ServerProfileRecord> remainingServers = config.servers().stream()
                .filter(s -> !s.id().equals(serverId))
                .toList();
        List<ScriptDefinitionRecord> remainingScripts = config.scripts().stream()
                .filter(s -> !s.serverId().equals(serverId))
                .toList();
        String nextActive = Objects.equals(config.activeServerId(), serverId)
                ? remainingServers.get(0).id()
                : config.activeServerId();
        store.saveConfig(new ServerScriptsConfigFile(nextActive, remainingServers, remainingScripts));
    }

    /** 切换当前激活的部署端服务器。 */
    public synchronized String selectActiveServer(String serverId) {
        String hostOs = runner.hostOs();
        ServerScriptsConfigFile config = store.loadOrInitConfig(hostOs);
        if (findServerIndex(config.servers(), serverId) < 0) {
            throw new IllegalArgumentException("未找到指定的部署服务器");
        }
        store.saveConfig(new ServerScriptsConfigFile(serverId, config.servers(), config.scripts()));
        return serverId;
    }

    /** 新增可执行脚本配置。 */
    public synchronized ScriptItemDto createScript(UpsertScriptRequest request) {
        if (request == null) throw new IllegalArgumentException("脚本配置参数不能为空");
        String hostOs = runner.hostOs();
        ServerScriptsConfigFile config = store.loadOrInitConfig(hostOs);
        String targetServerId = (request.serverId() == null || request.serverId().isBlank())
                ? config.activeServerId()
                : request.serverId().strip();
        ServerProfileRecord server = config.servers().stream()
                .filter(s -> s.id().equals(targetServerId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("归属的部署服务器不存在"));

        String name = requireBoundedText(request.name(), "脚本名称", 100);
        String description = sanitizeOptionalText(request.description(), 500);
        String scriptPath = ServerScriptRunner.validateScriptPathSyntax(request.scriptPath());
        String workingDir = sanitizeOptionalPath(request.workingDir(), "工作目录");
        String shellType = normalizeShellType(request.shellType());
        String charset = normalizeCharset(request.charset());
        int timeoutSeconds = normalizeTimeout(request.timeoutSeconds());
        boolean allowDirect = Boolean.TRUE.equals(request.allowDirectAgentExecution());
        String now = Instant.now().toString();

        ScriptDefinitionRecord created = new ScriptDefinitionRecord(
                UUID.randomUUID().toString(),
                server.id(),
                name,
                description,
                scriptPath,
                workingDir,
                shellType,
                charset,
                timeoutSeconds,
                allowDirect,
                now,
                now
        );
        List<ScriptDefinitionRecord> scripts = new ArrayList<>(config.scripts());
        scripts.add(created);
        store.saveConfig(new ServerScriptsConfigFile(config.activeServerId(), config.servers(), scripts));
        return toScriptDto(created, server, null, null);
    }

    /** 更新已有脚本配置。 */
    public synchronized ScriptItemDto updateScript(String scriptId, UpsertScriptRequest request) {
        if (request == null) throw new IllegalArgumentException("脚本配置参数不能为空");
        String hostOs = runner.hostOs();
        ServerScriptsConfigFile config = store.loadOrInitConfig(hostOs);
        List<ScriptDefinitionRecord> scripts = new ArrayList<>(config.scripts());
        int idx = findScriptIndex(scripts, scriptId);
        if (idx < 0) throw new IllegalArgumentException("未找到指定的脚本配置");

        ScriptDefinitionRecord existing = scripts.get(idx);
        String targetServerId = (request.serverId() == null || request.serverId().isBlank())
                ? existing.serverId()
                : request.serverId().strip();
        ServerProfileRecord server = config.servers().stream()
                .filter(s -> s.id().equals(targetServerId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("归属的部署服务器不存在"));

        String name = requireBoundedText(request.name(), "脚本名称", 100);
        String description = sanitizeOptionalText(request.description(), 500);
        String scriptPath = ServerScriptRunner.validateScriptPathSyntax(request.scriptPath());
        String workingDir = sanitizeOptionalPath(request.workingDir(), "工作目录");
        String shellType = normalizeShellType(request.shellType());
        String charset = normalizeCharset(request.charset());
        int timeoutSeconds = normalizeTimeout(request.timeoutSeconds());
        boolean allowDirect = request.allowDirectAgentExecution() != null
                ? request.allowDirectAgentExecution()
                : existing.allowDirectAgentExecution();

        ScriptDefinitionRecord updated = new ScriptDefinitionRecord(
                existing.id(),
                server.id(),
                name,
                description,
                scriptPath,
                workingDir,
                shellType,
                charset,
                timeoutSeconds,
                allowDirect,
                existing.createdAt(),
                Instant.now().toString()
        );
        scripts.set(idx, updated);
        store.saveConfig(new ServerScriptsConfigFile(config.activeServerId(), config.servers(), scripts));

        ScriptRunRecord lastRun = store.loadRuns().stream()
                .filter(r -> r.scriptId().equals(scriptId))
                .findFirst()
                .map(this::refreshLiveRecord)
                .orElse(null);
        return toScriptDto(updated, server, activeRunByScriptId.get(scriptId), lastRun);
    }

    /** 删除可执行脚本配置（运行中不允许删除）。 */
    public synchronized void deleteScript(String scriptId) {
        if (activeRunByScriptId.containsKey(scriptId)) {
            throw new IllegalArgumentException("该脚本当前正在运行中，请先停止运行后再删除");
        }
        String hostOs = runner.hostOs();
        ServerScriptsConfigFile config = store.loadOrInitConfig(hostOs);
        if (findScriptIndex(config.scripts(), scriptId) < 0) {
            throw new IllegalArgumentException("未找到指定的脚本配置");
        }
        List<ScriptDefinitionRecord> remaining = config.scripts().stream()
                .filter(s -> !s.id().equals(scriptId))
                .toList();
        store.saveConfig(new ServerScriptsConfigFile(config.activeServerId(), config.servers(), remaining));
    }

    /** 查询历史运行记录，支持按服务器或脚本筛选。 */
    public List<ScriptRunSummaryDto> listRuns(String serverId, String scriptId) {
        return store.loadRuns().stream()
                .filter(r -> serverId == null || serverId.isBlank() || Objects.equals(r.serverId(), serverId))
                .filter(r -> scriptId == null || scriptId.isBlank() || Objects.equals(r.scriptId(), scriptId))
                .map(this::refreshLiveRecord)
                .map(ServerScriptService::toRunSummaryDto)
                .toList();
    }

    /** 查询单次运行详情与完整控制台日志（运行中优先从活动缓冲区读取最新完整内容）。 */
    public ScriptRunDetailDto getRunDetail(String runId) {
        ActiveScriptExecution active = activeRuns.get(runId);
        if (active != null) {
            return active.snapshotDetail();
        }
        ScriptRunRecord persisted = store.loadRuns().stream()
                .filter(r -> r.runId().equals(runId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("未找到指定的脚本运行记录"));
        return new ScriptRunDetailDto(toRunSummaryDto(persisted), store.readRunLog(runId));
    }

    /** 工作台手动异步启动脚本，立即返回 RUNNING 摘要并后台推流。 */
    public ScriptRunSummaryDto startManualRun(String scriptId) {
        ActiveScriptExecution execution = prepareExecution(scriptId, ScriptTriggerSource.MANUAL, null, false);
        Thread.startVirtualThread(() -> runAndFinalize(execution, null));
        return toRunSummaryDto(execution.currentRecord());
    }

    /**
     * 供 Agent 工具同步执行脚本：实时向 {@code liveChunkConsumer} 回调每行输出，
     * 并与工作台运行历史及停止控制共享同一运行实例。
     */
    public AgentScriptExecutionOutcome executeForAgent(
            String scriptId,
            String sessionId,
            boolean requireTrustedFlag,
            Consumer<String> liveChunkConsumer
    ) {
        ActiveScriptExecution execution;
        try {
            execution = prepareExecution(scriptId, ScriptTriggerSource.AGENT, sessionId, requireTrustedFlag);
        } catch (IllegalArgumentException exception) {
            return new AgentScriptExecutionOutcome(false, null, "Error: " + exception.getMessage());
        }

        ScriptRunRecord finished = runAndFinalize(execution, liveChunkConsumer);
        ScriptRunSummaryDto summaryDto = toRunSummaryDto(finished);
        String fullOutput = execution.outputText();
        String boundedOutput = truncateForModel(fullOutput);
        boolean ok = finished.status() == ScriptRunStatus.SUCCEEDED;
        boolean hasErrorSignal = containsErrorSignal(fullOutput);
        String diagnosticHint = buildDiagnosticHint(finished.status(), finished.exitCode(), hasErrorSignal);

        StringBuilder msg = new StringBuilder();
        msg.append("脚本名称: ").append(finished.scriptName()).append('\n');
        msg.append("所属服务器: ").append(finished.serverName()).append('\n');
        msg.append("脚本路径: ").append(finished.scriptPath()).append('\n');
        msg.append("运行状态: ").append(finished.status().name());
        if (finished.exitCode() != null) {
            msg.append(" (exit ").append(finished.exitCode()).append(')');
        }
        if (finished.durationMs() != null) {
            msg.append(" · 耗时 ").append(finished.durationMs()).append("ms");
        }
        msg.append('\n');
        if (finished.failureReason() != null && !finished.failureReason().isBlank()) {
            msg.append("说明: ").append(finished.failureReason()).append('\n');
        }
        msg.append("--- 输出日志 ---\n");
        msg.append(boundedOutput.isBlank() ? "(无控制台输出)" : boundedOutput);
        if (!diagnosticHint.isBlank()) {
            msg.append("\n--- 诊断引导 ---\n").append(diagnosticHint);
        }
        return new AgentScriptExecutionOutcome(ok, summaryDto, msg.toString());
    }

    /**
     * 供 Agent 只读工具查询历史脚本运行记录与受控长度输出日志（兼容工作台手动执行与对话触发记录）。
     */
    public AgentScriptRunLogsResult readRunsForAgent(String runId, String scriptId, String query, Integer limit) {
        if (runId != null && !runId.isBlank()) {
            ScriptRunDetailDto detail = getRunDetail(runId.strip());
            ScriptRunSummaryDto summary = detail.summary();
            String rawLog = detail.output() == null ? "" : detail.output();
            boolean hasError = containsErrorSignal(rawLog);
            String hint = buildDiagnosticHint(parseStatus(summary.status()), summary.exitCode(), hasError);
            return new AgentScriptRunLogsResult(
                    List.of(summary),
                    summary,
                    truncateForModel(rawLog),
                    hasError,
                    hint
            );
        }

        int boundedLimit = limit == null ? 5 : Math.max(1, Math.min(10, limit));
        String normalizedScriptId = scriptId == null ? "" : scriptId.strip();
        String normalizedQuery = query == null ? "" : query.strip().toLowerCase(Locale.ROOT);

        List<ScriptRunSummaryDto> matched = listRuns(null, normalizedScriptId.isEmpty() ? null : normalizedScriptId)
                .stream()
                .filter(run -> matchesRunQuery(run, normalizedQuery))
                .limit(boundedLimit)
                .toList();

        if (matched.isEmpty()) {
            return new AgentScriptRunLogsResult(List.of(), null, "", false, "");
        }

        ScriptRunSummaryDto latest = matched.get(0);
        ScriptRunDetailDto latestDetail = getRunDetail(latest.runId());
        String rawLog = latestDetail.output() == null ? "" : latestDetail.output();
        boolean hasError = containsErrorSignal(rawLog);
        String hint = buildDiagnosticHint(parseStatus(latestDetail.summary().status()), latestDetail.summary().exitCode(), hasError);
        return new AgentScriptRunLogsResult(
                matched,
                latestDetail.summary(),
                truncateForModel(rawLog),
                hasError,
                hint
        );
    }

    /**
     * 供 Agent 工具检索系统中已配置的部署服务器与脚本列表（支持按关键词过滤名称、描述与路径）。
     */
    public List<ScriptItemDto> searchScriptsForAgent(String query, String serverId) {
        WorkspaceSnapshotDto snapshot = getWorkspaceSnapshot();
        String normalizedQuery = query == null ? "" : query.strip().toLowerCase(Locale.ROOT);
        String normalizedServer = serverId == null ? "" : serverId.strip();
        return snapshot.scripts().stream()
                .filter(s -> normalizedServer.isEmpty() || s.serverId().equals(normalizedServer))
                .filter(s -> {
                    if (normalizedQuery.isEmpty()) return true;
                    String haystack = (s.name() + " " + s.description() + " " + s.scriptPath() + " " + s.serverName())
                            .toLowerCase(Locale.ROOT);
                    for (String token : normalizedQuery.split("\\s+")) {
                        if (!token.isEmpty() && haystack.contains(token)) {
                            return true;
                        }
                    }
                    return haystack.contains(normalizedQuery);
                })
                .toList();
    }

    /** 订阅某次脚本运行的实时事件（先推 snapshot，再推增量 log，最后推终态 status）。 */
    public Runnable subscribeRun(String runId, Consumer<ScriptStreamEventDto> listener) {
        ActiveScriptExecution active = activeRuns.get(runId);
        if (active != null) {
            return active.subscribe(listener);
        }
        ScriptRunDetailDto completedDetail = getRunDetail(runId);
        listener.accept(new ScriptStreamEventDto("snapshot", completedDetail.summary(), completedDetail.output()));
        listener.accept(new ScriptStreamEventDto("status", completedDetail.summary(), ""));
        return () -> {};
    }

    /** 手动停止正在运行的脚本实例。 */
    public ScriptRunCancelDto cancelRun(String runId) {
        ActiveScriptExecution active = activeRuns.get(runId);
        if (active == null) {
            return new ScriptRunCancelDto(runId, false, "NOT_FOUND");
        }
        boolean accepted = active.handle.cancel();
        return new ScriptRunCancelDto(runId, accepted, "CANCELLING");
    }

    private ActiveScriptExecution prepareExecution(
            String scriptId,
            ScriptTriggerSource triggerSource,
            String sessionId,
            boolean requireTrustedFlag
    ) {
        if (scriptId == null || scriptId.isBlank()) {
            throw new IllegalArgumentException("缺少脚本 ID（scriptId）");
        }
        String hostOs = runner.hostOs();
        ServerScriptsConfigFile config = store.loadOrInitConfig(hostOs);
        ScriptDefinitionRecord script = config.scripts().stream()
                .filter(s -> s.id().equals(scriptId.strip()))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("未找到 ID 为 " + scriptId + " 的脚本配置，请先调用 script_list 核对"));

        if (requireTrustedFlag && !script.allowDirectAgentExecution()) {
            throw new IllegalArgumentException(
                    "脚本「" + script.name() + "」未开启“允许 Agent 直接运行（免审批）”，请改用 script_run 工具并在用户审批后执行");
        }

        ServerProfileRecord server = config.servers().stream()
                .filter(s -> s.id().equals(script.serverId()))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("脚本归属的部署服务器不存在"));

        String runId = "srun_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        String existingRunId = activeRunByScriptId.putIfAbsent(script.id(), runId);
        if (existingRunId != null) {
            throw new IllegalArgumentException(
                    "脚本「" + script.name() + "」当前正在运行中（runId=" + existingRunId + "），请等待完成或先停止后再试");
        }

        String resolvedWorkDir = (script.workingDir() != null && !script.workingDir().isBlank())
                ? script.workingDir()
                : (server.defaultWorkDir() != null ? server.defaultWorkDir() : "");

        ScriptRunRecord initialRecord = new ScriptRunRecord(
                runId,
                script.id(),
                script.name(),
                server.id(),
                server.name(),
                script.scriptPath(),
                resolvedWorkDir,
                triggerSource,
                sessionId,
                ScriptRunStatus.RUNNING,
                null,
                Instant.now().toString(),
                null,
                null,
                0,
                false,
                null
        );

        ActiveScriptExecution execution = new ActiveScriptExecution(script, initialRecord);
        activeRuns.put(runId, execution);
        store.upsertRun(initialRecord);
        return execution;
    }

    private ScriptRunRecord runAndFinalize(
            ActiveScriptExecution execution,
            Consumer<String> liveChunkConsumer
    ) {
        String runId = execution.initialRecord.runId();
        String scriptId = execution.script.id();
        try (OutputStream logOut = store.openRunLogStream(runId)) {
            String header = String.format(
                    "[%s] 开始执行脚本「%s」 (%s)%n",
                    execution.initialRecord.startedAt(),
                    execution.script.name(),
                    execution.script.scriptPath()
            );
            execution.appendChunk(header, logOut);
            if (liveChunkConsumer != null) {
                liveChunkConsumer.accept(header);
            }

            ExecutionOutcome outcome = runner.execute(
                    execution.script.scriptPath(),
                    execution.initialRecord.workingDir(),
                    execution.script.shellType(),
                    execution.script.charset(),
                    Duration.ofSeconds(execution.script.timeoutSeconds()),
                    execution.handle,
                    line -> {
                        execution.appendChunk(line, logOut);
                        if (liveChunkConsumer != null) {
                            liveChunkConsumer.accept(line);
                        }
                    }
            );

            if (outcome.failureReason() != null && !outcome.failureReason().isBlank()) {
                String footer = "\n[" + outcome.status().name() + "] " + outcome.failureReason() + "\n";
                execution.appendChunk(footer, logOut);
                if (liveChunkConsumer != null) {
                    liveChunkConsumer.accept(footer);
                }
            }

            ScriptRunRecord completed = execution.markFinished(outcome);
            store.upsertRun(completed);
            execution.broadcastStatus(completed);
            return completed;
        } catch (IOException exception) {
            log.error("写入脚本运行日志异常：runId={}", runId, exception);
            ExecutionOutcome failed = new ExecutionOutcome(
                    ScriptRunStatus.FAILED, null, 0L, 0, "写入运行日志文件失败：" + exception.getMessage());
            ScriptRunRecord completed = execution.markFinished(failed);
            store.upsertRun(completed);
            execution.broadcastStatus(completed);
            return completed;
        } finally {
            activeRunByScriptId.remove(scriptId, runId);
            activeRuns.remove(runId, execution);
        }
    }

    private ScriptRunRecord refreshLiveRecord(ScriptRunRecord stored) {
        ActiveScriptExecution active = activeRuns.get(stored.runId());
        return active != null ? active.currentRecord() : stored;
    }

    private static String truncateForModel(String output) {
        if (output == null || output.length() <= AGENT_RESULT_MAX_CHARS) {
            return output == null ? "" : output;
        }
        int headLen = 3_000;
        int tailLen = AGENT_RESULT_MAX_CHARS - headLen;
        return output.substring(0, headLen)
                + "\n...[中间省略 " + (output.length() - AGENT_RESULT_MAX_CHARS) + " 字符，完整日志可在脚本工作台查看]...\n"
                + output.substring(output.length() - tailLen);
    }

    static boolean containsErrorSignal(String output) {
        if (output == null || output.isBlank()) {
            return false;
        }
        String[] lines = output.split("\\R");
        for (int i = 0; i < lines.length; i++) {
            String trimmed = lines[i].trim();
            if (trimmed.isEmpty()) continue;
            if (i == 0 && trimmed.startsWith("[") && trimmed.contains("开始执行脚本「")) {
                continue;
            }
            if (trimmed.startsWith("[FAILED]") || trimmed.startsWith("[TIMED_OUT]")) {
                return true;
            }
            String lower = trimmed.toLowerCase(Locale.ROOT);
            boolean warnOnlyPrefix = lower.startsWith("warn:") || lower.startsWith("warning:") || lower.startsWith("[warn]");
            if (warnOnlyPrefix && !lower.contains("exception") && !lower.contains("fatal") && !lower.contains("traceback")) {
                continue;
            }
            if (lower.contains("error")
                    || lower.contains("exception")
                    || lower.contains("traceback")
                    || lower.contains("fatal")
                    || lower.contains("failed")
                    || lower.contains("command not found")
                    || lower.contains("permission denied")
                    || lower.contains("access denied")
                    || lower.contains("syntax error")
                    || lower.contains("errno")
                    || trimmed.contains("不是内部或外部命令")
                    || trimmed.contains("拒绝访问")
                    || trimmed.contains("报错")
                    || trimmed.contains("异常")
                    || trimmed.contains("失败")) {
                return true;
            }
        }
        return false;
    }

    static String buildDiagnosticHint(ScriptRunStatus status, Integer exitCode, boolean hasErrorSignal) {
        boolean failed = status == ScriptRunStatus.FAILED
                || status == ScriptRunStatus.TIMED_OUT
                || (exitCode != null && exitCode != 0);
        if (failed) {
            String exitDesc = exitCode != null ? "，退出码 " + exitCode : "";
            return "检测到脚本执行异常（状态 " + status.name() + exitDesc + "）。请基于上方输出日志直接为用户总结：\n"
                    + "1. 报错定位（引用关键报错行或失败步骤）；\n"
                    + "2. 原因分析（仅依据日志与已知环境事实，不凭空猜测）；\n"
                    + "3. 可执行的修改或排查建议（优先给出明确的修复命令或脚本修改方向）。";
        }
        if (status == ScriptRunStatus.SUCCEEDED && hasErrorSignal) {
            return "脚本虽以退出码 0 结束，但输出日志中疑似出现报错信息。请核对上方日志中的异常行："
                    + "如确属错误，为用户说明报错定位、可能原因和修改建议；如属可忽略的正常输出，简短说明即可。";
        }
        return "";
    }

    private static boolean matchesRunQuery(ScriptRunSummaryDto run, String normalizedQuery) {
        if (normalizedQuery.isEmpty()) return true;
        String haystack = (
                Objects.toString(run.scriptName(), "") + " "
                        + Objects.toString(run.scriptPath(), "") + " "
                        + Objects.toString(run.serverName(), "") + " "
                        + Objects.toString(run.failureReason(), "")
        ).toLowerCase(Locale.ROOT);
        for (String token : normalizedQuery.split("\\s+")) {
            if (!token.isEmpty() && haystack.contains(token)) {
                return true;
            }
        }
        return false;
    }

    private static ScriptRunStatus parseStatus(String raw) {
        if (raw == null || raw.isBlank()) return ScriptRunStatus.FAILED;
        try {
            return ScriptRunStatus.valueOf(raw.strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ignored) {
            return ScriptRunStatus.FAILED;
        }
    }

    private static ServerProfileDto toServerDto(ServerProfileRecord server, int scriptCount, String currentHostOs) {
        return new ServerProfileDto(
                server.id(),
                server.name(),
                server.osType(),
                server.description() == null ? "" : server.description(),
                server.defaultWorkDir() == null ? "" : server.defaultWorkDir(),
                scriptCount,
                Objects.equals(server.osType(), currentHostOs),
                server.createdAt(),
                server.updatedAt()
        );
    }

    private static ScriptItemDto toScriptDto(
            ScriptDefinitionRecord script,
            ServerProfileRecord server,
            String runningRunId,
            ScriptRunRecord lastRun
    ) {
        return new ScriptItemDto(
                script.id(),
                script.serverId(),
                server != null ? server.name() : "未知服务器",
                server != null ? server.osType() : "windows",
                script.name(),
                script.description() == null ? "" : script.description(),
                script.scriptPath(),
                script.workingDir() == null ? "" : script.workingDir(),
                script.shellType() == null ? "auto" : script.shellType(),
                script.charset() == null ? "auto" : script.charset(),
                script.timeoutSeconds(),
                script.allowDirectAgentExecution(),
                runningRunId,
                lastRun != null ? toRunSummaryDto(lastRun) : null,
                script.createdAt(),
                script.updatedAt()
        );
    }

    static ScriptRunSummaryDto toRunSummaryDto(ScriptRunRecord record) {
        return new ScriptRunSummaryDto(
                record.runId(),
                record.scriptId(),
                record.scriptName(),
                record.serverId(),
                record.serverName(),
                record.scriptPath(),
                record.workingDir() == null ? "" : record.workingDir(),
                record.triggerSource() != null ? record.triggerSource().name() : ScriptTriggerSource.MANUAL.name(),
                record.sessionId(),
                record.status().name(),
                record.exitCode(),
                record.startedAt(),
                record.finishedAt(),
                record.durationMs(),
                record.lineCount(),
                record.logTruncated(),
                record.failureReason()
        );
    }

    private static int findServerIndex(List<ServerProfileRecord> servers, String serverId) {
        if (serverId == null) return -1;
        for (int i = 0; i < servers.size(); i++) {
            if (servers.get(i).id().equals(serverId)) return i;
        }
        return -1;
    }

    private static int findScriptIndex(List<ScriptDefinitionRecord> scripts, String scriptId) {
        if (scriptId == null) return -1;
        for (int i = 0; i < scripts.size(); i++) {
            if (scripts.get(i).id().equals(scriptId)) return i;
        }
        return -1;
    }

    private static String requireBoundedText(String value, String label, int maxLength) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(label + "不能为空");
        }
        String stripped = value.strip();
        if (stripped.length() > maxLength) {
            throw new IllegalArgumentException(label + "不能超过 " + maxLength + " 个字符");
        }
        return stripped;
    }

    private static String sanitizeOptionalText(String value, int maxLength) {
        if (value == null || value.isBlank()) return "";
        String stripped = value.strip();
        if (stripped.length() > maxLength) {
            throw new IllegalArgumentException("描述信息不能超过 " + maxLength + " 个字符");
        }
        return stripped;
    }

    private static String sanitizeOptionalPath(String value, String label) {
        if (value == null || value.isBlank()) return "";
        String stripped = value.strip();
        if (stripped.length() > 512 || stripped.indexOf('\0') >= 0
                || stripped.indexOf('\r') >= 0 || stripped.indexOf('\n') >= 0) {
            throw new IllegalArgumentException(label + "格式非法");
        }
        return stripped;
    }

    private static String normalizeOsType(String raw, String fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        String lower = raw.strip().toLowerCase(Locale.ROOT);
        if (!VALID_OS_TYPES.contains(lower)) {
            throw new IllegalArgumentException("不支持的服务器系统类型：" + raw);
        }
        return lower;
    }

    private static String normalizeShellType(String raw) {
        if (raw == null || raw.isBlank()) return "auto";
        String lower = raw.strip().toLowerCase(Locale.ROOT);
        if (!VALID_SHELL_TYPES.contains(lower)) {
            throw new IllegalArgumentException("不支持的执行解释器类型：" + raw);
        }
        return lower;
    }

    private static String normalizeCharset(String raw) {
        if (raw == null || raw.isBlank()) return "auto";
        String trimmed = raw.strip();
        if ("auto".equalsIgnoreCase(trimmed)) return "auto";
        if ("UTF-8".equalsIgnoreCase(trimmed) || "UTF8".equalsIgnoreCase(trimmed)) return "UTF-8";
        if ("GBK".equalsIgnoreCase(trimmed) || "GB18030".equalsIgnoreCase(trimmed)) return "GBK";
        if (!VALID_CHARSETS.contains(trimmed)) {
            throw new IllegalArgumentException("不支持的字符编码：" + raw);
        }
        return trimmed;
    }

    private static int normalizeTimeout(Integer timeoutSeconds) {
        int value = timeoutSeconds == null ? DEFAULT_TIMEOUT_SECONDS : timeoutSeconds;
        if (value < MIN_TIMEOUT_SECONDS || value > MAX_TIMEOUT_SECONDS) {
            throw new IllegalArgumentException(
                    "超时时间必须在 " + MIN_TIMEOUT_SECONDS + " 到 " + MAX_TIMEOUT_SECONDS + " 秒之间");
        }
        return value;
    }

    /** 单个正在执行的脚本运行状态机与实时日志广播缓冲区。 */
    private static final class ActiveScriptExecution {
        private final ScriptDefinitionRecord script;
        private final ScriptRunRecord initialRecord;
        private final RunningProcessHandle handle = new RunningProcessHandle();
        private final StringBuilder buffer = new StringBuilder(1024);
        private final CopyOnWriteArrayList<Consumer<ScriptStreamEventDto>> subscribers = new CopyOnWriteArrayList<>();

        private int writtenBytes = 0;
        private int lineCount = 0;
        private boolean truncated = false;
        private ScriptRunRecord finishedRecord;

        private ActiveScriptExecution(ScriptDefinitionRecord script, ScriptRunRecord initialRecord) {
            this.script = script;
            this.initialRecord = initialRecord;
        }

        synchronized void appendChunk(String text, OutputStream logOut) {
            if (text == null || text.isEmpty()) return;
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            String effectiveText = text;
            if (!truncated) {
                if (writtenBytes + bytes.length <= ServerScriptStore.MAX_LOG_BYTES) {
                    writeQuietly(logOut, bytes);
                    writtenBytes += bytes.length;
                    buffer.append(text);
                } else {
                    truncated = true;
                    String notice = "\n[系统提示：输出日志已超过 2 MiB 上限，后续输出已截断]\n";
                    writeQuietly(logOut, notice.getBytes(StandardCharsets.UTF_8));
                    buffer.append(notice);
                    effectiveText = notice;
                }
            } else {
                return;
            }
            lineCount++;
            ScriptRunSummaryDto summary = toRunSummaryDto(currentRecord());
            ScriptStreamEventDto event = new ScriptStreamEventDto("log", summary, effectiveText);
            for (Consumer<ScriptStreamEventDto> subscriber : subscribers) {
                deliverEvent(subscriber, event);
            }
        }

        synchronized ScriptRunRecord markFinished(ExecutionOutcome outcome) {
            int finalLines = Math.max(lineCount, outcome.lineCount());
            finishedRecord = new ScriptRunRecord(
                    initialRecord.runId(),
                    initialRecord.scriptId(),
                    initialRecord.scriptName(),
                    initialRecord.serverId(),
                    initialRecord.serverName(),
                    initialRecord.scriptPath(),
                    initialRecord.workingDir(),
                    initialRecord.triggerSource(),
                    initialRecord.sessionId(),
                    outcome.status(),
                    outcome.exitCode(),
                    initialRecord.startedAt(),
                    Instant.now().toString(),
                    outcome.durationMs(),
                    finalLines,
                    truncated,
                    outcome.failureReason()
            );
            return finishedRecord;
        }

        synchronized void broadcastStatus(ScriptRunRecord record) {
            ScriptStreamEventDto statusEvent = new ScriptStreamEventDto("status", toRunSummaryDto(record), "");
            for (Consumer<ScriptStreamEventDto> subscriber : subscribers) {
                deliverEvent(subscriber, statusEvent);
            }
            subscribers.clear();
        }

        synchronized Runnable subscribe(Consumer<ScriptStreamEventDto> listener) {
            ScriptRunRecord current = currentRecord();
            deliverEvent(listener, new ScriptStreamEventDto("snapshot", toRunSummaryDto(current), buffer.toString()));
            if (finishedRecord != null) {
                deliverEvent(listener, new ScriptStreamEventDto("status", toRunSummaryDto(finishedRecord), ""));
                return () -> {};
            }
            subscribers.add(listener);
            return () -> subscribers.remove(listener);
        }

        synchronized ScriptRunDetailDto snapshotDetail() {
            return new ScriptRunDetailDto(toRunSummaryDto(currentRecord()), buffer.toString());
        }

        synchronized String outputText() {
            return buffer.toString();
        }

        synchronized ScriptRunRecord currentRecord() {
            if (finishedRecord != null) return finishedRecord;
            long elapsed = Math.max(0L, Instant.now().toEpochMilli()
                    - Instant.parse(initialRecord.startedAt()).toEpochMilli());
            return new ScriptRunRecord(
                    initialRecord.runId(),
                    initialRecord.scriptId(),
                    initialRecord.scriptName(),
                    initialRecord.serverId(),
                    initialRecord.serverName(),
                    initialRecord.scriptPath(),
                    initialRecord.workingDir(),
                    initialRecord.triggerSource(),
                    initialRecord.sessionId(),
                    ScriptRunStatus.RUNNING,
                    null,
                    initialRecord.startedAt(),
                    null,
                    elapsed,
                    lineCount,
                    truncated,
                    null
            );
        }

        private static void writeQuietly(OutputStream out, byte[] bytes) {
            try {
                out.write(bytes);
                out.flush();
            } catch (IOException ignored) {
                // 外层在结束时记录异常
            }
        }

        private static void deliverEvent(Consumer<ScriptStreamEventDto> subscriber, ScriptStreamEventDto event) {
            try {
                subscriber.accept(event);
            } catch (RuntimeException ignored) {
                // 单个订阅断开不影响其他观察者或脚本执行
            }
        }
    }
}
