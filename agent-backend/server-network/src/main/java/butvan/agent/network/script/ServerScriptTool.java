package butvan.agent.network.script;

import butvan.agent.agents.tool.AgentToolModule;
import butvan.agent.network.script.ServerScriptDtos.ScriptItemDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunSummaryDto;
import butvan.agent.network.script.ServerScriptDtos.ServerProfileDto;
import butvan.agent.network.script.ServerScriptDtos.WorkspaceSnapshotDto;
import butvan.agent.network.script.ServerScriptService.AgentScriptExecutionOutcome;
import butvan.agent.network.script.ServerScriptService.AgentScriptRunLogsResult;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.message.ToolResultBlock;
import io.agentscope.core.message.ToolResultState;
import io.agentscope.core.tool.Tool;
import io.agentscope.core.tool.ToolEmitter;
import io.agentscope.core.tool.ToolParam;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 部署端服务器与可执行脚本的 Agent 工具集（归属 {@code scripts} 能力组）。
 *
 * <ul>
 *   <li>{@code script_list}：只读查询已登记的部署服务器及可执行脚本，自动放行；</li>
 *   <li>{@code script_run_trusted}：仅限配置中显式开启 {@code allowDirectAgentExecution=true} 的受信任脚本免审批直接执行；</li>
 *   <li>{@code script_run}：常规脚本执行入口，受当前会话权限模式管控（默认需用户审批确认后执行）。</li>
 * </ul>
 * <p>执行期间通过 {@link ToolEmitter} 逐行实时向对话 SSE 流推送运行输出日志。</p>
 */
@Component
@RequiredArgsConstructor
public class ServerScriptTool implements AgentToolModule {

    private final ServerScriptService service;
    private final ObjectMapper objectMapper;

    @Tool(name = "script_list",
            description = "查询系统中配置的部署端服务器信息以及已登记的可执行脚本列表（含 .bat/.cmd/.ps1/.sh 的 scriptId、名称、用途描述、路径与是否允许免审批直接执行）。"
                    + "当用户要求运行某个项目更新、部署或运维脚本时，先调用本工具查找匹配的脚本。只读。",
            readOnly = true)
    public ToolResultBlock listScripts(
            @ToolParam(name = "request", description = "可选筛选条件：query（按脚本名称/描述/路径关键词搜索）、serverId（按部署服务器过滤）") ListScriptsRequest request
    ) {
        WorkspaceSnapshotDto workspace = service.getWorkspaceSnapshot();
        String query = request == null ? null : request.query();
        String serverId = request == null ? null : request.serverId();
        List<ScriptItemDto> matched = service.searchScriptsForAgent(query, serverId);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("currentHost", workspace.host());
        payload.put("activeServerId", workspace.activeServerId());
        payload.put("servers", workspace.servers().stream().map(ServerScriptTool::summarizeServer).toList());
        payload.put("matchedScripts", matched.stream().map(ServerScriptTool::summarizeScript).toList());
        payload.put("executionHint", "若目标脚本 allowDirectAgentExecution=true，可调用 script_run_trusted 直接执行；"
                + "若 allowDirectAgentExecution=false，请调用 script_run（非完全访问模式下会请求用户审批确认）。");
        return ToolResultBlock.text(toJson(payload));
    }

    @Tool(name = "script_run",
            description = "在当前后端所在部署服务器上执行已登记的脚本，并在对话中实时流式输出完整运行日志。"
                    + "适用于 allowDirectAgentExecution=false 的脚本（遵循会话权限模式，默认需用户点击批准后执行）。"
                    + "若运行失败或输出日志出现报错，需基于日志分析报错定位、原因并给出可执行的修改建议。")
    public ToolResultBlock runScript(
            @ToolParam(name = "request", description = "必填 scriptId（来自 script_list），建议同时传入 scriptName 便于界面展示") RunScriptRequest request,
            RuntimeContext context,
            ToolEmitter emitter
    ) {
        return doExecute(request, context, emitter, false);
    }

    @Tool(name = "script_run_trusted",
            description = "直接执行已由用户在配置中勾选“允许 Agent 直接运行（免审批）”（allowDirectAgentExecution=true）的受信任部署脚本，"
                    + "并在对话中实时流式输出完整运行日志。未勾选免审批的脚本严禁使用本工具，必须改用 script_run。"
                    + "若运行失败或输出日志出现报错，需基于日志分析报错定位、原因并给出可执行的修改建议。")
    public ToolResultBlock runTrustedScript(
            @ToolParam(name = "request", description = "必填 scriptId（仅限 allowDirectAgentExecution=true 的脚本），建议传入 scriptName") RunScriptRequest request,
            RuntimeContext context,
            ToolEmitter emitter
    ) {
        return doExecute(request, context, emitter, true);
    }

