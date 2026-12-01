import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import {
  act,
  getReact,
  jsonResponse,
  loadModule,
  mount,
  startHarness,
  stopHarness,
  useFetchStub,
} from '../../testing/harness.mjs';

let ServerScriptPage, MessageProvider, view, stub, workspaceState, createdPayloads;

before(async () => {
  await startHarness();
  ({ ServerScriptPage } = await loadModule('/src/components/script/ServerScriptPage.tsx'));
  ({ MessageProvider } = await loadModule('/src/components/common/Message.tsx'));
});

after(stopHarness);

beforeEach(() => {
  createdPayloads = [];
  workspaceState = {
    host: {
      hostOs: 'windows',
      osName: 'Windows Server 2022',
      osArch: 'amd64',
      hostName: 'WIN-DEPLOY-01',
      defaultShell: 'Windows PowerShell',
      workingDir: 'D:\\butvan',
    },
    activeServerId: 'srv-win',
    servers: [
      {
        id: 'srv-win',
        name: 'Windows 部署服务器',
        osType: 'windows',
        description: '生产环境部署机',
        defaultWorkDir: 'D:\\deploy',
        scriptCount: 1,
        matchesCurrentHost: true,
        createdAt: '2026-11-24T08:00:00Z',
        updatedAt: '2026-11-24T08:00:00Z',
      },
    ],
    scripts: [
      {
        id: 'scr-update',
        serverId: 'srv-win',
        serverName: 'Windows 部署服务器',
        serverOsType: 'windows',
        name: '更新项目的 bat 脚本',
        description: '拉取最新代码并重启前端与后端',
        scriptPath: 'D:\\deploy\\update-project.bat',
        workingDir: 'D:\\deploy',
        shellType: 'auto',
        charset: 'auto',
        timeoutSeconds: 300,
        allowDirectAgentExecution: true,
        runningRunId: null,
        lastRun: null,
        createdAt: '2026-11-24T08:00:00Z',
        updatedAt: '2026-11-24T08:00:00Z',
      },
    ],
    recentRuns: [],
  };

  stub = useFetchStub(async (url, init) => {
    const method = init?.method ?? 'GET';
    if (url.pathname === '/agent/server-scripts/workspace' && method === 'GET') {
      return jsonResponse(workspaceState);
    }
    if (url.pathname === '/agent/server-scripts/scripts' && method === 'POST') {
      const body = JSON.parse(init.body);
      createdPayloads.push(body);
      const added = {
        id: 'scr-new',
        serverId: body.serverId,
        serverName: 'Windows 部署服务器',
        serverOsType: 'windows',
        name: body.name,
        description: body.description || '',
        scriptPath: body.scriptPath,
        workingDir: body.workingDir || '',
        shellType: body.shellType || 'auto',
        charset: body.charset || 'auto',
        timeoutSeconds: body.timeoutSeconds || 300,
        allowDirectAgentExecution: Boolean(body.allowDirectAgentExecution),
        runningRunId: null,
        lastRun: null,
        createdAt: '2026-11-24T08:05:00Z',
        updatedAt: '2026-11-24T08:05:00Z',
      };
      workspaceState = {
        ...workspaceState,
        scripts: [...workspaceState.scripts, added],
      };
      return jsonResponse(added);
    }
    if (url.pathname === '/agent/server-scripts/scripts/scr-update/run' && method === 'POST') {
      const runSummary = {
        runId: 'srun_1001',
        scriptId: 'scr-update',
        scriptName: '更新项目的 bat 脚本',
        serverId: 'srv-win',
        serverName: 'Windows 部署服务器',
        scriptPath: 'D:\\deploy\\update-project.bat',
        workingDir: 'D:\\deploy',
        triggerSource: 'MANUAL',
        sessionId: null,
        status: 'RUNNING',
        exitCode: null,
        startedAt: '2026-11-24T08:10:00Z',
        finishedAt: null,
        durationMs: 120,
        lineCount: 0,
        logTruncated: false,
        failureReason: null,
      };
      return jsonResponse(runSummary);
    }
    if (url.pathname === '/agent/server-scripts/runs/srun_1001/stream' && method === 'GET') {
      const doneSummary = {
        runId: 'srun_1001',
        scriptId: 'scr-update',
        scriptName: '更新项目的 bat 脚本',
        serverId: 'srv-win',
        serverName: 'Windows 部署服务器',
        scriptPath: 'D:\\deploy\\update-project.bat',
        workingDir: 'D:\\deploy',
        triggerSource: 'MANUAL',
        sessionId: null,
        status: 'SUCCEEDED',
        exitCode: 0,
        startedAt: '2026-11-24T08:10:00Z',
        finishedAt: '2026-11-24T08:10:02Z',
        durationMs: 2100,
        lineCount: 2,
        logTruncated: false,
        failureReason: null,
      };
      workspaceState = {
        ...workspaceState,
        recentRuns: [doneSummary],
      };
      const frames = [
        `event: snapshot\ndata: ${JSON.stringify({ type: 'snapshot', summary: { ...doneSummary, status: 'RUNNING' }, chunk: '[开始执行] D:\\deploy\\update-project.bat\n' })}\n\n`,
        `event: log\ndata: ${JSON.stringify({ type: 'log', summary: { ...doneSummary, status: 'RUNNING' }, chunk: '正在拉取最新代码并重启服务...\n项目更新完成！\n' })}\n\n`,
        `event: status\ndata: ${JSON.stringify({ type: 'status', summary: doneSummary, chunk: '' })}\n\n`,
      ].join('');
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(frames));
          controller.close();
        },
      });
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    return jsonResponse(null, 404);
  });
});

