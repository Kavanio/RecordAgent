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

let domWindow, React, FinancePage, MessageProvider, gsap, fetchStub;
let mounted, container, analyzedPrompts;

const overviewData = {
  totalAssets: 2900.36,
  monthIncome: 1173,
  monthExpense: 1524.23,
  monthYield: 0,
  accounts: [
    { id: 'wx', name: '微信余额', accountType: 'wechat_balance', currency: 'CNY', balance: 1900.36, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-12-20', version: 1 },
    { id: 'ali', name: '支付宝余额', accountType: 'alipay_balance', currency: 'CNY', balance: 1000, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-12-20', version: 1 },
  ],
  transactions: [],
};

const chartData = {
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

const insightsData = {
  range: 'month',
  from: '2026-12-01',
  to: '2026-12-04',
  totalExpense: 550,
  accounts: [
    { accountId: 'wx', accountName: '微信余额', accountType: 'wechat_balance', amount: 350, income: 1000 },
    { accountId: 'ali', accountName: '支付宝余额', accountType: 'alipay_balance', amount: 200, income: 0 },
  ],
  transactions: [
    { id: 't1', note: '午餐', category: '餐饮', date: '2026-12-01', amount: 100, source: 'manual' },
    { id: 't2', note: '耳机', category: '购物', date: '2026-12-02', amount: 200, source: 'manual' },
  ],
  categories: [
    { category: '餐饮', amount: 300 },
    { category: '购物', amount: 200 },
    { category: '交通', amount: 50 },
  ],
};

const prevMonthChartData = {
  range: 'month',
  from: '2026-11-01',
  to: '2026-11-30',
  totalExpense: 220,
  totalIncome: 800,
  days: [
    { date: '2026-11-01', total: 220, income: 800, openAsset: 1800, highAsset: 2400, lowAsset: 1580, closeAsset: 2380, categories: [{ category: '餐饮', amount: 220 }] },
  ],
};

const prevMonthInsightsData = {
  range: 'month',
  from: '2026-11-01',
  to: '2026-11-30',
  totalExpense: 220,
  accounts: [
    { accountId: 'wx', accountName: '微信余额', accountType: 'wechat_balance', amount: 220, income: 800 },
  ],
  transactions: [
    { id: 't-prev', note: '上月聚餐', category: '餐饮', date: '2026-11-01', amount: 220, source: 'manual' },
  ],
  categories: [{ category: '餐饮', amount: 220 }],
};

const allTransactions = [
  { id: 't1', accountId: 'wx', accountName: '微信余额', date: '2026-12-01', time: '12:10:00', transactionType: 'expense', category: '餐饮', note: '午餐', amount: 100, currency: 'CNY', source: 'manual', createdAt: '2026-12-01T12:10:00Z' },
  { id: 't2', accountId: 'ali', accountName: '支付宝余额', date: '2026-12-02', time: '19:30:00', transactionType: 'expense', category: '购物', note: '耳机', amount: 200, currency: 'CNY', source: 'manual', createdAt: '2026-12-02T19:30:00Z' },
];

before(async () => {
  ({ window: domWindow } = await startHarness({ globals: ['SVGElement', 'ResizeObserver'] }));
  Object.defineProperty(domWindow.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 860 });
  domWindow.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  React = getReact();
  ({ gsap } = await import('gsap'));
  ({ FinancePage } = await loadModule('/src/components/finance/FinancePage.tsx'));
  ({ MessageProvider } = await loadModule('/src/components/common/Message.tsx'));
  fetchStub = useFetchStub((url) => {
    if (url.pathname.endsWith('/overview')) return jsonResponse(overviewData);
    if (url.pathname.endsWith('/categories')) return jsonResponse({ expense: ['餐饮', '购物', '交通'], income: [] });
    if (url.pathname.endsWith('/expense-chart')) {
      return jsonResponse(url.searchParams.get('offset') === '-1' ? prevMonthChartData : chartData);
    }
    if (url.pathname.endsWith('/expense-insights')) {
      return jsonResponse(url.searchParams.get('offset') === '-1' ? prevMonthInsightsData : insightsData);
    }
    if (url.pathname.endsWith('/transactions')) return jsonResponse(allTransactions);
    throw new Error(`未预期请求：${url}`);
  });
});

after(async () => {
  gsap?.ticker.sleep();
  fetchStub?.restore();
  await stopHarness();
});

beforeEach(async () => {
  analyzedPrompts = [];
  mounted = await mount();
  container = mounted.container;
  await mounted.render(React.createElement(
    MessageProvider,
    null,
    React.createElement(FinancePage, { onAnalyzeWithAgent: (prompt) => analyzedPrompts.push(prompt) }),
  ));
});

afterEach(async () => {
  await mounted?.unmount();
});

async function clickButton(label) {
  const target = [...document.querySelectorAll('button, [role="button"]')]
    .find((el) => (el.getAttribute('aria-label') || el.textContent?.trim()) === label);
  assert.ok(target, `找不到可点击元素：${label}`);
  await act(async () => target.click());
}

test('默认展示资产 K 线、财务健康指标带，并可无缝切换三态视图', async () => {
  assert.equal(container.querySelectorAll('[data-finance-candle]').length, 4);
  const strip = container.querySelector('[aria-label="财务健康度指标"]');
  assert.ok(strip);
  assert.match(strip.textContent, /储蓄率/);
  assert.match(strip.textContent, /45\.0%/);
  assert.match(strip.textContent, /资产安全跑道/);

  await clickButton('净值曲线');
  assert.equal(container.querySelectorAll('[data-finance-candle]').length, 0);
  await clickButton('收支构成');
  assert.equal(container.querySelectorAll('[data-finance-category="餐饮"]').length > 0, true);
  await clickButton('资产 K 线');
  assert.equal(container.querySelectorAll('[data-finance-candle]').length, 4);
});

test('点击分类图例全局聚焦该分类，并可一键交由 Agent 点评', async () => {
  const legendItem = [...container.querySelectorAll('[aria-label="支出分类图例"] > span')]
    .find((el) => el.textContent === '餐饮');
  assert.ok(legendItem);
  await act(async () => legendItem.click());
  assert.match(container.textContent, /已聚焦分类 餐饮/);
  await clickButton('让 Agent 点评该分类');
  assert.equal(analyzedPrompts.length, 1);
  assert.match(analyzedPrompts[0], /重点关注分类：餐饮/);
  await clickButton('恢复全部分类');
  assert.doesNotMatch(container.textContent, /已聚焦分类 餐饮/);
});

test('键盘在 K 线图浏览时总资产卡实时回溯收盘净值，按 Enter 下钻当日流水', async () => {
  const svg = container.querySelector('svg[aria-label="收支趋势图"]');
  await act(async () => svg.dispatchEvent(new domWindow.KeyboardEvent('keydown', { key: 'Home', bubbles: true })));
  const summary = container.querySelector('[aria-label="本月财务概览"]');
  assert.match(summary.textContent, /回溯 12-01 收盘/);

  await act(async () => svg.dispatchEvent(new domWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  const drawer = document.querySelector('[role="dialog"]');
  assert.ok(drawer, '按 Enter 应打开当日流水抽屉');
  assert.match(drawer.textContent, /全部流水/);
  assert.match(drawer.textContent, /筛选出 1 笔/);
  assert.match(drawer.textContent, /午餐/);
  assert.doesNotMatch(drawer.textContent, /耳机/);
});

test('资金流向桑基图与消费节律热力点阵完整渲染并支持联动下钻', async () => {
  assert.ok(container.querySelector('svg[aria-label="资金流向桑基图"]'));
  const heatmap = container.querySelector('[aria-label="消费节律热力"]');
  assert.ok(heatmap);

  const day2Cell = [...heatmap.querySelectorAll('button')].find((btn) => btn.textContent === '2');
  assert.ok(day2Cell);
  // 首次点击锁定日期，第二次点击下钻该日流水
  await act(async () => day2Cell.click());
  assert.equal(day2Cell.getAttribute('aria-pressed'), 'true');
  await act(async () => day2Cell.click());
  assert.match(document.body.textContent, /耳机/);
});

test('在主图拖拽框选区间并点击问 Agent 分析，传递准确区间上下文', async () => {
  const svg = container.querySelector('svg[aria-label="收支趋势图"]');
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 860, height: 304, right: 860, bottom: 304 });

  await act(async () => {
    svg.dispatchEvent(new domWindow.PointerEvent('pointerdown', { button: 0, clientX: 60, clientY: 100, bubbles: true }));
    svg.dispatchEvent(new domWindow.PointerEvent('pointermove', { button: 0, clientX: 460, clientY: 100, bubbles: true }));
    svg.dispatchEvent(new domWindow.PointerEvent('pointerup', { button: 0, clientX: 460, clientY: 100, bubbles: true }));
  });

  const brushBar = container.querySelector('[aria-label="已框选区间统计"]');
  assert.ok(brushBar, '拖拽后应弹出区间测距浮条');
  await clickButton('问 Agent 分析');
  assert.equal(analyzedPrompts.length, 1);
  assert.match(analyzedPrompts[0], /2026-12-01/);
});

test('趋势图与收支分析均支持上一月/回本月历史周期翻页，且展示零遮挡终端栏与 MA 末端标签', async () => {
  assert.match(container.textContent, /MA7/);
  await clickButton('趋势上一月');
  assert.match(container.textContent, /2026\/11\/01 — 2026\/11\/30/);
  assert.match(container.textContent, /220\.00/);
  await clickButton('趋势回本月');
  assert.match(container.textContent, /2026\/12\/01 — 2026\/12\/04/);

  await clickButton('分析上一月');
  assert.match(container.textContent, /上月聚餐/);
  await clickButton('分析回本月');
  assert.match(container.textContent, /午餐/);
});
