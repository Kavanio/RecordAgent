package butvan.agent.network.script;

import butvan.agent.agents.storage.AgentStorageProperties;
import butvan.agent.network.script.ServerScriptModels.ScriptDefinitionRecord;
import butvan.agent.network.script.ServerScriptModels.ScriptRunRecord;
import butvan.agent.network.script.ServerScriptModels.ScriptRunStatus;
import butvan.agent.network.script.ServerScriptModels.ServerProfileRecord;
import butvan.agent.network.script.ServerScriptModels.ServerScriptsConfigFile;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * 部署服务器、脚本清单与运行日志的文件级原子持久化仓库。
 *
 * <p>数据位于 {@code ~/.butvan-agent/server-scripts/}：
 * {@code config.json} 保存服务器与脚本配置，{@code runs/index.json} 保存最近运行记录索引，
 * {@code runs/<runId>.log} 保存每次运行的完整输出日志。</p>
 */
@Slf4j
@Component
public class ServerScriptStore {

    static final int MAX_HISTORY_RUNS = 100;
    static final int MAX_LOG_BYTES = 2 * 1024 * 1024;

    private final Path baseDir;
    private final Path configFile;
    private final Path runsDir;
    private final Path runsIndexFile;
    private final ObjectMapper objectMapper;

    public ServerScriptStore(AgentStorageProperties storageProperties) {
        this.baseDir = storageProperties.getServerScriptsDirectory();
        this.configFile = baseDir.resolve("config.json");
        this.runsDir = baseDir.resolve("runs");
        this.runsIndexFile = runsDir.resolve("index.json");
        this.objectMapper = new ObjectMapper()
                .enable(SerializationFeature.INDENT_OUTPUT)
                .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
        initializeDirectoriesAndRecoverOrphans();
    }

    /** 读取服务器与脚本配置；首次不存在时自动按当前宿主机系统生成默认部署服务器。 */
    public synchronized ServerScriptsConfigFile loadOrInitConfig(String currentHostOs) {
        rejectSymlink(baseDir);
        if (Files.exists(configFile)) {
            rejectSymlink(configFile);
            try {
                ServerScriptsConfigFile loaded = objectMapper.readValue(
                        Files.readAllBytes(configFile), ServerScriptsConfigFile.class);
                if (loaded != null && !loaded.servers().isEmpty()) {
                    return ensureValidActiveServer(loaded);
                }
            } catch (IOException exception) {
                log.warn("读取部署脚本配置文件失败，保留异常现场并拒绝覆盖：{}", exception.getMessage());
                throw new IllegalStateException("部署脚本配置文件读取失败，请检查 " + configFile, exception);
            }
        }

        String now = Instant.now().toString();
        String defaultId = UUID.randomUUID().toString();
        String defaultName = switch (currentHostOs) {
            case "windows" -> "Windows 部署服务器";
            case "macos" -> "macOS 本机服务器";
            default -> "Linux 部署服务器";
        };
        ServerProfileRecord defaultServer = new ServerProfileRecord(
                defaultId,
                defaultName,
                currentHostOs,
                "当前连接的后端所在主机环境",
                "",
                now,
                now
        );
        ServerScriptsConfigFile initial = new ServerScriptsConfigFile(
                defaultId, List.of(defaultServer), List.of());
        saveConfig(initial);
        return initial;
    }

    /** 原子写入服务器与脚本配置。 */
    public synchronized void saveConfig(ServerScriptsConfigFile config) {
        ServerScriptsConfigFile normalized = ensureValidActiveServer(config);
        writeJsonAtomically(configFile, normalized);
    }

    /** 读取按启动时间倒序排列的历史运行记录。 */
    public synchronized List<ScriptRunRecord> loadRuns() {
        if (!Files.exists(runsIndexFile)) {
            return List.of();
        }
        rejectSymlink(runsIndexFile);
        try {
            List<ScriptRunRecord> runs = objectMapper.readValue(
                    Files.readAllBytes(runsIndexFile),
                    new TypeReference<List<ScriptRunRecord>>() {}
            );
            return runs == null ? List.of() : List.copyOf(runs);
        } catch (IOException exception) {
            log.warn("读取脚本运行历史索引失败：{}", exception.getMessage());
            return List.of();
        }
    }

    /** 新增或更新一条运行记录，并裁剪超过上限的历史记录与日志文件。 */
    public synchronized void upsertRun(ScriptRunRecord record) {
        List<ScriptRunRecord> current = new ArrayList<>(loadRuns());
        int existingIdx = -1;
        for (int i = 0; i < current.size(); i++) {
            if (current.get(i).runId().equals(record.runId())) {
                existingIdx = i;
                break;
            }
        }
        if (existingIdx >= 0) {
            current.set(existingIdx, record);
        } else {
            current.add(0, record);
        }

        List<ScriptRunRecord> kept = current.size() <= MAX_HISTORY_RUNS
                ? current
                : new ArrayList<>(current.subList(0, MAX_HISTORY_RUNS));
        writeJsonAtomically(runsIndexFile, kept);

        if (current.size() > MAX_HISTORY_RUNS) {
            Set<String> keptIds = new LinkedHashSet<>();
            for (ScriptRunRecord item : kept) keptIds.add(item.runId());
            for (int i = MAX_HISTORY_RUNS; i < current.size(); i++) {
                String evictedRunId = current.get(i).runId();
                if (!keptIds.contains(evictedRunId)) {
                    deleteLogQuietly(evictedRunId);
                }
            }
        }
    }

