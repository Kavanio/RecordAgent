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

let domWindow, React, RecordPage, MessageProvider, fetchStub;
let mounted, container, analyzedPrompts, currentRecords, patchedCalls;

const tabs = [
  { id: 't-learn', name: '八股学习', systemKey: 'knowledge', sortOrder: 0 },
  { id: 't-read', name: '读书心得', systemKey: 'reading', sortOrder: 1 },
];

const todayStr = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

const initialRecords = () => ([
  {
    id: 'r1', recordDate: todayStr, type: 'learning', title: 'Redis 持久化机制',
    contentHtml: '<p>RDB 与 AOF</p>', contentText: '## RDB\n- **快照**\n- AOF 追加日志',
    tags: ['Redis', '后端'], tabId: 't-learn', source: 'manual', sourceReference: null,
    pinned: false, favorite: true, archived: false, trashedAt: null,
    weekYear: null, weekNumber: null, version: 1,
    createdAt: `${todayStr}T09:00:00Z`, updatedAt: `${todayStr}T09:00:00Z`,
  },
  {
    id: 'r2', recordDate: '2026-11-15', type: 'reading', title: '系统设计读后感',
    contentHtml: '<p>解耦与演进</p>', contentText: '系统架构的核心是清晰边界与演化能力。',
    tags: ['架构'], tabId: 't-read', source: 'manual', sourceReference: null,
    pinned: false, favorite: false, archived: false, trashedAt: null,
    weekYear: null, weekNumber: null, version: 1,
    createdAt: '2026-11-15T10:00:00Z', updatedAt: '2026-11-15T10:00:00Z',
  },
]);

before(async () => {
  ({ window: domWindow } = await startHarness());
  React = getReact();
  ({ RecordPage } = await loadModule('/src/components/record/RecordPage.tsx'));
  ({ MessageProvider } = await loadModule('/src/components/common/Message.tsx'));
  fetchStub = useFetchStub((url, init) => {
    if (url.pathname.endsWith('/records/tabs')) return jsonResponse(tabs);
    if (url.pathname.endsWith('/attachments')) return jsonResponse([]);
    if (url.pathname.endsWith('/flags') && init?.method === 'PATCH') {
      const body = JSON.parse(init.body);
      const id = url.pathname.split('/').slice(-2)[0];
      patchedCalls.push({ id, ...body });
      currentRecords = currentRecords.map((item) => item.id === id ? { ...item, ...body, version: item.version + 1 } : item);
      return jsonResponse(currentRecords.find((item) => item.id === id));
    }
    if (url.pathname.endsWith('/records')) return jsonResponse(currentRecords);
    throw new Error(`未预期请求：${url}`);
  });
});

after(async () => {
  fetchStub?.restore();
  await stopHarness();
});

beforeEach(async () => {
  currentRecords = initialRecords();
  analyzedPrompts = [];
  patchedCalls = [];
  mounted = await mount();
  container = mounted.container;
  await mounted.render(React.createElement(
    MessageProvider,
    null,
    React.createElement(RecordPage, { onAnalyzeWithAgent: (prompt) => analyzedPrompts.push(prompt) }),
  ));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
});

afterEach(async () => {
  await mounted?.unmount();
});

async function click(name) {
  const target = [...container.querySelectorAll('button')]
    .find((btn) => (btn.getAttribute('aria-label') || btn.textContent?.trim()) === name);
  assert.ok(target, `找不到按钮：${name}`);
  await act(async () => target.click());
}

test('展示知识脉搏指标、近 12 周写作点阵，并支持点选日期筛选', async () => {
  const pulse = container.querySelector('[aria-label="本周资料概况"]');
  assert.ok(pulse);
  assert.match(pulse.textContent, /沉淀篇数/);
  assert.match(pulse.textContent, /累计字数/);
  const grid = container.querySelector('[aria-label="近 12 周写作活跃点阵"]');
  assert.equal(grid.querySelectorAll('button').length, 84);

  const todayCell = grid.querySelector(`button[aria-label^="${todayStr}"]`);
  assert.ok(todayCell);
  await act(async () => todayCell.click());
  assert.match(container.textContent, /Redis 持久化机制/);
  assert.doesNotMatch(container.textContent, /系统设计读后感/);
  await click('清除日期');
  assert.match(container.textContent, /系统设计读后感/);
});

test('单击展开右侧速览阅读面板，支持翻篇、一键 AI 出题考考我与 Esc 关闭', async () => {
  await click('Redis 持久化机制');
  const reader = container.querySelector('[aria-label="资料速览面板"]');
  assert.ok(reader, '单击资料应展开右侧速览面板');
  assert.match(reader.textContent, /1 \/ 2/);

  await click('下一篇资料');
  assert.match(reader.textContent, /系统设计读后感/);
  assert.match(reader.textContent, /2 \/ 2/);

  await click('问 Agent');
  const quizBtn = [...reader.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent.includes('出题考考我'));
  assert.ok(quizBtn);
  await act(async () => quizBtn.click());
  assert.equal(analyzedPrompts.length, 1);
  assert.match(analyzedPrompts[0], /系统设计读后感/);
  assert.match(analyzedPrompts[0], /3 道追问或面试题/);

  await act(async () => domWindow.dispatchEvent(new domWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(container.querySelector('[aria-label="资料速览面板"]'), null);
});

test('支持置顶、仅看收藏、标签筛选、双视图切换与随机重温', async () => {
  await click('卡片视图');
  assert.equal(container.querySelector('[aria-label="卡片视图"]').getAttribute('aria-pressed'), 'true');
  await click('列表视图');

  await click('仅看收藏');
  assert.match(container.textContent, /Redis 持久化机制/);
  assert.doesNotMatch(container.textContent, /系统设计读后感/);
  await click('仅看收藏');

  // 置顶第一篇
  await click('置顶');
  assert.equal(patchedCalls.length, 1);
  assert.equal(patchedCalls[0].pinned, true);

  // 随机重温打开速览
  await click('随机重温');
  assert.ok(container.querySelector('[aria-label="资料速览面板"]'));
});
