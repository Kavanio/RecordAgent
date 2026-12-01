package butvan.agent.network.script;

import butvan.agent.network.annotation.ApiLog;
import butvan.agent.network.common.Result;
import butvan.agent.network.script.ServerScriptDtos.ScriptItemDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunCancelDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunDetailDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunSummaryDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptStreamEventDto;
import butvan.agent.network.script.ServerScriptDtos.SelectActiveServerRequest;
import butvan.agent.network.script.ServerScriptDtos.ServerProfileDto;
import butvan.agent.network.script.ServerScriptDtos.UpsertScriptRequest;
import butvan.agent.network.script.ServerScriptDtos.UpsertServerRequest;
import butvan.agent.network.script.ServerScriptDtos.WorkspaceSnapshotDto;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 部署端服务器与可执行脚本 HTTP / SSE 控制层。
 */
@Slf4j
@RestController
@CrossOrigin(origins = "*")
@RequestMapping("/agent/server-scripts")
@RequiredArgsConstructor
public class ServerScriptController {

    private final ServerScriptService service;

    @ApiLog("查询部署脚本工作台快照")
    @GetMapping("/workspace")
    public Result<WorkspaceSnapshotDto> getWorkspace() {
        return Result.success(service.getWorkspaceSnapshot());
    }

    @ApiLog("新增部署端服务器配置")
    @PostMapping("/servers")
    public Result<ServerProfileDto> createServer(@RequestBody UpsertServerRequest request) {
        return Result.success(service.createServer(request));
    }

    @ApiLog("更新部署端服务器配置")
    @PutMapping("/servers/{serverId}")
    public Result<ServerProfileDto> updateServer(
            @PathVariable String serverId,
            @RequestBody UpsertServerRequest request
    ) {
        return Result.success(service.updateServer(serverId, request));
    }

    @ApiLog("删除部署端服务器配置")
    @DeleteMapping("/servers/{serverId}")
    public Result<Void> deleteServer(@PathVariable String serverId) {
        service.deleteServer(serverId);
        return Result.success(null);
    }

    @ApiLog("切换当前部署端服务器")
    @PutMapping("/active-server")
    public Result<String> selectActiveServer(@RequestBody SelectActiveServerRequest request) {
        if (request == null || request.serverId() == null || request.serverId().isBlank()) {
            throw new IllegalArgumentException("请选择有效的部署端服务器");
        }
        return Result.success(service.selectActiveServer(request.serverId().strip()));
    }

    @ApiLog("新增可执行脚本配置")
    @PostMapping("/scripts")
    public Result<ScriptItemDto> createScript(@RequestBody UpsertScriptRequest request) {
        return Result.success(service.createScript(request));
    }

    @ApiLog("更新可执行脚本配置")
    @PutMapping("/scripts/{scriptId}")
    public Result<ScriptItemDto> updateScript(
            @PathVariable String scriptId,
            @RequestBody UpsertScriptRequest request
    ) {
        return Result.success(service.updateScript(scriptId, request));
    }

    @ApiLog("删除可执行脚本配置")
    @DeleteMapping("/scripts/{scriptId}")
    public Result<Void> deleteScript(@PathVariable String scriptId) {
        service.deleteScript(scriptId);
        return Result.success(null);
    }

    @ApiLog("手动执行部署脚本")
    @PostMapping("/scripts/{scriptId}/run")
    public Result<ScriptRunSummaryDto> triggerRun(@PathVariable String scriptId) {
        return Result.success(service.startManualRun(scriptId));
    }

    @ApiLog("查询脚本运行记录列表")
    @GetMapping("/runs")
    public Result<List<ScriptRunSummaryDto>> listRuns(
            @RequestParam(required = false) String serverId,
            @RequestParam(required = false) String scriptId
    ) {
        return Result.success(service.listRuns(serverId, scriptId));
    }

    @ApiLog("查询脚本运行详情与完整日志")
    @GetMapping("/runs/{runId}")
    public Result<ScriptRunDetailDto> getRunDetail(@PathVariable String runId) {
        return Result.success(service.getRunDetail(runId));
    }

    @ApiLog("停止正在运行的部署脚本")
    @PostMapping("/runs/{runId}/cancel")
    public Result<ScriptRunCancelDto> cancelRun(@PathVariable String runId) {
        return Result.success(service.cancelRun(runId));
    }

    @ApiLog("订阅部署脚本实时运行日志SSE流")
    @GetMapping(value = "/runs/{runId}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamRun(@PathVariable String runId) {
        SseEmitter emitter = new SseEmitter(0L);
        BlockingQueue<ScriptStreamEventDto> queue = new LinkedBlockingQueue<>();
        AtomicBoolean closed = new AtomicBoolean(false);
        AtomicReference<Runnable> unsubscribeRef = new AtomicReference<>(() -> {});

        Runnable unsubscribe = service.subscribeRun(runId, event -> {
            if (!closed.get()) {
                queue.offer(event);
            }
        });
        unsubscribeRef.set(unsubscribe);

        Thread sender = Thread.startVirtualThread(() -> {
            try {
                while (!Thread.currentThread().isInterrupted() && !closed.get()) {
                    ScriptStreamEventDto event = queue.take();
                    emitter.send(SseEmitter.event()
                            .name(event.type())
                            .data(event));
                    if ("status".equals(event.type()) && !"RUNNING".equals(event.summary().status())) {
                        closed.set(true);
                        return;
                    }
                }
            } catch (IOException | IllegalStateException exception) {
                log.debug("脚本日志 SSE 客户端已断开：runId={}", runId);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            } finally {
                closed.set(true);
                unsubscribeRef.get().run();
                emitter.complete();
            }
        });

        Runnable cleanup = () -> {
            if (closed.compareAndSet(false, true)) {
                unsubscribeRef.get().run();
                sender.interrupt();
            }
        };
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(ignored -> cleanup.run());
        return emitter;
    }
}