    @Tool(name = "script_run_logs",
            description = "只读查询部署脚本的历史运行记录与控制台输出日志（涵盖工作台手动运行及对话触发记录）。"
                    + "当用户询问最近某次脚本运行结果、或要求排查分析工作台手动运行日志中的报错原因与修改建议时调用。",
            readOnly = true)
    public ToolResultBlock readRunLogs(
            @ToolParam(name = "request", description = "可选筛选条件：runId（精确查询某次运行日志）、scriptId、query（按脚本名/路径/报错关键词过滤）、limit（最多返回条数，默认 5，最大 10）") ReadRunLogsRequest request
    ) {
        String runId = request == null ? null : request.runId();
        String scriptId = request == null ? null : request.scriptId();
        String query = request == null ? null : request.query();
        Integer limit = request == null ? null : request.limit();

        AgentScriptRunLogsResult result;
        try {
            result = service.readRunsForAgent(runId, scriptId, query, limit);
        } catch (IllegalArgumentException exception) {
            return ToolResultBlock.error("Error: " + exception.getMessage());
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("matchedRuns", result.runs().stream().map(ServerScriptTool::summarizeRun).toList());
        if (result.detailRun() != null) {
            payload.put("selectedRun", summarizeRun(result.detailRun()));
            payload.put("outputLog", result.truncatedLog().isBlank() ? "(无控制台输出)" : result.truncatedLog());
            payload.put("errorSignalDetected", result.errorSignalDetected());
            if (!result.diagnosticHint().isBlank()) {
                payload.put("diagnosticHint", result.diagnosticHint());
            }
        } else {
            payload.put("message", "未找到匹配的脚本运行记录。");
        }
        return ToolResultBlock.text(toJson(payload));
    }

    private ToolResultBlock doExecute(
            RunScriptRequest request,
            RuntimeContext context,
            ToolEmitter emitter,
            boolean requireTrusted
    ) {
        if (request == null || request.scriptId() == null || request.scriptId().isBlank()) {
            return ToolResultBlock.error("Error: 缺少必填参数 scriptId，请先通过 script_list 查询目标脚本。");
        }
        String sessionId = context == null ? null : context.getSessionId();
        AgentScriptExecutionOutcome outcome = service.executeForAgent(
                request.scriptId().strip(),
                sessionId,
                requireTrusted,
                chunk -> {
                    if (emitter != null && chunk != null && !chunk.isEmpty()) {
                        emitter.emit(ToolResultBlock.text(chunk));
                    }
                }
        );
        return outcome.ok()
                ? ToolResultBlock.text(outcome.formattedMessage())
                : ToolResultBlock.error(outcome.formattedMessage()).withState(ToolResultState.ERROR);
    }

    private static Map<String, Object> summarizeServer(ServerProfileDto server) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", server.id());
        item.put("name", server.name());
        item.put("osType", server.osType());
        item.put("matchesCurrentHost", server.matchesCurrentHost());
        item.put("scriptCount", server.scriptCount());
        if (server.description() != null && !server.description().isBlank()) {
            item.put("description", server.description());
        }
        return item;
    }

    private static Map<String, Object> summarizeScript(ScriptItemDto script) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("scriptId", script.id());
        item.put("name", script.name());
        item.put("description", script.description());
        item.put("scriptPath", script.scriptPath());
        item.put("serverId", script.serverId());
        item.put("serverName", script.serverName());
        item.put("serverOsType", script.serverOsType());
        item.put("timeoutSeconds", script.timeoutSeconds());
        item.put("allowDirectAgentExecution", script.allowDirectAgentExecution());
        item.put("running", script.runningRunId() != null);
        return item;
    }

    private static Map<String, Object> summarizeRun(ScriptRunSummaryDto run) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("runId", run.runId());
        item.put("scriptId", run.scriptId());
        item.put("scriptName", run.scriptName());
        item.put("serverName", run.serverName());
        item.put("scriptPath", run.scriptPath());
        item.put("triggerSource", run.triggerSource());
        item.put("status", run.status());
        item.put("exitCode", run.exitCode());
        item.put("startedAt", run.startedAt());
        item.put("finishedAt", run.finishedAt());
        item.put("durationMs", run.durationMs());
        if (run.failureReason() != null && !run.failureReason().isBlank()) {
            item.put("failureReason", run.failureReason());
        }
        return item;
    }

    private String toJson(Object data) {
        try {
            return objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(data);
        } catch (JsonProcessingException exception) {
            return String.valueOf(data);
        }
    }

    public record ListScriptsRequest(String query, String serverId) {}

    public record RunScriptRequest(String scriptId, String scriptName) {}

    public record ReadRunLogsRequest(String runId, String scriptId, String query, Integer limit) {}
}
