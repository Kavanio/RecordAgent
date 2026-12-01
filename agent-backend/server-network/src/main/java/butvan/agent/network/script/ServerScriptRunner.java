package butvan.agent.network.script;

import butvan.agent.agents.tool.shell.CommandShell;
import butvan.agent.network.script.ServerScriptDtos.HostInfoDto;
import butvan.agent.network.script.ServerScriptModels.ScriptRunStatus;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

/**
 * 跨平台部署脚本执行器：使用参数化 {@link ProcessBuilder} 直接启动脚本解释器，
 * 关闭标准输入避免交互式 {@code pause} 挂起，并支持逐行流式输出与 UTF-8/GB18030 智能混合解码。
 */
@Slf4j
@Component
public class ServerScriptRunner {

    private static final Charset GB18030 = Charset.forName("GB18030");
    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            ".bat", ".cmd", ".ps1", ".sh", ".bash", ".zsh"
    );

    /** 可从外部主动取消的活动进程句柄。 */
    public static final class RunningProcessHandle {
        private final AtomicReference<Process> processRef = new AtomicReference<>();
        private final AtomicBoolean cancelled = new AtomicBoolean(false);

        void bind(Process process) {
            processRef.set(process);
            if (cancelled.get()) {
                terminateProcessTree(process);
            }
        }

        public boolean cancel() {
            boolean changed = cancelled.compareAndSet(false, true);
            Process process = processRef.get();
            if (process != null) {
                terminateProcessTree(process);
            }
            return changed;
        }

        public boolean isCancelled() {
            return cancelled.get();
        }
    }

    /** 脚本进程终态结果。 */
    public record ExecutionOutcome(
            ScriptRunStatus status,
            Integer exitCode,
            long durationMs,
            int lineCount,
            String failureReason
    ) {}

    /** 读取当前宿主机真实操作系统、架构、主机名与默认 Shell。 */
    public HostInfoDto currentHostInfo() {
        String osName = System.getProperty("os.name", "Unknown");
        String osArch = System.getProperty("os.arch", "unknown");
        String hostOs = normalizeOs(osName);
        String hostName = resolveHostName();
        return new HostInfoDto(
                hostOs,
                osName,
                osArch,
                hostName,
                CommandShell.displayName(),
                System.getProperty("user.dir", "")
        );
    }

    public String hostOs() {
        return normalizeOs(System.getProperty("os.name", ""));
    }

    static String normalizeOs(String osName) {
        String lower = osName == null ? "" : osName.toLowerCase(Locale.ROOT);
        if (lower.startsWith("windows")) return "windows";
        if (lower.contains("mac") || lower.contains("darwin")) return "macos";
        return "linux";
    }

    /** 校验用户配置的脚本路径格式与支持的脚本扩展名（保存时校验语法，执行时校验存在性）。 */
    public static String validateScriptPathSyntax(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) {
            throw new IllegalArgumentException("脚本路径不能为空");
        }
        String trimmed = rawPath.strip();
        if ((trimmed.startsWith("\"") && trimmed.endsWith("\""))
                || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
            trimmed = trimmed.substring(1, trimmed.length() - 1).strip();
        }
        if (trimmed.isEmpty() || containsControlChars(trimmed)) {
            throw new IllegalArgumentException("脚本路径包含非法字符");
        }
        String lower = trimmed.toLowerCase(Locale.ROOT);
        boolean matchedExt = ALLOWED_EXTENSIONS.stream().anyMatch(lower::endsWith);
        if (!matchedExt) {
            throw new IllegalArgumentException("仅支持配置 .bat、.cmd、.ps1、.sh、.bash、.zsh 脚本文件");
        }
        return trimmed;
    }

    /**
     * 启动并监控单个脚本执行，实时逐行回调输出并在取消或超时时清理整个进程树。
     */
    public ExecutionOutcome execute(
            String scriptPathStr,
            String configuredWorkingDir,
            String shellType,
            String charsetOption,
            Duration timeout,
            RunningProcessHandle handle,
            Consumer<String> lineConsumer
    ) {
        long startedNanos = System.nanoTime();
        String currentOs = hostOs();
        Path scriptFile;
        try {
            scriptFile = Path.of(validateScriptPathSyntax(scriptPathStr)).toAbsolutePath().normalize();
        } catch (InvalidPathException exception) {
            return new ExecutionOutcome(
                    ScriptRunStatus.FAILED, null, 0L, 0, "脚本路径在当前系统无法解析：" + scriptPathStr);
        }

        List<String> command;
        try {
            command = buildCommand(scriptFile, shellType, currentOs, System.getenv("ComSpec"), System.getenv("SystemRoot"));
        } catch (IllegalArgumentException exception) {
            return new ExecutionOutcome(
                    ScriptRunStatus.FAILED, null, 0L, 0, exception.getMessage());
        }

        if (!Files.exists(scriptFile) || !Files.isRegularFile(scriptFile)) {
            return new ExecutionOutcome(
                    ScriptRunStatus.FAILED, null, 0L, 0, "未找到脚本文件，请确认路径存在：" + scriptFile);
        }

        Path workDir = resolveWorkingDirectory(scriptFile, configuredWorkingDir);
        if (!Files.isDirectory(workDir)) {
            return new ExecutionOutcome(
                    ScriptRunStatus.FAILED, null, 0L, 0, "工作目录不存在：" + workDir);
        }

        Process process = null;
        CompletableFuture<Integer> readerFuture = null;
        try {
            ProcessBuilder builder = new ProcessBuilder(command);
            builder.directory(workDir.toFile());
            builder.redirectErrorStream(true);
            process = builder.start();
            handle.bind(process);

            // 立即关闭标准输入，避免批处理中的 pause / set /p 卡死后台进程
            try {
                process.getOutputStream().close();
            } catch (IOException ignored) {
                // 子进程瞬时结束时可安全忽略
            }

            Process runningProcess = process;
            readerFuture = CompletableFuture.supplyAsync(
                    () -> streamLines(runningProcess.getInputStream(), charsetOption, lineConsumer));

            boolean finished = process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS);
            long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
            if (!finished) {
                terminateProcessTree(process);
                int lines = awaitLineCount(readerFuture);
                if (handle.isCancelled()) {
                    return new ExecutionOutcome(ScriptRunStatus.CANCELLED, null, durationMs, lines, "脚本运行已手动停止");
                }
                return new ExecutionOutcome(
                        ScriptRunStatus.TIMED_OUT,
                        null,
                        durationMs,
                        lines,
                        "脚本执行超时（已超过 " + timeout.toSeconds() + " 秒上限），已终止进程树"
                );
            }

            int lines = awaitLineCount(readerFuture);
            int exitCode = process.exitValue();
            if (handle.isCancelled()) {
                return new ExecutionOutcome(ScriptRunStatus.CANCELLED, exitCode, durationMs, lines, "脚本运行已手动停止");
            }
            if (exitCode == 0) {
                return new ExecutionOutcome(ScriptRunStatus.SUCCEEDED, 0, durationMs, lines, null);
            }
            return new ExecutionOutcome(
                    ScriptRunStatus.FAILED, exitCode, durationMs, lines, "脚本退出码非零（exit " + exitCode + "）");
        } catch (InterruptedException exception) {
            handle.cancel();
            terminateProcessTree(process);
            int lines = awaitLineCount(readerFuture);
            Thread.currentThread().interrupt();
            long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
            return new ExecutionOutcome(ScriptRunStatus.CANCELLED, null, durationMs, lines, "脚本运行已取消");
        } catch (IOException exception) {
            terminateProcessTree(process);
            if (readerFuture != null) readerFuture.cancel(true);
            long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
            return new ExecutionOutcome(
                    ScriptRunStatus.FAILED, null, durationMs, 0, "启动脚本进程失败：" + exception.getMessage());
        }
    }

    /** 按脚本后缀与解释器偏好构建无拼接注入风险的命令参数列表。 */
    static List<String> buildCommand(
            Path scriptFile,
            String shellType,
            String currentOs,
            String comSpec,
            String systemRoot
    ) {
        String fileName = scriptFile.getFileName().toString().toLowerCase(Locale.ROOT);
        String normalizedShell = shellType == null || shellType.isBlank()
                ? "auto"
                : shellType.strip().toLowerCase(Locale.ROOT);

        boolean isBatOrCmd = fileName.endsWith(".bat") || fileName.endsWith(".cmd");
        boolean isPs1 = fileName.endsWith(".ps1");

        if ("cmd".equals(normalizedShell) || ("auto".equals(normalizedShell) && isBatOrCmd)) {
            if (!"windows".equals(currentOs)) {
                throw new IllegalArgumentException(
                        "当前连接的后端运行在 " + currentOs + " 系统，无法直接执行 Windows 批处理脚本（"
                                + scriptFile.getFileName() + "）。请确认已连接到 Windows 部署服务器后端。");
            }
            String cmdExe = (comSpec != null && !comSpec.isBlank())
                    ? comSpec.strip()
                    : (systemRoot != null && !systemRoot.isBlank())
                    ? Path.of(systemRoot, "System32", "cmd.exe").toString()
                    : "cmd.exe";
            return List.of(cmdExe, "/d", "/c", scriptFile.toString());
        }

        if ("powershell".equals(normalizedShell) || ("auto".equals(normalizedShell) && isPs1)) {
            if ("windows".equals(currentOs)) {
                String psExe = (systemRoot == null || systemRoot.isBlank())
                        ? "powershell.exe"
                        : Path.of(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe").toString();
                return List.of(psExe, "-NoLogo", "-NoProfile", "-NonInteractive",
                        "-ExecutionPolicy", "Bypass", "-File", scriptFile.toString());
            }
            return List.of("pwsh", "-NoLogo", "-NoProfile", "-NonInteractive", "-File", scriptFile.toString());
        }

        if ("windows".equals(currentOs)) {
            throw new IllegalArgumentException("Windows 主机不支持使用 Unix sh 执行该脚本，请选择 cmd 或 powershell");
        }
        if (fileName.endsWith(".bash")) {
            return List.of("bash", scriptFile.toString());
        }
        if (fileName.endsWith(".zsh")) {
            return List.of("zsh", scriptFile.toString());
        }
        return List.of("sh", scriptFile.toString());
    }

    /**
     * 按字节读取行并支持 UTF-8 优先、GB18030 自动回退解码，解决中文 Windows .bat 混合输出乱码问题。
     */
    static String decodeLineBytes(byte[] rawBytes, String charsetOption) {
        if (rawBytes == null || rawBytes.length == 0) return "";
        String mode = charsetOption == null ? "auto" : charsetOption.strip().toUpperCase(Locale.ROOT);
        if ("GBK".equals(mode) || "GB18030".equals(mode)) {
            return new String(rawBytes, GB18030);
        }
        if ("UTF-8".equals(mode)) {
            return new String(rawBytes, StandardCharsets.UTF_8);
        }
        CharsetDecoder strictUtf8 = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
        try {
            return strictUtf8.decode(ByteBuffer.wrap(rawBytes)).toString();
        } catch (CharacterCodingException exception) {
            return new String(rawBytes, GB18030);
        }
    }

    private static int streamLines(
            InputStream inputStream,
            String charsetOption,
            Consumer<String> lineConsumer
    ) {
        int lineCount = 0;
        ByteArrayOutputStream lineBuffer = new ByteArrayOutputStream(256);
        byte[] chunk = new byte[1024];
        try (InputStream in = inputStream) {
            int read;
            boolean skipNextLf = false;
            while ((read = in.read(chunk)) != -1) {
                for (int i = 0; i < read; i++) {
                    byte b = chunk[i];
                    if (skipNextLf) {
                        skipNextLf = false;
                        if (b == '\n') continue;
                    }
                    if (b == '\r' || b == '\n') {
                        if (b == '\r') skipNextLf = true;
                        String decoded = decodeLineBytes(lineBuffer.toByteArray(), charsetOption);
                        lineBuffer.reset();
                        lineCount++;
                        deliverSafely(lineConsumer, decoded + "\n");
                    } else {
                        lineBuffer.write(b);
                    }
                }
            }
            if (lineBuffer.size() > 0) {
                String decoded = decodeLineBytes(lineBuffer.toByteArray(), charsetOption);
                lineCount++;
                deliverSafely(lineConsumer, decoded + "\n");
            }
        } catch (IOException ignored) {
            // 进程结束或取消关闭流时正常退出
        }
        return lineCount;
    }

    private static void deliverSafely(Consumer<String> consumer, String lineWithNewline) {
        if (consumer == null) return;
        try {
            consumer.accept(lineWithNewline);
        } catch (RuntimeException exception) {
            log.debug("脚本流式日志回调处理异常：{}", exception.getMessage());
        }
    }

    private static int awaitLineCount(CompletableFuture<Integer> future) {
        if (future == null) return 0;
        try {
            return future.get(2, TimeUnit.SECONDS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            return 0;
        } catch (Exception ignored) {
            return 0;
        }
    }

    private static Path resolveWorkingDirectory(Path scriptFile, String configuredWorkingDir) {
        if (configuredWorkingDir != null && !configuredWorkingDir.isBlank()) {
            String stripped = configuredWorkingDir.strip();
            if (!containsControlChars(stripped)) {
                return Path.of(stripped).toAbsolutePath().normalize();
            }
        }
        Path parent = scriptFile.getParent();
        return parent != null ? parent : Path.of(System.getProperty("user.dir", ".")).toAbsolutePath().normalize();
    }

    private static void terminateProcessTree(Process process) {
        if (process == null || !process.isAlive()) return;
        process.descendants().forEach(descendant -> {
            if (descendant.isAlive()) descendant.destroy();
        });
        process.destroy();
        if (process.isAlive()) {
            try {
                process.waitFor(400, TimeUnit.MILLISECONDS);
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
            }
        }
        if (process.isAlive()) {
            process.descendants().forEach(descendant -> {
                if (descendant.isAlive()) descendant.destroyForcibly();
            });
            process.destroyForcibly();
        }
    }

    private static String resolveHostName() {
        String envComputer = System.getenv("COMPUTERNAME");
        if (envComputer != null && !envComputer.isBlank()) return envComputer.strip();
        String envHost = System.getenv("HOSTNAME");
        if (envHost != null && !envHost.isBlank()) return envHost.strip();
        try {
            return InetAddress.getLocalHost().getHostName();
        } catch (Exception ignored) {
            return "local-host";
        }
    }

    private static boolean containsControlChars(String value) {
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch < 0x20 || ch == 0x7f) return true;
        }
        return false;
    }
}
