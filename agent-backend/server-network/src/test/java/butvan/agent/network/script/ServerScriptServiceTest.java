package butvan.agent.network.script;

import butvan.agent.agents.storage.AgentStorageProperties;
import butvan.agent.network.script.ServerScriptDtos.ScriptItemDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptRunSummaryDto;
import butvan.agent.network.script.ServerScriptDtos.ScriptStreamEventDto;
import butvan.agent.network.script.ServerScriptDtos.ServerProfileDto;
import butvan.agent.network.script.ServerScriptDtos.UpsertScriptRequest;
import butvan.agent.network.script.ServerScriptDtos.UpsertServerRequest;
import butvan.agent.network.script.ServerScriptDtos.WorkspaceSnapshotDto;
import butvan.agent.network.script.ServerScriptService.AgentScriptExecutionOutcome;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ServerScriptServiceTest {

    @TempDir
    Path tempDir;

    @Test
    void decodesUtf8AndGb18030LinesAutomaticallyWithoutGarbling() {
        byte[] utf8Bytes = "正在拉取最新代码...".getBytes(StandardCharsets.UTF_8);
        byte[] gbkBytes = "更新Windows服务成功！".getBytes(Charset.forName("GB18030"));

        assertEquals("正在拉取最新代码...", ServerScriptRunner.decodeLineBytes(utf8Bytes, "auto"));
        assertEquals("更新Windows服务成功！", ServerScriptRunner.decodeLineBytes(gbkBytes, "auto"));
    }

    @Test
    void buildsWindowsBatchAndPowerShellCommandsSafely() {
        List<String> batCmd = ServerScriptRunner.buildCommand(
                Path.of("D:\\deploy\\update project.bat"),
                "auto",
                "windows",
                "C:\\Windows\\System32\\cmd.exe",
                "C:\\Windows"
        );
        assertEquals(List.of("C:\\Windows\\System32\\cmd.exe", "/d", "/c", "D:\\deploy\\update project.bat"), batCmd);

        assertThrows(IllegalArgumentException.class, () -> ServerScriptRunner.buildCommand(
                Path.of("/tmp/update.bat"),
                "auto",
                "macos",
                null,
                null
        ));
    }

    @Test
    void managesServersScriptsAndStreamsRealExecutionLogs() throws Exception {
        AgentStorageProperties storage = new AgentStorageProperties(tempDir);
        ServerScriptStore store = new ServerScriptStore(storage);
        ServerScriptRunner runner = new ServerScriptRunner();
        ServerScriptService service = new ServerScriptService(store, runner);

        WorkspaceSnapshotDto initial = service.getWorkspaceSnapshot();
        assertEquals(1, initial.servers().size());
        assertFalse(initial.activeServerId().isBlank());

        ServerProfileDto winServer = service.createServer(new UpsertServerRequest(
                "Windows 生产机", "windows", "主业务部署机", ""
        ));
        assertEquals(winServer.id(), service.getWorkspaceSnapshot().activeServerId());

        boolean isWin = "windows".equals(runner.hostOs());
        Path scriptFile = tempDir.resolve(isWin ? "deploy-test.bat" : "deploy-test.sh");
        if (isWin) {
            Files.writeString(scriptFile, "@echo off\r\necho step-1-pull\r\necho step-2-restart\r\n", StandardCharsets.UTF_8);
        } else {
            Files.writeString(scriptFile, "#!/bin/sh\necho step-1-pull\necho step-2-restart\n", StandardCharsets.UTF_8);
        }

        ScriptItemDto createdScript = service.createScript(new UpsertScriptRequest(
                initial.servers().get(0).id(),
                "更新项目脚本",
                "拉取最新代码并重启项目",
                scriptFile.toString(),
                tempDir.toString(),
                "auto",
                "auto",
                30,
                false
        ));

        // 未勾选免审批时拒绝 trusted 通道
        AgentScriptExecutionOutcome rejected = service.executeForAgent(
                createdScript.id(), "sess-1", true, ignored -> {});
        assertFalse(rejected.ok());
        assertTrue(rejected.formattedMessage().contains("未开启"));

        // 开启免审批后可通过 trusted 通道实时流式收集每行输出
        ScriptItemDto trustedScript = service.updateScript(createdScript.id(), new UpsertScriptRequest(
                createdScript.serverId(),
                createdScript.name(),
                createdScript.description(),
                createdScript.scriptPath(),
                createdScript.workingDir(),
                createdScript.shellType(),
                createdScript.charset(),
                30,
                true
        ));
        assertTrue(trustedScript.allowDirectAgentExecution());

        List<String> streamedChunks = new ArrayList<>();
        AgentScriptExecutionOutcome agentOutcome = service.executeForAgent(
                trustedScript.id(), "sess-1", true, streamedChunks::add);
        assertTrue(agentOutcome.ok(), agentOutcome.formattedMessage());
        String joinedStream = String.join("", streamedChunks);
        assertTrue(joinedStream.contains("step-1-pull"));
        assertTrue(joinedStream.contains("step-2-restart"));

        // 手动异步触发 + SSE 订阅同样能收到完整日志与终态
        ScriptRunSummaryDto manualRun = service.startManualRun(trustedScript.id());
        assertNotNull(manualRun.runId());
        CountDownLatch finishedLatch = new CountDownLatch(1);
        List<ScriptStreamEventDto> sseEvents = new CopyOnWriteArrayList<>();
        Runnable unsubscribe = service.subscribeRun(manualRun.runId(), event -> {
            sseEvents.add(event);
            if ("status".equals(event.type()) && !"RUNNING".equals(event.summary().status())) {
                finishedLatch.countDown();
            }
        });
        assertTrue(finishedLatch.await(10, TimeUnit.SECONDS));
        unsubscribe.run();

        String fullLog = service.getRunDetail(manualRun.runId()).output();
        assertTrue(fullLog.contains("step-1-pull"));
        assertTrue(fullLog.contains("step-2-restart"));
        assertEquals(2, service.listRuns(null, trustedScript.id()).size());
    }
}
