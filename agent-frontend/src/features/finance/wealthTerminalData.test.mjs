import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { loadModule, startHarness, stopHarness } from '../../testing/harness.mjs';

let mod, analytics;

before(async () => {
  await startHarness();
  mod = await loadModule('/src/features/finance/wealthTerminalData.ts');
  analytics = await loadModule('/src/features/finance/cashflowAnalytics.ts');
});

after(async () => {
  await stopHarness();
});

const sampleChart = {
  range: 'month',
  from: '2026-12-01',
  to: '2026-12-04',
  totalExpense: 550,
  totalIncome: 1000,
  days: [
    { date: '2026-12-01', total: 100, income: 0, categories: [{ category: '餐饮', amount: 100 }] },
    { date: '2026-12-02', total: 250, income: 0, categories: [{ category: '购物', amount: 200 }, { category: '餐饮', amount: 50 }] },
    { date: '2026-12-03', total: 50, income: 0, categories: [{ category: '交通', amount: 50 }] },
    { date: '2026-12-04', total: 150, income: 1000, categories: [{ category: '餐饮', amount: 150 }] },
  ],
};

test('资产净值 OHLC 从期末总资产精准倒推，并保留同日大进大出的上下影线', () => {
  const series = mod.buildNetWorthSeries(sampleChart, 'month', 2900);
  assert.equal(series.anchoredToAssets, true);
  assert.equal(series.endAssets, 2900);
  // 净变动 = +1000 - 550 = +450 -> 期初资产应为 2450
  assert.equal(series.startAssets, 2450);
  assert.equal(series.periodDelta, 450);

  const day1 = series.points[0];
  assert.equal(day1.open, 2450);
  assert.equal(day1.close, 2350);
  assert.equal(day1.high, 2450);
  assert.equal(day1.low, 2350);

  // 第 4 天开盘 2050，收入 1000、支出 150 -> 收盘 2900，上影线达 3050，下影线触及 1900
  const day4 = series.points[3];
  assert.equal(day4.open, 2050);
  assert.equal(day4.close, 2900);
  assert.equal(day4.high, 3050);
  assert.equal(day4.low, 1900);
  assert.equal(day4.delta, 850);
  assert.equal(day4.volume, 1150);
  assert.ok(series.projectedEndAssets !== null);
});

test('总资产未加载时回退为相对净变动基线，不伪造零余额', () => {
  const series = mod.buildNetWorthSeries(sampleChart, 'month', null);
  assert.equal(series.anchoredToAssets, false);
  assert.equal(series.startAssets, 0);
  assert.equal(series.endAssets, 450);
  assert.equal(series.projectedEndAssets, null);
});

test('健康指标与关键拐点检测输出准确口径', () => {
  const metrics = mod.computeFinanceMetrics(sampleChart, 2900);
  assert.equal(metrics.netCashflow, 450);
  assert.equal(metrics.savingsRate, 45);
  assert.equal(metrics.dailyAvgExpense, 137.5);
  assert.equal(metrics.runwayDays, 21);

  const series = mod.buildNetWorthSeries(sampleChart, 'month', 2900);
  const annotations = mod.detectChartAnnotations(series.points);
  assert.ok(annotations.some((item) => item.kind === 'peak_expense' && item.date === '2026-12-02'));
  assert.ok(annotations.some((item) => item.kind === 'peak_inflow' && item.date === '2026-12-04'));
});

test('消费热力日历与资金流向桑基图生成完整结构', () => {
  const { cells, weekdays } = analytics.buildSpendingHeatmap(sampleChart);
  assert.equal(cells.length, 4);
  assert.equal(weekdays.length, 7);
  assert.equal(cells[1].level, 4);

  const sankey = analytics.buildCashflowSankey({
    range: 'month',
    from: '2026-12-01',
    to: '2026-12-04',
    totalExpense: 550,
    accounts: [{ accountId: 'wx', accountName: '微信余额', amount: 400, income: 0 }],
    transactions: [],
    categories: [
      { category: '餐饮', amount: 300 },
      { category: '购物', amount: 200 },
      { category: '交通', amount: 50 },
    ],
  }, () => '#3B82F6');

  assert.ok(sankey);
  // 400 已关联账户 + 150 未关联账户
  assert.equal(sankey.accounts.length, 2);
  assert.equal(sankey.categories.length, 3);
  assert.equal(sankey.links.length, 5);
});

test('优先采纳后端逐笔真实 OHLC，历史周期不生成月末外推预测', () => {
  const backendChart = {
    range: 'month',
    from: '2026-11-01',
    to: '2026-11-02',
    totalExpense: 100,
    totalIncome: 500,
    days: [
      { date: '2026-11-01', total: 100, income: 500, openAsset: 1000, lowAsset: 900, highAsset: 1400, closeAsset: 1400, categories: [{ category: '餐饮', amount: 100 }] },
      { date: '2026-11-02', total: 0, income: 0, openAsset: 1400, lowAsset: 1400, highAsset: 1400, closeAsset: 1400, categories: [] },
    ],
  };
  const series = mod.buildNetWorthSeries(backendChart, 'month', 9999, -1);
  assert.equal(series.anchoredToAssets, true);
  assert.equal(series.startAssets, 1000);
  assert.equal(series.endAssets, 1400);
  assert.equal(series.points[0].high, 1400);
  assert.equal(series.points[0].low, 900);
  assert.equal(series.projectedEndAssets, null);
});

test('区间分析提示词包含日期、净变化与主要分类', () => {
  const series = mod.buildNetWorthSeries(sampleChart, 'month', 2900);
  const prompt = mod.buildFinanceAgentPrompt({
    fromDate: '2026-12-01',
    toDate: '2026-12-02',
    points: series.points.slice(0, 2),
    range: 'month',
    focusCategory: '餐饮',
  });
  assert.match(prompt, /2026-12-01 至 2026-12-02/);
  assert.match(prompt, /350\.00/);
  assert.match(prompt, /重点关注分类：餐饮/);
});
