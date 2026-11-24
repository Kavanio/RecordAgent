package butvan.agent.network.script;

import butvan.agent.agents.storage.AgentStorageProperties;
import butvan.agent.network.script.ServerScriptDtos.ScriptItemDto;
import butvan.agent.network.script.ServerScriptDtos.UpsertScriptRequest;
import butvan.agent.network.script.ServerScriptTool.ListScriptsRequest;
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
        assertTrue(extractText(runResult).contains("SUCCEEDED"));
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
