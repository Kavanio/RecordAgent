package butvan.agent.network.script;

import butvan.agent.agents.storage.AgentStorageProperties;
import butvan.agent.network.script.ServerScriptDtos.ScriptItemDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunSummaryDto;
import butvan.agent.network.script.ServerScriptDtos.UpsertScriptRequest;
import butvan.agent.network.script.ServerScriptTool.ListScriptsRequest;
import butvan.agent.network.script.ServerScriptTool.ReadRunLogsRequest;
import butvan.agent.network.script.ServerScriptTool.RunScriptRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.agentscope.core.agent.RuntimeContext;
import io.agentscope.core.message.TextBlock;
import io.agentscope.core.message.ToolResultBlock;
import io.agentscope.core.message.ToolResultState;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ServerScriptToolTest {

    @TempDir
    Path tempDir;

    @Test
    void searchesConfiguredScriptsAndEmitsLiveChunksViaToolEmitter() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        AgentStorageProperties storage = new AgentStorageProperties(tempDir);
        ServerScriptRunner runner = new ServerScriptRunner();
        ServerScriptService service = new ServerScriptService(new ServerScriptStore(storage), runner);
        ServerScriptTool tool = new ServerScriptTool(service, mapper);

        boolean isWin = "windows".equals(runner.hostOs());
        Path scriptFile = tempDir.resolve(isWin ? "update-app.bat" : "update-app.sh");
        Files.writeString(
                scriptFile,
                isWin ? "@echo off\r\necho git pull ok\r\necho build ok\r\n" : "#!/bin/sh\necho git pull ok\necho build ok\n",
                StandardCharsets.UTF_8
        );

        String defaultServerId = service.getWorkspaceSnapshot().activeServerId();
        ScriptItemDto created = service.createScript(new UpsertScriptRequest(
                defaultServerId,
                "更新项目的脚本",
                "拉取代码并重新构建部署",
                scriptFile.toString(),
                tempDir.toString(),
                "auto",
                "auto",
                30,
                true
        ));

        ToolResultBlock listResult = tool.listScripts(new ListScriptsRequest("更新项目", null));
        String listJson = extractText(listResult);
        JsonNode root = mapper.readTree(listJson);
        assertEquals(1, root.path("matchedScripts").size());
        assertEquals(created.id(), root.path("matchedScripts").get(0).path("scriptId").asText());
        assertTrue(root.path("matchedScripts").get(0).path("allowDirectAgentExecution").asBoolean());

        List<String> emittedDeltas = new ArrayList<>();
        RuntimeContext ctx = RuntimeContext.builder().userId("local-default").sessionId("chat-1").build();
        ToolResultBlock runResult = tool.runTrustedScript(
                new RunScriptRequest(created.id(), created.name()),
                ctx,
                block -> emittedDeltas.add(extractText(block))
        );

        assertNotEquals(ToolResultState.ERROR, runResult.getState());
        String streamed = String.join("", emittedDeltas);
        assertTrue(streamed.contains("git pull ok"));
        assertTrue(streamed.contains("build ok"));
        String finalText = extractText(runResult);
        assertTrue(finalText.contains("SUCCEEDED"));
        assertFalse(finalText.contains("--- 诊断引导 ---"));
    }

    @Test
    void attachesDiagnosticGuidanceOnFailureAndReadsManualRunLogs() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        AgentStorageProperties storage = new AgentStorageProperties(tempDir);
        ServerScriptRunner runner = new ServerScriptRunner();
        ServerScriptService service = new ServerScriptService(new ServerScriptStore(storage), runner);
        ServerScriptTool tool = new ServerScriptTool(service, mapper);

        boolean isWin = "windows".equals(runner.hostOs());
        Path failScript = tempDir.resolve(isWin ? "fail-build.bat" : "fail-build.sh");
        Files.writeString(
                failScript,
                isWin
                        ? "@echo off\r\necho [1/2] starting build\r\necho ERROR: maven compile failed\r\nexit /b 1\r\n"
                        : "#!/bin/sh\necho '[1/2] starting build'\necho 'ERROR: maven compile failed' >&2\nexit 1\n",
                StandardCharsets.UTF_8
        );

        Path softErrorScript = tempDir.resolve(isWin ? "soft-err.bat" : "soft-err.sh");
        Files.writeString(
                softErrorScript,
                isWin
                        ? "@echo off\r\necho ERROR: optional hook failed\r\nexit /b 0\r\n"
                        : "#!/bin/sh\necho 'ERROR: optional hook failed'\nexit 0\n",
                StandardCharsets.UTF_8
        );

        String defaultServerId = service.getWorkspaceSnapshot().activeServerId();
        ScriptItemDto failItem = service.createScript(new UpsertScriptRequest(
                defaultServerId, "构建后端服务", "执行构建", failScript.toString(),
                tempDir.toString(), "auto", "auto", 30, true
        ));
        ScriptItemDto softItem = service.createScript(new UpsertScriptRequest(
                defaultServerId, "可选钩子脚本", "测试零退出码报错提示", softErrorScript.toString(),
                tempDir.toString(), "auto", "auto", 30, true
        ));

        RuntimeContext ctx = RuntimeContext.builder().userId("local-default").sessionId("chat-err").build();
        ToolResultBlock failResult = tool.runTrustedScript(
                new RunScriptRequest(failItem.id(), failItem.name()), ctx, null);
        assertEquals(ToolResultState.ERROR, failResult.getState());
        String failText = extractText(failResult);
        assertTrue(failText.contains("maven compile failed"));
        assertTrue(failText.contains("--- 诊断引导 ---"));
        assertTrue(failText.contains("报错定位"));
        assertTrue(failText.contains("修改或排查建议"));

        ToolResultBlock softResult = tool.runTrustedScript(
                new RunScriptRequest(softItem.id(), softItem.name()), ctx, null);
        assertNotEquals(ToolResultState.ERROR, softResult.getState());
        String softText = extractText(softResult);
        assertTrue(softText.contains("--- 诊断引导 ---"));
        assertTrue(softText.contains("退出码 0"));

        // 通过 script_run_logs 按关键字读取最近失败运行记录
        ToolResultBlock logsResult = tool.readRunLogs(new ReadRunLogsRequest(null, failItem.id(), null, 5));
        assertNotEquals(ToolResultState.ERROR, logsResult.getState());
        JsonNode logsRoot = mapper.readTree(extractText(logsResult));
        assertEquals(1, logsRoot.path("matchedRuns").size());
        assertEquals("FAILED", logsRoot.path("selectedRun").path("status").asText());
        assertTrue(logsRoot.path("outputLog").asText().contains("maven compile failed"));
        assertTrue(logsRoot.path("errorSignalDetected").asBoolean());
        assertTrue(logsRoot.path("diagnosticHint").asText().contains("原因分析"));

        // 按精确 runId 读取
        ScriptRunSummaryDto storedRun = service.listRuns(null, failItem.id()).get(0);
        ToolResultBlock byIdResult = tool.readRunLogs(new ReadRunLogsRequest(storedRun.runId(), null, null, null));
        JsonNode byIdRoot = mapper.readTree(extractText(byIdResult));
        assertEquals(storedRun.runId(), byIdRoot.path("selectedRun").path("runId").asText());
        assertTrue(byIdRoot.path("outputLog").asText().contains("maven compile failed"));
    }

    private static String extractText(ToolResultBlock block) {
        StringBuilder sb = new StringBuilder();
        if (block.getOutput() != null) {
            block.getOutput().forEach(item -> {
                if (item instanceof TextBlock tb && tb.getText() != null) {
                    sb.append(tb.getText());
                }
            });
        }
        return sb.toString();
    }
}
