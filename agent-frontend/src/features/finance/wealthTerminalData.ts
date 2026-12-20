import type {
  FinanceChartRange,
  FinanceExpenseCategory,
  FinanceExpenseChart,
} from '../../types/finance';
import { trendBuckets } from '../../components/finance/spendingTrendData';

export type WealthChartMode = 'candle' | 'equity' | 'cashflow';

export interface NetWorthPoint {
  date: string;
  open: number;
  close: number;
  high: number;
  low: number;
  expense: number;
  income: number;
  delta: number;
  deltaPercent: number | null;
  volume: number;
  ma: number;
  categories: FinanceExpenseCategory[];
}

export interface NetWorthSeries {
  points: NetWorthPoint[];
  /** 是否基于真实总资产倒推；概览未就绪时退化为相对净变动基线。 */
  anchoredToAssets: boolean;
  startAssets: number;
  endAssets: number;
  periodDelta: number;
  periodDeltaPercent: number | null;
  minAsset: number;
  maxAsset: number;
  maxVolume: number;
  maWindow: number;
  projectedEndAssets: number | null;
}

export interface FinanceHealthMetrics {
  netCashflow: number;
  savingsRate: number | null;
  dailyAvgExpense: number;
  runwayDays: number | null;
  activeExpenseDays: number;
  totalDays: number;
}

export interface ChartAnnotation {
  index: number;
  date: string;
  kind: 'peak_expense' | 'peak_inflow' | 'high_turnover';
  badge: string;
  headline: string;
  detail: string;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * 构建每个时间桶（日或月）的资产开盘、最高、最低、收盘与移动均线。
 * 优先采纳后端按逐笔交易顺序生成的真实盘中 OHLC；兼容旧版后端时回退为从总资产倒推。
 */
export function buildNetWorthSeries(
  chart: FinanceExpenseChart | null,
  range: FinanceChartRange,
  currentTotalAssets: number | null,
  periodOffset = 0,
): NetWorthSeries {
  const buckets = trendBuckets(chart?.days ?? [], range);
  const maWindow = range === 'year' ? 3 : 7;
  if (!buckets.length) {
    return {
      points: [],
      anchoredToAssets: currentTotalAssets !== null,
      startAssets: currentTotalAssets ?? 0,
      endAssets: currentTotalAssets ?? 0,
      periodDelta: 0,
      periodDeltaPercent: null,
      minAsset: 0,
      maxAsset: 0,
      maxVolume: 0,
      maWindow,
      projectedEndAssets: null,
    };
  }

  const hasBackendOhlc = buckets.every((day) => (
    typeof day.openAsset === 'number' && typeof day.highAsset === 'number'
    && typeof day.lowAsset === 'number' && typeof day.closeAsset === 'number'
  ));

  const anchoredToAssets = hasBackendOhlc
    || (periodOffset === 0 && currentTotalAssets !== null && Number.isFinite(currentTotalAssets));

  let rawPoints: NetWorthPoint[];
  let startAssets: number;
  let endAssets: number;

  if (hasBackendOhlc) {
    rawPoints = buckets.map((day) => {
      const open = round2(day.openAsset!);
      const high = round2(day.highAsset!);
      const low = round2(day.lowAsset!);
      const close = round2(day.closeAsset!);
      const income = Math.max(0, day.income);
      const expense = Math.max(0, day.total);
      const delta = round2(close - open);
      const deltaPercent = Math.abs(open) >= 0.01 ? round2((delta / Math.abs(open)) * 100) : null;
      return {
        date: day.date, open, close, high, low, expense, income, delta, deltaPercent,
        volume: round2(expense + income), ma: close, categories: day.categories,
      };
    });
    startAssets = rawPoints[0].open;
    endAssets = rawPoints[rawPoints.length - 1].close;
  } else {
    const netSum = buckets.reduce((sum, day) => sum + (day.income - day.total), 0);
    endAssets = anchoredToAssets && currentTotalAssets !== null ? round2(currentTotalAssets) : round2(netSum);
    startAssets = round2(endAssets - netSum);
    let running = startAssets;
    rawPoints = buckets.map((day) => {
      const open = round2(running);
      const income = Math.max(0, day.income);
      const expense = Math.max(0, day.total);
      const delta = round2(income - expense);
      const close = round2(open + delta);
      const high = round2(Math.max(open, close, open + income));
      const low = round2(Math.min(open, close, open - expense));
      const deltaPercent = Math.abs(open) >= 0.01 ? round2((delta / Math.abs(open)) * 100) : null;
      running = close;
      return {
        date: day.date, open, close, high, low, expense, income, delta, deltaPercent,
        volume: round2(expense + income), ma: close, categories: day.categories,
      };
    });
  }

  const points = rawPoints.map((point, index) => {
    const start = Math.max(0, index - maWindow + 1);
    let sum = 0;
    for (let cursor = start; cursor <= index; cursor += 1) sum += rawPoints[cursor].close;
    return { ...point, ma: round2(sum / (index - start + 1)) };
  });

  const lows = points.map((item) => Math.min(item.low, item.ma));
  const highs = points.map((item) => Math.max(item.high, item.ma));
  const minAsset = Math.min(...lows);
  const maxAsset = Math.max(...highs);
  const maxVolume = Math.max(0, ...points.map((item) => item.volume));
  const periodDelta = round2(endAssets - startAssets);
  const periodDeltaPercent = Math.abs(startAssets) >= 0.01
    ? round2((periodDelta / Math.abs(startAssets)) * 100)
    : null;

  let projectedEndAssets: number | null = null;
  if (anchoredToAssets && periodOffset === 0 && range === 'month' && points.length >= 3) {
    const lastDate = points[points.length - 1].date;
    const year = Number(lastDate.slice(0, 4));
    const month = Number(lastDate.slice(5, 7));
    const dayOfMonth = Number(lastDate.slice(8, 10));
    if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(dayOfMonth)) {
      const daysInMonth = new Date(year, month, 0).getDate();
      const remaining = Math.max(0, daysInMonth - dayOfMonth);
      if (remaining > 0) {
        const avgDailyExpense = points.reduce((sum, item) => sum + item.expense, 0) / points.length;
        projectedEndAssets = round2(endAssets - avgDailyExpense * remaining);
      }
    }
  }

