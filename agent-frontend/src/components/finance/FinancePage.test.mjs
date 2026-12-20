import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import {
  act,
  deferred,
  getReact,
  jsonResponse,
  loadModule,
  mount,
  startHarness,
  stopHarness,
  useFetchStub,
} from '../../testing/harness.mjs';

// 运行真实组件，以可控响应覆盖失败和竞态；不会读写用户财务数据。
let domWindow, React, FinancePage, MessageProvider, gsap, fetchStub;
let mounted, container, respond, reducedMotion = true;
const mediaQueries = [];
const response = jsonResponse;
const overview = {
  totalAssets: 12345, monthIncome: 6000, monthExpense: 1200, monthYield: 15,
  accounts: [{ id: 'wallet', name: '日常账户', accountType: 'wechat_balance', currency: 'CNY', balance: 12345, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-09-25', version: 1 }],
  transactions: [],
};
const chart = (range = 'month', totalExpense = 1200) => ({
  range, from: '2026-09-01', to: '2026-09-25', totalExpense, totalIncome: 6000,
  days: [{ date: '2026-09-01', total: totalExpense, income: 6000, categories: [{ category: '餐饮', amount: totalExpense }] }],
});
const insights = (range = 'month') => ({ range, from: '2026-09-01', to: '2026-09-25', totalExpense: 1200,
  accounts: [{ accountId: 'wallet', accountName: '日常账户', accountType: 'wechat_balance', amount: 1200, income: 6000 }],
  transactions: [{ id: 'meal', note: '午餐', category: '餐饮', date: '2026-09-25', amount: 1200, source: 'finance' }],
  categories: [{ category: '餐饮', amount: 1200 }] });

before(async () => {
  ({ window: domWindow } = await startHarness({ globals: ['SVGElement', 'ResizeObserver'] }));
  Object.defineProperty(domWindow.HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 800 });
  domWindow.matchMedia = (query) => {
    const listeners = new Set();
    const matches = () => query.includes('no-preference') ? !reducedMotion : reducedMotion;
    const result = { media: query, matches: matches(), addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn),
      addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn),
      notify() { result.matches = matches(); listeners.forEach((fn) => fn(result)); } };
    mediaQueries.push(result);
    return result;
  };
  React = getReact();
  ({ gsap } = await import('gsap'));
  ({ FinancePage } = await loadModule('/src/components/finance/FinancePage.tsx'));
  ({ MessageProvider } = await loadModule('/src/components/common/Message.tsx'));
  fetchStub = useFetchStub((url, init) => respond(url, init));
});
after(async () => {
  gsap?.ticker.sleep();
  fetchStub?.restore();
  await stopHarness();
});
beforeEach(async () => {
  reducedMotion = true;
  respond = (url) => {
    if (url.pathname.endsWith('/overview')) return response(overview);
    if (url.pathname.endsWith('/categories')) return response({ expense: [], income: [] });
    if (url.pathname.endsWith('/expense-chart')) return response(chart(url.searchParams.get('range')));
    if (url.pathname.endsWith('/expense-insights')) return response(insights(url.searchParams.get('range')));
    throw new Error(`未预期请求：${url}`);
  };
  mounted = await mount();
  container = mounted.container;
});
afterEach(async () => {
  await mounted?.unmount();
});
const root = { render: (node) => mounted.render(node) };
const dom = { get window() { return domWindow; } };
async function render() {
  await mounted.render(React.createElement(React.StrictMode, null,
    React.createElement(MessageProvider, null, React.createElement(FinancePage))));
}
async function click(name) {
  const button = [...document.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') || item.textContent) === name);
  assert.ok(button, `找不到按钮：${name}`);
  await act(async () => button.click());
}
const summary = () => container.querySelector('[aria-label="本月财务概览"]');
const trend = () => [...container.querySelectorAll('section')].find((item) => item.querySelector('h2')?.textContent === '收支趋势');
// 读取可见动画数值，不把供读屏使用的最终值重复拼进断言。
const totals = () => [...trend().querySelectorAll('dd')].map((item) => item.querySelector('[aria-hidden="true"]')?.textContent ?? item.textContent);
const analysis = () => container.querySelector('section[aria-label="支出分析"]');
async function selectCategory(value) {
  if (value === '__custom_category__') {
    await click('自定义');
    return;
  }
  const radio = [...document.querySelectorAll('[role="radiogroup"][aria-label="选择分类"] [role="radio"]')]
    .find((item) => item.textContent?.trim() === value);
  assert.ok(radio, `找不到分类胶囊：${value}`);
  await act(async () => radio.click());
}

test('慢速首次读取展示骨架而非零余额或空账户，刷新保留金额和节点', async () => {
  const normal = respond, pending = deferred();
  respond = url => url.pathname.endsWith('/overview') ? pending.promise : normal(url);
  await render();
  assert.ok(summary().querySelector('[role="status"][aria-label="正在读取资产与收支…"]'));
  assert.ok(container.querySelector('[aria-label="正在读取最近流水…"]'));
  assert.doesNotMatch(container.textContent, /还没有流水记录|暂无账户/);
  await React.act(async () => pending.resolve(response(overview)));
  const number = summary().querySelector('strong [aria-hidden="true"]');
  const refresh = deferred();
  respond = url => url.pathname.endsWith('/overview') ? refresh.promise : normal(url);
  await click('刷新财务数据');
  assert.equal(summary().querySelector('strong [aria-hidden="true"]'), number);
  assert.match(summary().textContent, /正在更新资产与收支/);
  assert.match(number.textContent, /12,345/);
  await React.act(async () => refresh.resolve(response(overview)));
  assert.doesNotMatch(summary().textContent, /正在更新资产与收支/);
});

test('流水慢速提交显示局部遮罩，阻止关闭与重复提交；失败保留草稿并解除忙碌', async () => {
  await render();
  await click('记一笔');
  const normal = respond, write = deferred();
  let writes = 0;
  respond = (url, init) => {
    if (init?.method === 'POST') { writes++; return write.promise; }
    return normal(url);
  };
  const form = document.querySelector('form');
  form.querySelector('[name="amount"]').value = '25';
  form.querySelector('[name="note"]').value = '保留这份草稿';
  const submit = () => React.act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  await submit();
  const dialog = document.querySelector('[role="dialog"]');
  assert.equal(dialog.getAttribute('aria-busy'), 'true');
  assert.match(dialog.querySelector('[role="status"]').textContent, /正在保存流水/);
  assert.ok(form.closest('[inert]'));
  await React.act(async () => window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await React.act(async () => dialog.parentElement.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })));
  await submit();
  assert.equal(writes, 1);
  assert.equal(document.querySelector('[role="dialog"]'), dialog);
  await React.act(async () => write.reject(new Error('服务器暂时不可用')));
  assert.equal(dialog.getAttribute('aria-busy'), 'false');
  assert.equal(form.closest('[inert]'), null);
  assert.equal(form.querySelector('[name="note"]').value, '保留这份草稿');
  assert.match(dialog.textContent, /服务器暂时不可用/);
});

