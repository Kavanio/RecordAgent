import assert from 'node:assert/strict';
import { before, after, afterEach, test } from 'node:test';
import { startHarness, stopHarness, loadModule, mount } from '../../testing/harness.mjs';

let React, AssistantMessageItem, view;

before(async () => {
  ({ react: React } = await startHarness());
  ({ AssistantMessageItem } = await loadModule('/src/components/chat/AssistantMessageItem.tsx'));
});

after(stopHarness);

afterEach(async () => {
  await view?.unmount();
  view = null;
});

function buildMultiRoundBlocks(toolStatus = 'completed') {
  return [
    { id: 'b0', kind: 'thinking', content: '先搜索今天的新闻。' },
    { id: 'b1', kind: 'text', content: '我先搜一下今天的动态。' },
    {
      id: 'b2',
      kind: 'tool_group',
      tools: [
        {
          toolCallId: 'c1',
          toolName: 'web_search',
          command: '{"query":"AI news"}',
          output: 'result 1',
          status: toolStatus,
        },
        {
          toolCallId: 'c2',
          toolName: 'web_search',
          command: '{"query":"LLM"}',
          output: 'result 2',
          status: toolStatus,
        },
      ],
    },
    { id: 'b3', kind: 'text', content: '已经确认几条线索，继续读取本地笔记。' },
    {
      id: 'b4',
      kind: 'tool_group',
      tools: [
        {
          toolCallId: 'c3',
          toolName: 'read_file',
          command: 'notes.md',
          output: 'note body',
          status: 'completed',
        },
      ],
    },
    { id: 'b5', kind: 'text', content: '最终结论如下。' },
  ];
}

test('进行中实时按 ReAct 交错顺序展示，且思考块与工具组默认折叠可手动展开', async () => {
  const streamingMsg = {
    id: 'msg-streaming-react',
    role: 'assistant',
    content: '我先搜一下今天的动态。已经确认几条线索，继续读取本地笔记。最终结论如下。',
    createdAt: Date.now(),
    startTime: Date.now(),
    blocks: buildMultiRoundBlocks('running'),
  };

  view = await mount(React.createElement(AssistantMessageItem, {
    msg: streamingMsg,
    tokenUsageActive: false,
    onOpenTokenUsage() {},
  }));

  const fullText = document.body.textContent || '';
  const idxFirstText = fullText.indexOf('我先搜一下今天的动态。');
  const idxFirstGroup = fullText.indexOf('正在网页搜索（2 项）');
  const idxSecondText = fullText.indexOf('已经确认几条线索，继续读取本地笔记。');
  const idxSecondGroup = fullText.indexOf('已读取文件');
  const idxFinalText = fullText.indexOf('最终结论如下。');

  assert.ok(idxFirstText >= 0);
  assert.ok(idxFirstGroup > idxFirstText);
  assert.ok(idxSecondText > idxFirstGroup);
  assert.ok(idxSecondGroup > idxSecondText);
  assert.ok(idxFinalText > idxSecondGroup);

  const thinkingTrigger = [...document.querySelectorAll('button')]
    .find((btn) => /思考 \d+s/.test(btn.textContent || '') || btn.textContent?.includes('已思考'));
  assert.ok(thinkingTrigger);
  assert.equal(thinkingTrigger.getAttribute('aria-expanded'), 'false');

  const searchGroupTrigger = [...document.querySelectorAll('button')]
    .find((btn) => btn.textContent?.includes('正在网页搜索（2 项）'));
  assert.ok(searchGroupTrigger);
  assert.equal(searchGroupTrigger.getAttribute('aria-expanded'), 'false');

  await React.act(async () => {
    searchGroupTrigger.click();
  });
  assert.equal(searchGroupTrigger.getAttribute('aria-expanded'), 'true');
});

