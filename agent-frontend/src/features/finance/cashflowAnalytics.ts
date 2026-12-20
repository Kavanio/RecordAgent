import type {
  FinanceExpenseChart,
  FinanceExpenseInsights,
} from '../../types/finance';

export interface HeatmapCell {
  date: string;
  dayOfMonth: number;
  weekday: number;
  expense: number;
  income: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface WeekdayAverage {
  weekday: number;
  label: string;
  average: number;
  ratio: number;
}

export interface CashflowSankeyNode {
  id: string;
  label: string;
  amount: number;
  share: number;
  color: string;
  y: number;
  height: number;
  kind: 'account' | 'hub' | 'category';
}

export interface CashflowSankeyLink {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  amount: number;
  share: number;
  color: string;
  path: string;
  thickness: number;
}

export interface CashflowSankeyData {
  totalExpense: number;
  accounts: CashflowSankeyNode[];
  hub: CashflowSankeyNode;
  categories: CashflowSankeyNode[];
  links: CashflowSankeyLink[];
}

const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'];
const round2 = (value: number) => Math.round(value * 100) / 100;

/** 生成每日消费强度热力点阵（0-4 级）及周一至周日平均支出节律。 */
export function buildSpendingHeatmap(chart: FinanceExpenseChart | null): {
  cells: HeatmapCell[];
  weekdays: WeekdayAverage[];
} {
  const days = chart?.days ?? [];
  if (!days.length) {
    return {
      cells: [],
      weekdays: WEEKDAY_LABELS.map((label, weekday) => ({ weekday, label, average: 0, ratio: 0 })),
    };
  }

  const nonZero = days.map((day) => day.total).filter((value) => value > 0).sort((a, b) => a - b);
  const quantile = (q: number) => nonZero.length
    ? nonZero[Math.min(nonZero.length - 1, Math.floor((nonZero.length - 1) * q))]
    : 0;
  const q25 = quantile(0.25);
  const q55 = quantile(0.55);
  const q82 = quantile(0.82);

  const weekdaySums = Array.from({ length: 7 }, () => ({ total: 0, count: 0 }));

  const cells: HeatmapCell[] = days.map((day) => {
    const parsed = new Date(`${day.date}T00:00:00`);
    const jsDay = Number.isNaN(parsed.getTime()) ? 1 : parsed.getDay();
    const weekday = (jsDay + 6) % 7;
    weekdaySums[weekday].total += day.total;
    weekdaySums[weekday].count += 1;

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (day.total > 0) {
      if (day.total >= q82 && q82 > 0) level = 4;
      else if (day.total >= q55 && q55 > 0) level = 3;
      else if (day.total >= q25 && q25 > 0) level = 2;
      else level = 1;
    }

    return {
      date: day.date,
      dayOfMonth: Number(day.date.slice(8, 10)) || 1,
      weekday,
      expense: day.total,
      income: day.income,
      level,
    };
  });

  const averages = weekdaySums.map((item) => (item.count > 0 ? round2(item.total / item.count) : 0));
  const maxAvg = Math.max(0, ...averages);
  const weekdays: WeekdayAverage[] = WEEKDAY_LABELS.map((label, weekday) => ({
    weekday,
    label,
    average: averages[weekday],
    ratio: maxAvg > 0 ? averages[weekday] / maxAvg : 0,
  }));

  return { cells, weekdays };
}

/** 构造极简三列资金流向桑基图（支出账户 -> 支出汇流池 -> 消费去向分类）。 */
export function buildCashflowSankey(
  insights: FinanceExpenseInsights | null,
  resolveCategoryColor: (category: string) => string,
  width = 560,
  height = 246,
): CashflowSankeyData | null {
  if (!insights || insights.totalExpense <= 0) return null;

  const activeAccounts = [...insights.accounts]
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const activeCategories = [...insights.categories]
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  if (!activeCategories.length) return null;

  const accountTotal = activeAccounts.reduce((sum, item) => sum + item.amount, 0);
  const unlinkedExpense = round2(Math.max(0, insights.totalExpense - accountTotal));

  const leftItems: Array<{ id: string; label: string; amount: number; color: string }> = activeAccounts
    .slice(0, 5)
    .map((item, idx) => ({
      id: `acc:${item.accountId}`,
      label: item.accountName,
      amount: item.amount,
      color: ['#334155', '#475569', '#64748B', '#7C8BA1', '#94A3B8'][idx] ?? '#64748B',
    }));
  const restAccountSum = round2(activeAccounts.slice(5).reduce((sum, item) => sum + item.amount, 0));
  if (restAccountSum > 0) {
    leftItems.push({ id: 'acc:__others__', label: '其他账户', amount: restAccountSum, color: '#94A3B8' });
  }
  if (unlinkedExpense >= 0.01) {
    leftItems.push({ id: 'acc:__unlinked__', label: '未关联账户', amount: unlinkedExpense, color: '#CBD5E1' });
  }
  if (!leftItems.length) {
    leftItems.push({ id: 'acc:__all__', label: '全部支出源', amount: insights.totalExpense, color: '#64748B' });
  }

  const rightItems: Array<{ id: string; label: string; amount: number; color: string }> = activeCategories
    .slice(0, 6)
    .map((item) => ({
      id: `cat:${item.category}`,
      label: item.category,
      amount: item.amount,
      color: resolveCategoryColor(item.category),
    }));
  const restCatSum = round2(activeCategories.slice(6).reduce((sum, item) => sum + item.amount, 0));
  if (restCatSum > 0) {
    rightItems.push({ id: 'cat:__others__', label: '其余分类', amount: restCatSum, color: '#94A3B8' });
  }

  const padY = 14;
  const usableHeight = Math.max(80, height - padY * 2);
  const layoutColumn = (
    items: Array<{ id: string; label: string; amount: number; color: string }>,
    kind: 'account' | 'category',
  ): CashflowSankeyNode[] => {
    const gap = Math.min(10, Math.max(5, Math.floor(36 / Math.max(1, items.length))));
    const total = items.reduce((sum, item) => sum + item.amount, 0) || 1;
    const avail = Math.max(40, usableHeight - gap * Math.max(0, items.length - 1));
    const rawHeights = items.map((item) => Math.max(8, (item.amount / total) * avail));
    const sumHeights = rawHeights.reduce((sum, h) => sum + h, 0);
    const scale = sumHeights > avail ? avail / sumHeights : 1;
    const heights = rawHeights.map((h) => h * scale);
    const actualTotalH = heights.reduce((sum, h) => sum + h, 0) + gap * Math.max(0, items.length - 1);
    let cursor = padY + (usableHeight - actualTotalH) / 2;

    return items.map((item, idx) => {
      const nodeHeight = heights[idx];
      const node: CashflowSankeyNode = {
        id: item.id,
        label: item.label,
        amount: item.amount,
        share: insights.totalExpense > 0 ? (item.amount / insights.totalExpense) * 100 : 0,
        color: item.color,
        y: cursor,
        height: nodeHeight,
        kind,
      };
      cursor += nodeHeight + gap;
      return node;
    });
  };

  const accounts = layoutColumn(leftItems, 'account');
  const categories = layoutColumn(rightItems, 'category');
  const hubHeight = Math.min(usableHeight * 0.78, Math.max(64, usableHeight * 0.64));
  const hub: CashflowSankeyNode = {
    id: 'hub:expense',
    label: '本期支出',
    amount: insights.totalExpense,
    share: 100,
    color: '#111827',
    y: padY + (usableHeight - hubHeight) / 2,
    height: hubHeight,
    kind: 'hub',
  };

  const leftX = 104;
  const hubX = width / 2;
  const rightX = width - 104;
  const nodeW = 8;

  const ribbonPath = (x0: number, y0: number, x1: number, y1: number) => {
    const mid = (x0 + x1) / 2;
    return `M ${x0} ${y0} C ${mid} ${y0}, ${mid} ${y1}, ${x1} ${y1}`;
  };

  const links: CashflowSankeyLink[] = [];
  let leftHubCursor = hub.y;
  const leftTotal = accounts.reduce((sum, item) => sum + item.amount, 0) || 1;
  accounts.forEach((node) => {
    const thickness = Math.max(2, (node.amount / leftTotal) * hub.height);
    const y0 = node.y + node.height / 2;
    const y1 = leftHubCursor + thickness / 2;
    leftHubCursor += thickness;
    links.push({
      id: `${node.id}->${hub.id}`,
      sourceId: node.id,
      targetId: hub.id,
      label: `${node.label} → 支出池`,
      amount: node.amount,
      share: node.share,
      color: node.color,
      path: ribbonPath(leftX + nodeW, y0, hubX - nodeW / 2, y1),
      thickness,
    });
  });

  let rightHubCursor = hub.y;
  const rightTotal = categories.reduce((sum, item) => sum + item.amount, 0) || 1;
  categories.forEach((node) => {
    const thickness = Math.max(2, (node.amount / rightTotal) * hub.height);
    const y0 = rightHubCursor + thickness / 2;
    const y1 = node.y + node.height / 2;
    rightHubCursor += thickness;
    links.push({
      id: `${hub.id}->${node.id}`,
      sourceId: hub.id,
      targetId: node.id,
      label: `支出池 → ${node.label}`,
      amount: node.amount,
      share: node.share,
      color: node.color,
      path: ribbonPath(hubX + nodeW / 2, y0, rightX - nodeW, y1),
      thickness,
    });
  });

  return {
    totalExpense: insights.totalExpense,
    accounts,
    hub,
    categories,
    links,
  };
}