test('财务统计动画保留金额小数、负结余，普通刷新复用已展示的数字节点', async () => {
  const normal = respond;
  const precise = { ...overview, totalAssets: 12345.67, monthIncome: 6000.12, monthExpense: 1200.34, monthYield: 15.09 };
  respond = url => {
    if (url.pathname.endsWith('/overview')) return response(precise);
    if (url.pathname.endsWith('/expense-chart')) return response({ ...chart(), totalExpense: 12.34, totalIncome: 0 });
    return normal(url);
  };
  await render();
  const money = value => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);
  const visibleSummary = () => [...summary().querySelectorAll('strong [aria-hidden="true"], dd [aria-hidden="true"]')].map(item => item.textContent);
  assert.deepEqual(visibleSummary(), [12345.67, 6000.12, 1200.34, 15.09].map(money));
  assert.deepEqual(totals(), [12.34, 0, -12.34].map(money));
  const assetNumber = summary().querySelector('strong [aria-hidden="true"]');
  const trendNumber = trend().querySelector('dd [aria-hidden="true"]');
  precise.totalAssets = 12346.68;
  await click('刷新财务数据');
  assert.equal(summary().querySelector('strong [aria-hidden="true"]'), assetNumber);
  assert.equal(trend().querySelector('dd [aria-hidden="true"]'), trendNumber);
  assert.equal(assetNumber.textContent, money(12346.68));
});