test('任务完成后前置思考与工具链统一折叠为总耗时，点击可展开查看完整交错过程', async () => {
  const completedMsg = {
    id: 'msg-completed-react',
    role: 'assistant',
    content: '最终结论如下。',
    createdAt: 1000,
    elapsedTime: 1578,
    status: 'COMPLETED',
    blocks: buildMultiRoundBlocks('completed'),
  };

  view = await mount(React.createElement(AssistantMessageItem, {
    msg: completedMsg,
    tokenUsageActive: false,
    onOpenTokenUsage() {},
  }));

  const summaryTrigger = [...document.querySelectorAll('button')]
    .find((btn) => btn.textContent?.includes('用时 26分钟 18秒'));
  assert.ok(summaryTrigger);
  assert.equal(summaryTrigger.getAttribute('aria-expanded'), 'false');

  const fullText = document.body.textContent || '';
  assert.ok(fullText.includes('最终结论如下。'));
  assert.ok(fullText.indexOf('用时 26分钟 18秒') < fullText.indexOf('最终结论如下。'));

  await React.act(async () => {
    summaryTrigger.click();
  });
  assert.equal(summaryTrigger.getAttribute('aria-expanded'), 'true');

  const searchGroupTrigger = [...document.querySelectorAll('button')]
    .find((btn) => btn.textContent?.includes('已网页搜索（2 次）'));
  assert.ok(searchGroupTrigger);
  assert.equal(searchGroupTrigger.getAttribute('aria-expanded'), 'false');

  await React.act(async () => {
    searchGroupTrigger.click();
  });
  assert.equal(searchGroupTrigger.getAttribute('aria-expanded'), 'true');
});

test('旧格式折叠面板同样默认收起并展示统一用时文案', async () => {
  const legacyMsg = {
    id: 'msg-legacy',
    role: 'assistant',
    content: '旧格式答复',
    reasoning: '旧思考链。',
    tools: [{ toolCallId: 't1', toolName: 'read_file', command: 'a.txt', status: 'completed', output: 'hi' }],
    createdAt: 1000,
    elapsedTime: 3,
    status: 'COMPLETED',
  };

  view = await mount(React.createElement(AssistantMessageItem, {
    msg: legacyMsg,
    tokenUsageActive: false,
    onOpenTokenUsage() {},
  }));

  const legacyTrigger = [...document.querySelectorAll('button')]
    .find((btn) => btn.textContent?.includes('用时 3 秒'));
  assert.ok(legacyTrigger);
  assert.equal(legacyTrigger.getAttribute('aria-expanded'), 'false');
});

test('多轮工具与思考夹杂时，两段阶段结论间合并为单条活动摘要并在分析结果时展示状态', async () => {
  const phasedStreamingMsg = {
    id: 'msg-phased-streaming',
    role: 'assistant',
    content: '我先排查后端配置。后端改好了，下面核对前端。',
    createdAt: Date.now(),
    startTime: Date.now(),
    blocks: [
      { id: 'b0', kind: 'text', content: '我先排查后端配置。' },
      { id: 'b1', kind: 'thinking', content: '读文件' },
      {
        id: 'b2',
        kind: 'tool_group',
        tools: [{ toolCallId: 'c1', toolName: 'readFile', command: 'a.java', status: 'completed', output: 'ok' }],
      },
      { id: 'b3', kind: 'thinking', content: '改文件并测试' },
      {
        id: 'b4',
        kind: 'tool_group',
        tools: [
          { toolCallId: 'c2', toolName: 'editFile', command: 'a.java', status: 'completed', output: 'ok' },
          { toolCallId: 'c3', toolName: 'custom_bash', command: 'mvn test', status: 'completed', output: 'ok' },
        ],
      },
      { id: 'b5', kind: 'text', content: '后端改好了，下面核对前端。' },
      {
        id: 'b6',
        kind: 'tool_group',
        tools: [{ toolCallId: 'c4', toolName: 'grepFiles', command: 'AgentResponse', status: 'completed', output: 'hit' }],
      },
      { id: 'b7', kind: 'thinking', content: '分析 grep 结果准备总结' },
    ],
  };

  view = await mount(React.createElement(AssistantMessageItem, {
    msg: phasedStreamingMsg,
    tokenUsageActive: false,
    onOpenTokenUsage() {},
  }));

  const buttons = [...document.querySelectorAll('button')];
  assert.ok(buttons.some((btn) => btn.textContent?.includes('已读取文件、编辑文件、运行命令（3 项）')));
  assert.ok(buttons.some((btn) => btn.textContent?.includes('已搜索内容 · 正在分析结果…')));
  // 中间穿插的思考均已吸收到阶段活动条，不再出现孤立的“已思考”或“思考中…”按钮
  assert.equal(buttons.some((btn) => btn.textContent?.includes('已思考') || btn.textContent?.includes('思考中')), false);
});