afterEach(async () => {
  await view?.unmount();
  stub.restore();
});

async function renderPage() {
  const React = getReact();
  view = await mount(
    React.createElement(
      MessageProvider,
      null,
      React.createElement(ServerScriptPage, { onOpenSettings() {} }),
    ),
  );
}

async function clickButton(label) {
  const btn = [...document.querySelectorAll('button')].find(
    (node) => node.textContent?.trim() === label,
  );
  assert.ok(btn, `找不到按钮：${label}`);
  await act(async () => btn.click());
}

test('展示部署端服务器与已登记 bat 脚本，点击运行后滑出浅色抽屉并通过 SSE 实时输出完整日志', async () => {
  await renderPage();
  assert.match(view.text(), /当前后端 · Windows/);
  assert.match(view.text(), /更新项目的 bat 脚本/);
  assert.match(view.text(), /Agent 免审批/);

  await clickButton('运行');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

  const bodyText = document.body.textContent || '';
  assert.match(bodyText, /正在拉取最新代码并重启服务/);
  assert.match(bodyText, /项目更新完成/);
  assert.match(bodyText, /运行成功/);
  assert.match(bodyText, /exit 0/);
});

test('支持通过右侧抽屉配置新的 bat 脚本路径，低频运行参数默认折叠', async () => {
  await renderPage();
  await clickButton('配置脚本');

  const nameInput = document.querySelector('#script-name-input');
  const pathInput = document.querySelector('#script-path-input');
  assert.ok(nameInput);
  assert.ok(pathInput);
  assert.equal(document.querySelector('#script-workdir-input'), null);

  await clickButton('高级选项');
  assert.ok(document.querySelector('#script-workdir-input'));

  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(
      nameInput,
      '清理日志批处理',
    );
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(
      pathInput,
      'D:\\deploy\\clean-logs.bat',
    );
    pathInput.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await clickButton('添加脚本');
  assert.equal(createdPayloads.length, 1);
  assert.equal(createdPayloads[0].name, '清理日志批处理');
  assert.equal(createdPayloads[0].scriptPath, 'D:\\deploy\\clean-logs.bat');
  assert.match(view.text(), /清理日志批处理/);
});
