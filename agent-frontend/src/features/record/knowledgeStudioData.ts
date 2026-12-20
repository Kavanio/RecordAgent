import type { RecordEntry, RecordType } from '../../types/record';

export type RecordSortMode = 'date' | 'updated' | 'length';
export type RecordViewMode = 'list' | 'grid';
export type RecordAgentIntent = 'quiz' | 'outline' | 'extend';

export interface KnowledgeStats {
  totalCount: number;
  totalChars: number;
  weekCount: number;
  weekReviewCount: number;
  favoriteCount: number;
  pinnedCount: number;
  activeDaysLast14: number;
}

export interface WritingPulseCell {
  date: string;
  count: number;
  chars: number;
  level: 0 | 1 | 2 | 3 | 4;
  weekday: number;
}

export interface RecordSectionGroup {
  key: 'pinned' | 'week' | 'month' | 'earlier' | 'all';
  label: string;
  entries: RecordEntry[];
}

export interface ReadingMeta {
  chars: number;
  minutesLabel: string;
}

const formatDate = (date: Date) => (
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
);

export function mondayOf(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

/** 去除常见 Markdown 标记，便于计算有效字数与干净的预览摘要。 */
export function stripMarkdownSyntax(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|```/g, ' '))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s+/gm, '')
    .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanRecordExcerpt(text: string, maxLength = 120): string {
  const plain = stripMarkdownSyntax(text || '');
  if (!plain) return '暂无正文';
  return plain.length > maxLength ? `${plain.slice(0, maxLength).trimEnd()}…` : plain;
}

export function estimateReadingMeta(text: string): ReadingMeta {
  const plain = stripMarkdownSyntax(text || '');
  const chars = plain.replace(/\s+/g, '').length;
  if (chars <= 0) return { chars: 0, minutesLabel: '暂无正文' };
  const minutes = Math.max(1, Math.round(chars / 380));
  return {
    chars,
    minutesLabel: chars < 180 ? '<1 分钟' : `约 ${minutes} 分钟`,
  };
}

export function formatCompactChars(chars: number): string {
  if (chars >= 10000) return `${(chars / 10000).toFixed(1)}万`;
  if (chars >= 1000) return `${(chars / 1000).toFixed(1)}k`;
  return String(chars);
}

/** 计算知识库脉搏核心指标：篇数、累计字数、本周新增、周复盘与近期活跃天数。 */
export function computeKnowledgeStats(records: RecordEntry[], today: Date): KnowledgeStats {
  const todayKey = formatDate(today);
  const weekStartKey = formatDate(mondayOf(today));
  const twoWeeksAgo = new Date(today);
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 13);
  const twoWeeksKey = formatDate(twoWeeksAgo);

  let totalChars = 0;
  let weekCount = 0;
  let weekReviewCount = 0;
  let favoriteCount = 0;
  let pinnedCount = 0;
  const activeRecentDays = new Set<string>();

  for (const entry of records) {
    totalChars += estimateReadingMeta(entry.contentText).chars;
    if (entry.favorite) favoriteCount += 1;
    if (entry.pinned) pinnedCount += 1;
    if (entry.recordDate >= weekStartKey && entry.recordDate <= todayKey) {
      weekCount += 1;
      if (entry.type === 'weekly_review') weekReviewCount += 1;
    }
    if (entry.recordDate >= twoWeeksKey && entry.recordDate <= todayKey) {
      activeRecentDays.add(entry.recordDate);
    }
  }

  return {
    totalCount: records.length,
    totalChars,
    weekCount,
    weekReviewCount,
    favoriteCount,
    pinnedCount,
    activeDaysLast14: activeRecentDays.size,
  };
}

/** 生成近 N 周（默认 12 周，周一对齐）的写作活跃热力网格。 */
export function buildWritingPulse(records: RecordEntry[], today: Date, weeks = 12): WritingPulseCell[] {
  const endMonday = mondayOf(today);
  const startDate = new Date(endMonday);
  startDate.setDate(startDate.getDate() - (weeks - 1) * 7);

  const byDate = new Map<string, { count: number; chars: number }>();
  for (const entry of records) {
    const prev = byDate.get(entry.recordDate) ?? { count: 0, chars: 0 };
    prev.count += 1;
    prev.chars += Math.max(1, estimateReadingMeta(entry.contentText).chars);
    byDate.set(entry.recordDate, prev);
  }

  const totalDays = weeks * 7;
  const raw: Array<{ date: string; count: number; chars: number; weekday: number }> = [];
  for (let i = 0; i < totalDays; i += 1) {
    const current = new Date(startDate);
    current.setDate(startDate.getDate() + i);
    const key = formatDate(current);
    const stat = byDate.get(key) ?? { count: 0, chars: 0 };
    raw.push({ date: key, count: stat.count, chars: stat.chars, weekday: i % 7 });
  }

  const activeChars = raw.map((item) => item.chars).filter((value) => value > 0).sort((a, b) => a - b);
  const quantile = (q: number) => activeChars.length
    ? activeChars[Math.min(activeChars.length - 1, Math.floor((activeChars.length - 1) * q))]
    : 0;
  const q30 = quantile(0.3);
  const q60 = quantile(0.6);
  const q85 = quantile(0.85);

  return raw.map((item) => {
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (item.count > 0) {
      if (item.chars >= q85 && q85 > 0) level = 4;
      else if (item.chars >= q60 && q60 > 0) level = 3;
      else if (item.chars >= q30 && q30 > 0) level = 2;
      else level = 1;
    }
    return { ...item, level };
  });
}

/** 提取最高频标签列表供快筛胶囊展示。 */
export function extractTopTags(records: RecordEntry[], limit = 10): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const entry of records) {
    for (const raw of entry.tags) {
      const tag = raw.trim();
      if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    .slice(0, limit)
    .map(([tag, count]) => ({ tag, count }));
}

/** 按收藏、标签、日期筛选资料，并按时间流或排序规则分组。 */
export function filterAndGroupRecords(
  records: RecordEntry[],
  options: {
    onlyFavorites?: boolean;
    selectedTag?: string | null;
    selectedDate?: string | null;
    sortBy?: RecordSortMode;
    today: Date;
  },
): { flat: RecordEntry[]; groups: RecordSectionGroup[] } {
  const { onlyFavorites = false, selectedTag = null, selectedDate = null, sortBy = 'date', today } = options;

  const filtered = records.filter((entry) => {
    if (onlyFavorites && !entry.favorite) return false;
    if (selectedTag && !entry.tags.includes(selectedTag)) return false;
    if (selectedDate && entry.recordDate !== selectedDate) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (sortBy === 'updated') return b.updatedAt.localeCompare(a.updatedAt);
    if (sortBy === 'length') {
      return estimateReadingMeta(b.contentText).chars - estimateReadingMeta(a.contentText).chars;
    }
    return b.recordDate.localeCompare(a.recordDate) || b.updatedAt.localeCompare(a.updatedAt);
  });

  if (sortBy !== 'date' || selectedDate) {
    return {
      flat: sorted,
      groups: sorted.length ? [{ key: 'all', label: '匹配结果', entries: sorted }] : [],
    };
  }

  const weekStartKey = formatDate(mondayOf(today));
  const monthStartKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;

  const pinned: RecordEntry[] = [];
  const week: RecordEntry[] = [];
  const month: RecordEntry[] = [];
  const earlier: RecordEntry[] = [];

  for (const entry of sorted) {
    if (entry.pinned) pinned.push(entry);
    else if (entry.recordDate >= weekStartKey) week.push(entry);
    else if (entry.recordDate >= monthStartKey) month.push(entry);
    else earlier.push(entry);
  }

  const groups: RecordSectionGroup[] = [];
  if (pinned.length) groups.push({ key: 'pinned', label: '置顶精选', entries: pinned });
  if (week.length) groups.push({ key: 'week', label: '本周', entries: week });
  if (month.length) groups.push({ key: 'month', label: '本月', entries: month });
  if (earlier.length) groups.push({ key: 'earlier', label: '更早沉淀', entries: earlier });

  return { flat: sorted, groups };
}

/** 随机重温抽签：优先抽取非今天的历史资料，避开当前正在阅读的条目。 */
export function pickRecallCandidate(
  records: RecordEntry[],
  today: Date,
  excludeId?: string | null,
  seed = Math.random(),
): RecordEntry | null {
  const candidates = records.filter((entry) => entry.id !== excludeId);
  if (!candidates.length) return records[0] ?? null;

  const cutoff = new Date(today);
  cutoff.setDate(cutoff.getDate() - 3);
  const cutoffKey = formatDate(cutoff);
  const older = candidates.filter((entry) => entry.recordDate <= cutoffKey);
  const pool = older.length ? older : candidates;
  const index = Math.min(pool.length - 1, Math.floor(Math.max(0, seed) * pool.length));
  return pool[index] ?? null;
}

const TYPE_DISPLAY: Record<RecordType, string> = {
  quick: '随记',
  learning: '每日学习',
  weekly_review: '每周复盘',
  reading: '读书心得',
  journal: '每日手记',
};

/** 构造送往 Agent 对话的知识伴学提示词。 */
export function buildRecordAgentPrompt(entry: RecordEntry, intent: RecordAgentIntent): string {
  const title = entry.title?.trim() || cleanRecordExcerpt(entry.contentText, 24);
  const body = (entry.contentText || '').trim().slice(0, 2200);
  const tagsLine = entry.tags.length ? `标签：${entry.tags.map((t) => `#${t}`).join(' ')}` : '';
  const header = [
    `以下是我记录于 ${entry.recordDate} 的一条「${TYPE_DISPLAY[entry.type]}」资料：`,
    `标题：${title}`,
    tagsLine,
    '',
    body || '（暂无正文）',
  ].filter(Boolean).join('\n');

  if (intent === 'quiz') {
    return `${header}\n\n请基于这份资料，由浅入深出 3 道追问或面试题考考我。先只出题不给答案，等我作答后再逐题点评和查漏补缺。`;
  }
  if (intent === 'outline') {
    return `${header}\n\n请帮我提炼这份资料的：1）核心知识框架；2）3 个最容易混淆或遗忘的关键点；3）一句能够直接口述表达的核心结论。`;
  }
  return `${header}\n\n请结合这份内容，提出 2 个更有深度的延伸视角或反方追问，帮助我把这段思考沉淀得更透彻。`;
}