  return {
    points,
    anchoredToAssets,
    startAssets,
    endAssets,
    periodDelta,
    periodDeltaPercent,
    minAsset,
    maxAsset,
    maxVolume,
    maWindow,
    projectedEndAssets,
  };
}

/** 计算区间净现金流、储蓄率、日均支出与资产安全跑道。 */
export function computeFinanceMetrics(
  chart: FinanceExpenseChart | null,
  totalAssets: number | null,
): FinanceHealthMetrics {
  const days = chart?.days ?? [];
  const totalDays = Math.max(1, days.length);
  const totalExpense = chart?.totalExpense ?? 0;
  const totalIncome = chart?.totalIncome ?? 0;
  const netCashflow = round2(totalIncome - totalExpense);
  const savingsRate = totalIncome > 0 ? round2(((totalIncome - totalExpense) / totalIncome) * 100) : null;
  const dailyAvgExpense = days.length > 0 ? round2(totalExpense / totalDays) : 0;
  const activeExpenseDays = days.filter((day) => day.total > 0).length;
  const runwayDays = totalAssets !== null && totalAssets > 0 && dailyAvgExpense >= 0.5
    ? Math.round(totalAssets / dailyAvgExpense)
    : null;

  return {
    netCashflow,
    savingsRate,
    dailyAvgExpense,
    runwayDays,
    activeExpenseDays,
    totalDays: days.length,
  };
}

