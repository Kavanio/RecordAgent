import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { act, getReact, loadModule, mount, startHarness, stopHarness } from '../../testing/harness.mjs';

let domWindow, React, TransactionModal, mounted;

const baseAccounts = [
  { id: 'wx', name: '微信余额', accountType: 'wechat_balance', currency: 'CNY', balance: 62.24, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-12-20', version: 1 },
  { id: 'cmb', name: '招商银行', accountType: 'bank', currency: 'CNY', balance: 2500, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-12-20', version: 1 },
];

const baseCategories = { expense: ['餐饮', '交通', '购物'], income: ['工资', '报销'], colors: {} };

const history = [
  { id: 'h1', accountId: 'wx', accountName: '微信余额', date: '2026-12-19', time: '12:00', transactionType: 'expense', category: '餐饮', note: '公司楼下快餐', amount: 24, currency: 'CNY', source: 'manual', createdAt: '2026-12-19T12:00:00Z' },
];

before(async () => {
  ({ window: domWindow } = await startHarness({ globals: ['SVGElement'] }));
  React = getReact();
  ({ TransactionModal } = await loadModule('/src/components/finance/TransactionModal.tsx'));
});

after(async () => {
  await stopHarness();
});

beforeEach(async () => {
  domWindow.localStorage.clear();
  mounted = await mount();
});

afterEach(async () => {
  await mounted?.unmount();
});

async function typeInto(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(domWindow.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new domWindow.Event('input', { bubbles: true }));
  });
}

async function clickByText(label) {
  const button = [...document.querySelectorAll('button')].find((btn) =>
    (btn.getAttribute('aria-label') || btn.textContent?.trim()) === label || btn.textContent?.includes(label),
  );
  assert.ok(button, `找不到按钮：${label}`);
  await act(async () => button.click());
}

test('一句话速记回填表单、算术表达式结算、余额不足预警与一键切账户', async () => {
  const submitted = [];
  await mounted.render(React.createElement(TransactionModal, {
    open: true,
    accounts: baseAccounts,
    categories: baseCategories,
    recentTransactions: history,
    onClose: () => {},
    onSubmit: async (input) => { submitted.push(input); },
  }));

  // 1. 一句话速记：微信 咖啡 18+12
  const quick = document.querySelector('input[aria-label="一句话速记"]');
  await typeInto(quick, '昨天 微信 咖啡 18+12');
  assert.match(document.body.textContent, /识别结果/);
  assert.match(document.body.textContent, /¥30/);
  await act(async () => quick.dispatchEvent(new domWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  assert.equal(document.querySelector('input[name="amount"]').value, '30');
  assert.equal(document.querySelector('input[name="note"]').value, '咖啡');

  // 2. 改为超出微信余额的算术表达式 80+20，触发余额不足预警并一键切换招商银行
  const amount = document.querySelector('input[name="amount"]');
  await typeInto(amount, '80+20');
  assert.match(document.body.textContent, /微信余额余额不足/);
  assert.match(document.body.textContent, /切至 招商银行/);
  await clickByText('切至 招商银行');
  assert.doesNotMatch(document.body.textContent, /余额不足/);
  assert.match(document.body.textContent, /记账后/);

  // 3. 提交并验证算术式自动结算为 100，账户为 cmb
  await clickByText('保存支出');
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].amount, 100);
  assert.equal(submitted[0].accountId, 'cmb');
  assert.equal(submitted[0].category, '餐饮');
  assert.equal(submitted[0].note, '咖啡');
});

test('保存并继续连记保留账户与日期、清空金额与说明并统计笔数，同时记忆上次账户', async () => {
  const calls = [];
  let closed = false;
  await mounted.render(React.createElement(TransactionModal, {
    open: true,
    accounts: baseAccounts,
    categories: baseCategories,
    recentTransactions: history,
    onClose: () => { closed = true; },
    onSubmit: async (input, options) => { calls.push({ input, options }); },
  }));

  // 切换到招商银行 + 昨天 + 点击历史高频说明胶囊
  await clickByText('招商银行');
  await clickByText('昨天');
  await clickByText('公司楼下快餐');
  await typeInto(document.querySelector('input[name="amount"]'), '25.5');

  await clickByText('保存并继续');
  assert.equal(closed, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options?.keepOpen, true);
  assert.equal(calls[0].input.accountId, 'cmb');
  assert.equal(calls[0].input.note, '公司楼下快餐');
  assert.equal(document.querySelector('input[name="amount"]').value, '');
  assert.equal(document.querySelector('input[name="note"]').value, '');
  assert.match(document.body.textContent, /已连记 1 笔/);

  // 再次打开新弹窗应自动记住上次使用的招商银行
  await mounted.unmount();
  mounted = await mount();
  await mounted.render(React.createElement(TransactionModal, {
    open: true,
    accounts: baseAccounts,
    categories: baseCategories,
    onClose: () => {},
    onSubmit: async () => {},
  }));
  const cmbRadio = [...document.querySelectorAll('[role="radiogroup"][aria-label="资产账户"] [role="radio"]')]
    .find((el) => el.textContent?.includes('招商银行'));
  assert.equal(cmbRadio.getAttribute('aria-checked'), 'true');
});
