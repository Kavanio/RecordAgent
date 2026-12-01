package butvan.agent.network.script;

import java.util.List;

/**
 * 部署端服务器与可执行脚本的本地持久化领域模型（不直接暴露为 HTTP DTO）。
 */
public final class ServerScriptModels {

    private ServerScriptModels() {}

    /** 脚本运行状态。 */
    public enum ScriptRunStatus {
        RUNNING,
        SUCCEEDED,
        FAILED,
        CANCELLED,
        TIMED_OUT
    }

    /** 触发来源：工作台手动执行或 Agent 对话触发。 */
    public enum ScriptTriggerSource {
        MANUAL,
        AGENT
    }

    /** ~/.butvan-agent/server-scripts/config.json 顶层结构。 */
    public record ServerScriptsConfigFile(
            String activeServerId,
            List<ServerProfileRecord> servers,
            List<ScriptDefinitionRecord> scripts
    ) {
        public ServerScriptsConfigFile {
            servers = servers == null ? List.of() : List.copyOf(servers);
            scripts = scripts == null ? List.of() : List.copyOf(scripts);
        }
    }

    /** 部署端服务器档案记录。 */
    public record ServerProfileRecord(
            String id,
            String name,
            String osType,
            String description,
            String defaultWorkDir,
            String createdAt,
            String updatedAt
    ) {}

    /** 单个可执行脚本定义记录。 */
    public record ScriptDefinitionRecord(
            String id,
            String serverId,
            String name,
            String description,
            String scriptPath,
            String workingDir,
            String shellType,
            String charset,
            int timeoutSeconds,
            boolean allowDirectAgentExecution,
            String createdAt,
            String updatedAt
    ) {}

    /** ~/.butvan-agent/server-scripts/runs/index.json 中的单次运行摘要记录。 */
    public record ScriptRunRecord(
            String runId,
            String scriptId,
            String scriptName,
            String serverId,
            String serverName,
            String scriptPath,
            String workingDir,
            ScriptTriggerSource triggerSource,
            String sessionId,
            ScriptRunStatus status,
            Integer exitCode,
            String startedAt,
            String finishedAt,
            Long durationMs,
            int lineCount,
            boolean logTruncated,
            String failureReason
    ) {}
}
