import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { loadModule, startHarness, stopHarness } from '../../testing/harness.mjs';

let studio;

before(async () => {
  await startHarness();
  studio = await loadModule('/src/features/record/knowledgeStudioData.ts');
});

after(async () => {
  await stopHarness();
});

const makeEntry = (overrides = {}) => ({
  id: 'r1',
  recordDate: '2026-12-20',
  type: 'learning',
  title: 'Redis 持久化机制',
  contentHtml: '<p>RDB 与 AOF</p>',
  contentText: '## RDB\n- **快照备份**\n- AOF 追加日志',
  tags: ['Redis', '八股'],
  tabId: 'tab-1',
  source: 'manual',
  sourceReference: null,
  pinned: false,
  favorite: false,
  archived: false,
  trashedAt: null,
  weekYear: null,
  weekNumber: null,
  version: 1,
  createdAt: '2026-12-20T10:00:00Z',
  updatedAt: '2026-12-20T10:00:00Z',
  ...overrides,
});

const today = new Date('2026-12-20T12:00:00');

test('清理 Markdown 标记并计算阅读字数与耗时', () => {
  const plain = studio.cleanRecordExcerpt('## **标题**\n- [x] 第一条\n> 引用');
  assert.equal(plain, '标题 第一条 引用');
  const meta = studio.estimateReadingMeta('一'.repeat(760));
  assert.equal(meta.chars, 760);
  assert.equal(meta.minutesLabel, '约 2 分钟');
});

test('汇总知识脉搏指标与近 12 周写作活跃点阵', () => {
  const records = [
    makeEntry({ id: 'a', recordDate: '2026-12-20', favorite: true, pinned: true }),
    makeEntry({ id: 'b', recordDate: '2026-12-18', type: 'weekly_review', contentText: '复盘'.repeat(100) }),
    makeEntry({ id: 'c', recordDate: '2026-11-10', tags: ['算法'] }),
  ];
  const stats = studio.computeKnowledgeStats(records, today);
  assert.equal(stats.totalCount, 3);
  assert.equal(stats.weekCount, 2);
  assert.equal(stats.weekReviewCount, 1);
  assert.equal(stats.favoriteCount, 1);
  assert.equal(stats.pinnedCount, 1);

  const pulse = studio.buildWritingPulse(records, today, 12);
  assert.equal(pulse.length, 84);
  assert.ok(pulse.some((cell) => cell.date === '2026-12-18' && cell.level >= 3));
});

test('筛选、置顶优先与时间流分组准确工作', () => {
  const records = [
    makeEntry({ id: 'old-pin', recordDate: '2026-10-01', pinned: true, tags: ['核心'] }),
    makeEntry({ id: 'week-1', recordDate: '2026-12-19', favorite: true, tags: ['Redis'] }),
    makeEntry({ id: 'month-1', recordDate: '2026-12-03', tags: ['Redis'] }),
    makeEntry({ id: 'early-1', recordDate: '2026-09-12', tags: ['读书'] }),
  ];
  const grouped = studio.filterAndGroupRecords(records, { today });
  assert.deepEqual(grouped.groups.map((g) => g.key), ['pinned', 'week', 'month', 'earlier']);
  assert.equal(grouped.flat[0].id, 'old-pin');

  const favOnly = studio.filterAndGroupRecords(records, { onlyFavorites: true, today });
  assert.deepEqual(favOnly.flat.map((e) => e.id), ['week-1']);

  const byTag = studio.filterAndGroupRecords(records, { selectedTag: 'Redis', today });
  assert.equal(byTag.flat.length, 2);
});

test('随机重温优先抽取 3 天前历史资料，并生成结构化伴学提示词', () => {
  const records = [
    makeEntry({ id: 'recent', recordDate: '2026-12-19' }),
    makeEntry({ id: 'older', recordDate: '2026-12-01', title: 'JVM 垃圾回收' }),
  ];
  const picked = studio.pickRecallCandidate(records, today, 'recent', 0.1);
  assert.equal(picked.id, 'older');

  const prompt = studio.buildRecordAgentPrompt(picked, 'quiz');
  assert.match(prompt, /JVM 垃圾回收/);
  assert.match(prompt, /3 道追问或面试题/);
});