    /** 打开单次运行的日志文件追加输出流（UTF-8）。 */
    public OutputStream openRunLogStream(String runId) throws IOException {
        Path logFile = resolveRunLogFile(runId);
        rejectSymlink(runsDir);
        if (Files.exists(logFile)) rejectSymlink(logFile);
        return Files.newOutputStream(
                logFile,
                StandardOpenOption.CREATE,
                StandardOpenOption.TRUNCATE_EXISTING,
                StandardOpenOption.WRITE
        );
    }

    /** 读取指定运行的完整输出日志。 */
    public String readRunLog(String runId) {
        Path logFile = resolveRunLogFile(runId);
        if (!Files.exists(logFile)) {
            return "";
        }
        rejectSymlink(logFile);
        try {
            return Files.readString(logFile, StandardCharsets.UTF_8);
        } catch (IOException exception) {
            log.warn("读取脚本运行日志文件失败：runId={}, error={}", runId, exception.getMessage());
            return "";
        }
    }

    Path resolveRunLogFile(String runId) {
        if (runId == null || !runId.matches("[a-zA-Z0-9_-]{1,64}")) {
            throw new IllegalArgumentException("运行记录 ID 格式非法");
        }
        return runsDir.resolve(runId + ".log");
    }

    private void initializeDirectoriesAndRecoverOrphans() {
        try {
            rejectSymlink(baseDir);
            Files.createDirectories(baseDir);
            rejectSymlink(runsDir);
            Files.createDirectories(runsDir);
            recoverOrphanedRunningRecords();
        } catch (IOException exception) {
            throw new IllegalStateException("初始化部署脚本存储目录失败：" + baseDir, exception);
        }
    }

    private synchronized void recoverOrphanedRunningRecords() {
        List<ScriptRunRecord> runs = loadRuns();
        if (runs.isEmpty()) return;
        boolean changed = false;
        String now = Instant.now().toString();
        List<ScriptRunRecord> updated = new ArrayList<>(runs.size());
        for (ScriptRunRecord run : runs) {
            if (run.status() == ScriptRunStatus.RUNNING) {
                changed = true;
                updated.add(new ScriptRunRecord(
                        run.runId(),
                        run.scriptId(),
                        run.scriptName(),
                        run.serverId(),
                        run.serverName(),
                        run.scriptPath(),
                        run.workingDir(),
                        run.triggerSource(),
                        run.sessionId(),
                        ScriptRunStatus.CANCELLED,
                        run.exitCode(),
                        run.startedAt(),
                        now,
                        0L,
                        run.lineCount(),
                        run.logTruncated(),
                        "后端服务重启，先前未结束的脚本运行已收尾"
                ));
            } else {
                updated.add(run);
            }
        }
        if (changed) {
            writeJsonAtomically(runsIndexFile, updated);
        }
    }

    private ServerScriptsConfigFile ensureValidActiveServer(ServerScriptsConfigFile config) {
        List<ServerProfileRecord> servers = config.servers();
        if (servers.isEmpty()) {
            return new ServerScriptsConfigFile("", List.of(), List.of());
        }
        String active = config.activeServerId();
        boolean found = active != null && servers.stream().anyMatch(s -> s.id().equals(active));
        String resolvedActive = found ? active : servers.get(0).id();
        List<ScriptDefinitionRecord> validScripts = config.scripts().stream()
                .filter(script -> servers.stream().anyMatch(s -> s.id().equals(script.serverId())))
                .toList();
        return new ServerScriptsConfigFile(resolvedActive, servers, validScripts);
    }

    private void writeJsonAtomically(Path target, Object value) {
        rejectSymlink(target.getParent());
        if (Files.exists(target)) rejectSymlink(target);
        Path tempFile = target.resolveSibling(target.getFileName() + ".tmp");
        try {
            Files.createDirectories(target.getParent());
            byte[] bytes = objectMapper.writeValueAsBytes(value);
            Files.write(tempFile, bytes, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            try {
                Files.move(tempFile, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (IOException atomicUnsupported) {
                Files.move(tempFile, target, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException exception) {
            throw new IllegalStateException("写入部署脚本持久化文件失败：" + target.getFileName(), exception);
        }
    }

    private void deleteLogQuietly(String runId) {
        try {
            Path logFile = resolveRunLogFile(runId);
            if (Files.exists(logFile) && !Files.isSymbolicLink(logFile)) {
                Files.deleteIfExists(logFile);
            }
        } catch (Exception ignored) {
            // 清理超限旧日志失败不阻断正常保存
        }
    }

    private static void rejectSymlink(Path path) {
        if (path != null && Files.isSymbolicLink(path)) {
            throw new IllegalArgumentException("部署脚本存储路径不允许为符号链接：" + path);
        }
    }
}