test('首次概览失败不伪造零资产，图表仍独立可用，重试后恢复', async () => {
  const normal = respond;
  respond = (url) => { if (url.pathname.endsWith('/overview')) throw new Error('暂时无法连接'); return normal(url); };
  await render();
  assert.match(summary().textContent, /财务概览加载失败/);
  assert.doesNotMatch(summary().textContent, /0\.00|0 个/);
  assert.doesNotMatch(container.textContent, /还没有流水记录|暂无账户/);
  assert.match(totals()[0], /1,200\.00/);
  respond = normal;
  await click('重新加载概览');
  assert.match(summary().textContent, /12,345\.00/);
  assert.doesNotMatch(summary().textContent, /加载失败/);
});

test('历史分类挂起和失败都不阻塞概览，表单允许使用默认分类并重试', async () => {
  const normal = respond, categories = deferred();
  respond = (url) => url.pathname.endsWith('/categories') ? categories.promise : normal(url);
  await render();
  assert.match(summary().textContent, /12,345\.00/);
  await React.act(async () => categories.reject(new Error('分类服务不可用')));
  await click('记一笔');
  assert.match(document.body.textContent, /仍可使用默认分类/);
  assert.ok(document.querySelector('input[name="amount"]'));
  respond = normal;
  await click('重试分类');
  assert.doesNotMatch(document.body.textContent, /历史分类加载失败/);
});

test('刷新失败保留上次资产，并明确标记数据尚未更新', async () => {
  await render();
  const normal = respond;
  respond = (url) => { if (url.pathname.endsWith('/overview')) throw new Error('刷新失败'); return normal(url); };
  await click('刷新财务数据');
  assert.match(summary().textContent, /以下为上次读取的数据/);
  assert.match(summary().textContent, /12,345\.00/);
});

test('切换区间立即隐藏旧金额和图形，失败后就地重试展示新数据', async () => {
  await render();
  const normal = respond, week = deferred();
  respond = (url) => url.searchParams.get('range') === 'week' ? week.promise : normal(url);
  await click('本周');
  assert.deepEqual(totals(), ['—', '—', '—']);
  assert.equal(trend().querySelectorAll('[data-finance-bar-reveal]').length, 0);
  assert.equal(trend().querySelector('svg[aria-label="收支趋势图"]'), null, '等待时不绘制真实零坐标轴');
  assert.equal(trend().querySelectorAll('[role="status"] svg path').length, 2, '占位是轻量曲线/面积，不是三根大柱子');
  assert.equal(trend().querySelectorAll('[role="status"] svg line').length, 5);
  await React.act(async () => week.reject(new Error('趋势请求失败')));
  assert.deepEqual(totals(), ['—', '—', '—']);
  assert.match(trend().textContent, /收支趋势加载失败/);
  respond = (url) => url.searchParams.get('range') === 'week' ? response(chart('week', 80)) : normal(url);
  await click('重新加载趋势');
  assert.match(totals()[0], /80\.00/);
});

test('快速从本周切换到今年，迟到的本周响应不能覆盖今年', async () => {
  await render();
  const normal = respond, week = deferred(), year = deferred();
  respond = (url) => url.searchParams.get('range') === 'week' ? week.promise : url.searchParams.get('range') === 'year' ? year.promise : normal(url);
  await click('本周');
  await click('今年');
  await React.act(async () => year.resolve(response(chart('year', 2400))));
  await React.act(async () => week.resolve(response(chart('week', 80))));
  assert.match(totals()[0], /2,400\.00/);
  assert.equal([...trend().querySelectorAll('button')].find((b) => b.textContent === '今年').getAttribute('aria-pressed'), 'true');
});

