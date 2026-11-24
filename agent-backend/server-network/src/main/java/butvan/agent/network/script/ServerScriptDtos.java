package butvan.agent.network.script;

import java.util.List;

/**
 * 部署端服务器与可执行脚本模块的 HTTP 请求/响应 DTO 定义。
 */
public final class ServerScriptDtos {

    private ServerScriptDtos() {}

    /** 当前连接的后端所在宿主机真实环境信息。 */
    public record HostInfoDto(
            String hostOs,
            String osName,
            String osArch,
            String hostName,
            String defaultShell,
            String workingDir
    ) {}

    /** 部署端服务器档案视图。 */
    public record ServerProfileDto(
            String id,
            String name,
            String osType,
            String description,
            String defaultWorkDir,
            int scriptCount,
            boolean matchesCurrentHost,
            String createdAt,
            String updatedAt
    ) {}

    /** 新建或更新部署端服务器请求。 */
    public record UpsertServerRequest(
            String name,
            String osType,
            String description,
            String defaultWorkDir
    ) {}

    /** 切换当前激活部署端服务器请求。 */
    public record SelectActiveServerRequest(String serverId) {}

    /** 可执行脚本列表项视图。 */
    public record ScriptItemDto(
            String id,
            String serverId,
            String serverName,
            String serverOsType,
            String name,
            String description,
            String scriptPath,
            String workingDir,
            String shellType,
            String charset,
            int timeoutSeconds,
            boolean allowDirectAgentExecution,
            String runningRunId,
            ScriptRunSummaryDto lastRun,
            String createdAt,
            String updatedAt
    ) {}

    /** 新建或更新脚本配置请求。 */
    public record UpsertScriptRequest(
            String serverId,
            String name,
            String description,
            String scriptPath,
            String workingDir,
            String shellType,
            String charset,
            Integer timeoutSeconds,
            Boolean allowDirectAgentExecution
    ) {}

    /** 脚本运行记录摘要。 */
    public record ScriptRunSummaryDto(
            String runId,
            String scriptId,
            String scriptName,
            String serverId,
            String serverName,
            String scriptPath,
            String workingDir,
            String triggerSource,
            String sessionId,
            String status,
            Integer exitCode,
            String startedAt,
            String finishedAt,
            Long durationMs,
            int lineCount,
            boolean logTruncated,
            String failureReason
    ) {}

    /** 包含完整输出日志的单次运行详情。 */
    public record ScriptRunDetailDto(
            ScriptRunSummaryDto summary,
            String output
    ) {}

    /** 工作台首屏聚合快照。 */
    public record WorkspaceSnapshotDto(
            HostInfoDto host,
            String activeServerId,
            List<ServerProfileDto> servers,
            List<ScriptItemDto> scripts,
            List<ScriptRunSummaryDto> recentRuns
    ) {}

    /** 取消正在运行的脚本响应。 */
    public record ScriptRunCancelDto(
            String runId,
            boolean accepted,
            String status
    ) {}

    /** SSE 流式运行事件载荷。 */
    public record ScriptStreamEventDto(
            String type,
            ScriptRunSummaryDto summary,
            String chunk
    ) {}
}