test('Agent 对话中运行部署脚本时渲染专属极简脚本终端卡，隐藏底层 JSON 并实时识别进度与日志', async () => {
  const scriptStreamingMsg = {
    id: 'msg-script-live',
    role: 'assistant',
    content: '正在为你运行更新项目的脚本。',
    createdAt: Date.now(),
    startTime: Date.now(),
    blocks: [
      { id: 'b0', kind: 'text', content: '正在为你运行更新项目的脚本。' },
      {
        id: 'b1',
        kind: 'tool_group',
        tools: [
          {
            toolCallId: 'call-script-1',
            toolName: 'script_run_trusted',
            command: '{"request":{"scriptId":"sc-1","scriptName":"更新项目的脚本"}}',
            output: '[2026-11-25T02:27:03Z] 开始执行脚本「更新项目的脚本」 (/Users/butvan/Desktop/test-deploy.sh)\n[1/2] git pull success\nWARN: cache skipped\n',
            status: 'running',
          },
        ],
      },
    ],
  };

  view = await mount(React.createElement(AssistantMessageItem, {
    msg: scriptStreamingMsg,
    tokenUsageActive: false,
    onOpenTokenUsage() {},
  }));

  const text = document.body.textContent || '';
  assert.match(text, /更新项目的脚本/);
  assert.match(text, /test-deploy\.sh/);
  assert.match(text, /执行中 50%/);
  assert.match(text, /\[1\/2\] git pull success/);
  assert.match(text, /WARN: cache skipped/);
  assert.doesNotMatch(text, /script_run_trusted/);
  assert.doesNotMatch(text, /"scriptId"/);
});

test('重载历史脚本失败结果时剥离内部诊断引导并保留报错日志展示', async () => {
  const reloadedFailedMsg = {
    id: 'msg-script-reloaded-fail',
    role: 'assistant',
    content: '报错原因已定位。',
    createdAt: Date.now(),
    blocks: [
      {
        id: 'b0',
        kind: 'tool_group',
        tools: [
          {
            toolCallId: 'call-script-2',
            toolName: 'script_run',
            command: '{"request":{"scriptId":"sc-2"}}',
            output: [
              'Error: 脚本名称: 构建后端服务',
              '所属服务器: macOS 本机服务器',
              '脚本路径: /opt/deploy/build.sh',
              '运行状态: FAILED (exit 1) · 耗时 420ms',
              '--- 输出日志 ---',
              '[2026-11-25T02:27:03Z] 开始执行脚本「构建后端服务」 (/opt/deploy/build.sh)',
              'ERROR: maven compile failed',
              '--- 诊断引导 ---',
              '检测到脚本执行异常（状态 FAILED，退出码 1）。请基于上方输出日志直接为用户总结：',
            ].join('\n'),
            status: 'failed',
          },
        ],
      },
      { id: 'b1', kind: 'text', content: '报错原因已定位。' },
    ],
  };

  view = await mount(React.createElement(AssistantMessageItem, {
    msg: reloadedFailedMsg,
    tokenUsageActive: false,
    onOpenTokenUsage() {},
  }));

  const text = document.body.textContent || '';
  assert.match(text, /构建后端服务/);
  assert.match(text, /build\.sh/);
  assert.match(text, /ERROR: maven compile failed/);
  assert.doesNotMatch(text, /诊断引导/);
  assert.doesNotMatch(text, /所属服务器:/);
});