test('减少动态效果时图表直接显示终态，键盘可读取明细', async () => {
  await render();
  const bar = trend().querySelector('[data-finance-bar-reveal]');
  assert.equal(Number(bar.getAttribute('height')), Number(bar.dataset.financeBarHeight));
  assert.equal(gsap.globalTimeline.getChildren().length, 0);
  const svg = trend().querySelector('svg[aria-label="收支趋势图"]');
  await React.act(async () => svg.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Home', bubbles: true })));
  assert.match(trend().querySelector('[aria-atomic="true"]').textContent, /2026年9月1日/);
});

test('动画入场完成后恢复真实几何，卸载会清理动画', async () => {
  reducedMotion = false;
  await render();
  const animations = gsap.globalTimeline.getChildren();
  assert.ok(animations.length > 0);
  const bar = trend().querySelector('[data-finance-bar-reveal]');
  animations.forEach((animation) => animation.progress(1));
  assert.ok(Math.abs(Number(bar.getAttribute('height')) - Number(bar.dataset.financeBarHeight)) < .001);
  await React.act(async () => root.render(null));
  assert.equal(gsap.globalTimeline.getChildren().length, 0);
});

test('动画中开启减少动态效果，会立即还原完整图表', async () => {
  reducedMotion = false;
  await render();
  const bar = trend().querySelector('[data-finance-bar-reveal]');
  reducedMotion = true;
  await React.act(async () => mediaQueries.forEach((query) => query.notify()));
  assert.equal(Number(bar.getAttribute('height')), Number(bar.dataset.financeBarHeight));
  assert.equal(gsap.globalTimeline.getChildren().length, 0);
});

test('保存成功但概览刷新失败时关闭表单，保留成功反馈和刷新错误，不被分类刷新阻塞', async () => {
  await render();
  await click('记一笔');
  const normal = respond, categories = deferred();
  let writes = 0;
  respond = (url, init) => {
    if (init?.method === 'POST') { writes += 1; return response({}); }
    if (url.pathname.endsWith('/overview')) throw new Error('概览刷新失败');
    if (url.pathname.endsWith('/categories')) return categories.promise;
    return normal(url);
  };
  const form = document.querySelector('form');
  form.querySelector('[name="amount"]').value = '25';
  form.querySelector('[name="note"]').value = '午餐';
  await React.act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(writes, 1);
  assert.equal(document.querySelector('[role="dialog"]'), null);
  assert.match(document.body.textContent, /流水已保存/);
  assert.match(summary().textContent, /以下为上次读取的数据/);
});

test('分类颜色不随区间内分类增减变化，图例与柱形采用相同配色', async () => {
  await render();
  const originalColor = trend().querySelector('[data-finance-category="餐饮"]').getAttribute('fill');
  const normal = respond;
  respond = (url) => {
    if (url.searchParams.get('range') === 'week') {
      const nextChart = chart('week');
      nextChart.days[0].categories = [{ category: '交通', amount: 200 }, { category: '餐饮', amount: 1000 }];
      return response(nextChart);
    }
    return normal(url);
  };
  await click('本周');
  assert.equal(trend().querySelector('[data-finance-category="餐饮"]').getAttribute('fill'), originalColor);
  const legend = [...trend().querySelectorAll('[aria-label="支出分类图例"] > span')].find((item) => item.textContent === '餐饮');
  assert.equal(legend.querySelector('circle').getAttribute('fill'), originalColor);
});

test('分类请求失败时图表仍直接使用同次响应中的已保存颜色', async () => {
  const normal = respond;
  respond = (url) => {
    if (url.pathname.endsWith('/categories')) throw new Error('分类暂时不可用');
    if (url.pathname.endsWith('/expense-chart')) return response({ ...chart(), categoryColors: { 餐饮: '#A855F7' } });
    return normal(url);
  };
  await render();
  assert.equal(trend().querySelector('[data-finance-category="餐饮"]').getAttribute('fill'), '#A855F7');
});

test('账户支出柱图与单笔、分类排行可切换，切换期间时隐藏旧数据', async () => {
  await render();
  const cards = [...analysis().querySelectorAll('[role="region"]')];
  assert.equal(cards.length, 2);
  assert.match(analysis().textContent, /日常账户/);
  const barChart = analysis().querySelector('[role="group"][aria-label="账户支出柱状图"]');
  assert.ok(barChart);
  assert.equal(barChart.querySelectorAll('[class*="barGroup"]').length, 1);
  assert.match(barChart.querySelector('[class*="barEnvelope"]').getAttribute('style'), /height:/);
  assert.match(barChart.textContent, /2000|2,000/);
  assert.match(analysis().textContent, /午餐/);
  await click('支出分类');
  assert.doesNotMatch(analysis().textContent, /午餐/);
  assert.match(analysis().textContent, /餐饮/);
  const normal = respond, week = deferred();
  respond = (url) => url.pathname.endsWith('/expense-insights') && url.searchParams.get('range') === 'week' ? week.promise : normal(url);
  await click('分析本周');
  assert.deepEqual([...analysis().querySelectorAll('[role="region"]')], cards, '切换周期时保留两张卡片');
  assert.equal(analysis().querySelectorAll('[role="status"]').length, 2);
  assert.doesNotMatch(analysis().textContent, /1,200\.00/);
  await React.act(async () => week.resolve(response(insights('week'))));
  assert.deepEqual([...analysis().querySelectorAll('[role="region"]')], cards);
  assert.match(analysis().textContent, /1,200\.00/);
});

test('账户柱图按账户品牌着色，未知银行保留中性色，收入切换不改变品牌', async () => {
  const normal = respond;
  const accounts = [
    { accountId: 'wechat', accountName: '微信余额', accountType: 'wechat_balance' },
    { accountId: 'alipay', accountName: '支付宝余额宝', accountType: 'alipay_yuebao' },
    { accountId: 'cmb', accountName: '招商银行万事达卡', accountType: 'bank' },
    { accountId: 'abc', accountName: '农业银行6779', accountType: 'bank' },
    { accountId: 'ccb', accountName: '建设银行4939', accountType: 'bank' },
    { accountId: 'unknown', accountName: '其他银行', accountType: 'bank' },
  ].map((account) => ({ ...account, amount: 100, income: 50 }));
  respond = (url) => url.pathname.endsWith('/expense-insights')
    ? response({ ...insights(url.searchParams.get('range')), accounts }) : normal(url);
  await render();
  const brands = () => [...analysis().querySelectorAll('[class*="barGroup"]')].map((bar) => bar.dataset.brand);
  assert.deepEqual(brands(), ['wechat', 'alipay', 'cmb', 'abc', 'ccb', 'bank']);
  await click('收入');
  assert.deepEqual(brands(), ['wechat', 'alipay', 'cmb', 'abc', 'ccb', 'bank']);
});

test('旧版支出分析响应缺少账户类型时仍能展示账户柱图', async () => {
  const normal = respond;
  respond = (url) => url.pathname.endsWith('/expense-insights')
    ? response({ ...insights(url.searchParams.get('range')), accounts: [
      { accountId: 'wechat', accountName: '微信余额', amount: 100, income: 50 },
      { accountId: 'bank', accountName: '招商银行万事达卡', amount: 80, income: 20 },
    ] }) : normal(url);
  await render();
  const bars = [...analysis().querySelectorAll('[class*="barGroup"]')];
  assert.deepEqual(bars.map((bar) => bar.dataset.brand), ['wechat', 'cmb']);
});

test('新增自定义分类选色随记账提交，重新打开页面后读取保存的颜色', async () => {
  const normal = respond;
  let saved;
  respond = (url, init) => {
    if (init?.method === 'POST') { saved = JSON.parse(init.body); return response({}); }
    if (saved && url.pathname.endsWith('/categories')) return response({ expense: ['宠物'], income: [], colors: { expense: { 宠物: saved.categoryColor } } });
    if (saved && url.pathname.endsWith('/expense-chart')) {
      const nextChart = chart(url.searchParams.get('range'));
      nextChart.days[0].categories = [{ category: saved.category, amount: nextChart.totalExpense }];
      return response(nextChart);
    }
    return normal(url);
  };
  await render();
  await click('记一笔');
  await selectCategory('__custom_category__');
  const name = document.querySelector('input[aria-label="自定义分类"]');
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(name, '宠物');
    name.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await click('使用此分类');
  await click('调整分类颜色');
  await click('分类颜色：青蓝');
  const colorInput = document.querySelector('input[aria-label="自定义分类颜色"]');
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(colorInput, '#24abef');
    colorInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  assert.equal(saved, undefined, '选色本身不应写入后端');
  const form = document.querySelector('form');
  form.querySelector('[name="amount"]').value = '25';
  form.querySelector('[name="note"]').value = '猫粮';
  await React.act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(saved.category, '宠物');
  assert.equal(saved.categoryColor, '#24ABEF');
  await React.act(async () => root.render(null));
  await render();
  assert.equal(trend().querySelector('[data-finance-category="宠物"]').getAttribute('fill'), '#24ABEF');
  await click('记一笔');
  await selectCategory('宠物');
  await click('调整分类颜色');
  assert.equal(document.querySelector('input[aria-label="自定义分类颜色"]').value.toUpperCase(), '#24ABEF');
});

test('取消选色不写入，未修改颜色的记账不会覆盖后端配色', async () => {
  const normal = respond;
  let saved;
  respond = (url, init) => {
    if (init?.method === 'POST') { saved = JSON.parse(init.body); return response({}); }
    if (url.pathname.endsWith('/categories')) return response({ expense: ['餐饮'], income: [], colors: { expense: { 餐饮: '#A855F7' } } });
    return normal(url);
  };
  await render();
  await click('记一笔');
  await click('调整分类颜色');
  await click('分类颜色：天蓝');
  await click('取消');
  assert.equal(saved, undefined);
  await click('记一笔');
  await click('调整分类颜色');
  assert.equal(document.querySelector('input[type="color"]').value.toUpperCase(), '#A855F7');
  const form = document.querySelector('form');
  form.querySelector('[name="amount"]').value = '10';
  form.querySelector('[name="note"]').value = '早餐';
  await React.act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(Object.hasOwn(saved, 'categoryColor'), false);
});


test('账户收入切换显示真实金额，悬浮与键盘可读取占比，排行保持支出口径', async () => {
  await render();
  await click('收入');
  const chart = analysis().querySelector('[aria-label="账户收入柱状图"]');
  assert.ok(chart);
  const bar = chart.querySelector('button');
  assert.match(bar.getAttribute('aria-label'), /6,000\.00/);
  await React.act(async () => bar.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true })));
  assert.match(chart.querySelector('[role="tooltip"]').textContent, /100\.0%/);
  assert.match(chart.querySelector('[role="tooltip"]').textContent, /6,000\.00/);
  await React.act(async () => bar.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(chart.querySelector('[role="tooltip"]'), null);
  await React.act(async () => bar.focus());
  assert.ok(chart.querySelector('[role="tooltip"]'));
  assert.match(analysis().textContent, /午餐/);
  await click('分析本周');
  assert.ok(analysis().querySelector('[aria-label="账户收入柱状图"]'), '期间切换保留收入模式');
});