/** 自动提取 1-3 个最有叙事价值的关键拐点，用于图上极简微光标注。 */
export function detectChartAnnotations(points: NetWorthPoint[]): ChartAnnotation[] {
  if (points.length < 2) return [];
  const annotations: ChartAnnotation[] = [];
  const usedIndices = new Set<number>();

  let maxExpenseIndex = -1;
  let maxExpense = 0;
  points.forEach((point, index) => {
    if (point.expense > maxExpense) {
      maxExpense = point.expense;
      maxExpenseIndex = index;
    }
  });
  const totalExpense = points.reduce((sum, item) => sum + item.expense, 0);
  if (maxExpenseIndex >= 0 && maxExpense > 0) {
    const share = totalExpense > 0 ? Math.round((maxExpense / totalExpense) * 100) : 0;
    const topCategory = [...points[maxExpenseIndex].categories].sort((a, b) => b.amount - a.amount)[0];
    usedIndices.add(maxExpenseIndex);
    annotations.push({
      index: maxExpenseIndex,
      date: points[maxExpenseIndex].date,
      kind: 'peak_expense',
      badge: '支出峰值',
      headline: `本期支出最高 · ¥${maxExpense.toFixed(2)}`,
      detail: topCategory
        ? `占本期支出 ${share}%，主要由「${topCategory.category}」拉动`
        : `占本期总支出 ${share}%`,
    });
  }

  let maxInflowIndex = -1;
  let maxInflow = 0;
  points.forEach((point, index) => {
    if (point.delta > maxInflow && !usedIndices.has(index)) {
      maxInflow = point.delta;
      maxInflowIndex = index;
    }
  });
  if (maxInflowIndex >= 0 && maxInflow > 0) {
    usedIndices.add(maxInflowIndex);
    annotations.push({
      index: maxInflowIndex,
      date: points[maxInflowIndex].date,
      kind: 'peak_inflow',
      badge: '最大净流入',
      headline: `资产跃升 +¥${maxInflow.toFixed(2)}`,
      detail: `当日收入 ¥${points[maxInflowIndex].income.toFixed(2)}，推动净值上行`,
    });
  }

  let maxTurnoverIndex = -1;
  let maxTurnover = 0;
  points.forEach((point, index) => {
    if (!usedIndices.has(index) && point.income > 0 && point.expense > 0) {
      const bothSides = Math.min(point.income, point.expense);
      if (bothSides > maxTurnover) {
        maxTurnover = bothSides;
        maxTurnoverIndex = index;
      }
    }
  });
  if (maxTurnoverIndex >= 0 && maxTurnover >= 20) {
    annotations.push({
      index: maxTurnoverIndex,
      date: points[maxTurnoverIndex].date,
      kind: 'high_turnover',
      badge: '大进大出',
      headline: `双边资金波动 ¥${points[maxTurnoverIndex].volume.toFixed(2)}`,
      detail: `同日入账 ¥${points[maxTurnoverIndex].income.toFixed(2)} 且支出 ¥${points[maxTurnoverIndex].expense.toFixed(2)}`,
    });
  }

  return annotations.sort((a, b) => a.index - b.index);
}

/** 构造送往 Agent 对话的精炼财务分析提示词（用于框选区间或拐点提问）。 */
export function buildFinanceAgentPrompt(params: {
  fromDate: string;
  toDate: string;
  points: NetWorthPoint[];
  range: FinanceChartRange;
  focusCategory?: string | null;
}): string {
  const { fromDate, toDate, points, range, focusCategory } = params;
  const totalExpense = round2(points.reduce((sum, p) => sum + p.expense, 0));
  const totalIncome = round2(points.reduce((sum, p) => sum + p.income, 0));
  const netDelta = round2(totalIncome - totalExpense);
  const avgExpense = points.length > 0 ? round2(totalExpense / points.length) : 0;
  const categoryTotals = new Map<string, number>();
  points.forEach((p) => p.categories.forEach((c) => {
    categoryTotals.set(c.category, round2((categoryTotals.get(c.category) ?? 0) + c.amount));
  }));
  const topCategories = [...categoryTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, amount]) => `${name} ¥${amount.toFixed(2)}`)
    .join('、');

  const unit = range === 'year' ? '个月' : '天';
  const focusLine = focusCategory ? `\n重点关注分类：${focusCategory}` : '';
  return [
    `请帮我分析 ${fromDate} 至 ${toDate}（共 ${points.length} ${unit}）的财务波动：`,
    `- 区间总支出：¥${totalExpense.toFixed(2)}（平均每${range === 'year' ? '月' : '天'} ¥${avgExpense.toFixed(2)}）`,
    `- 区间总收入：¥${totalIncome.toFixed(2)}`,
    `- 区间净变化：${netDelta >= 0 ? '+' : ''}¥${netDelta.toFixed(2)}`,
    topCategories ? `- 主要支出分类：${topCategories}` : '',
    focusLine,
    '请结合这期间的流水明细，帮我指出异常花销、消费规律和 1-2 条可执行的优化建议。',
  ].filter(Boolean).join('\n');
}