test('余额非零的资产账户禁止直接删除并引导调整余额；清零后可确认停用删除并保留统计', async () => {
  const normal = respond;
  let accounts = [
    { id: 'wallet', name: '日常账户', accountType: 'wechat_balance', currency: 'CNY', balance: 12345, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-09-25', version: 1 },
    { id: 'empty-card', name: '停用银行卡', accountType: 'bank', currency: 'CNY', balance: 0, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-09-25', version: 1 },
  ];
  const deleteCalls = [];
  respond = (url, init) => {
    if (init?.method === 'DELETE' && url.pathname.endsWith('/accounts/empty-card')) {
      deleteCalls.push(url.pathname);
      accounts = accounts.filter((item) => item.id !== 'empty-card');
      return response('资产账户已删除，历史流水与统计已保留');
    }
    if (url.pathname.endsWith('/overview')) {
      return response({ ...overview, accounts });
    }
    return normal(url);
  };

  await render();
  await click('查看全部资产详情');
  assert.match(document.body.textContent, /全部资产概览/);

  // 1. 余额不为 0 的账户点击删除 -> 弹出提示，不发起 DELETE，且可跳转调整余额
  await click('删除日常账户');
  assert.equal(deleteCalls.length, 0);
  assert.match(document.body.textContent, /余额不为 0，暂不可删除/);
  await click('去调整余额');
  assert.match(document.body.textContent, /调整资产余额/);
  await click('取消');

  // 2. 余额为 0 的账户点击删除 -> 二次确认后发起 DELETE 并刷新列表与提示
  await click('查看全部资产详情');
  await click('删除停用银行卡');
  assert.match(document.body.textContent, /确认删除资产账户/);
  assert.match(document.body.textContent, /历史流水与收支统计将完整保留/);
  await click('删除账户');

  assert.deepEqual(deleteCalls, ['/agent/finance/accounts/empty-card']);
  assert.match(document.body.textContent, /资产账户已删除，历史流水与统计已保留/);
  assert.doesNotMatch(document.body.textContent, /停用银行卡/);
});
